use laravel::db::{self, AnyTransaction};
use laravel::time::Timestamp;
use serde_json::Value;

use crate::support::php;

const BACKUP_TABLE: &str = "users_role_grants_backup";

/// Role values that grant a whole module, and the module prefix. Mirrors User::ROLE_MODULE_PREFIXES, which Phase D
/// removes.
const ROLE_MODULE_PREFIXES: [(&str, &str); 6] = [
  ("syofficial_admin", "syofficial."),
  ("transit_admin", "transit."),
  ("govapps_admin", "govapps."),
  ("phonebook_admin", "phonebook."),
  ("places_admin", "places."),
  ("users_admin", "users."),
];

/// `admin` is the catch-all staff role: User::hasPermission() short-circuits to true for it, so it is granted the
/// entire catalogue.
const CATCH_ALL_ROLES: [&str; 1] = ["admin"];

#[derive(db::FromRow)]
struct Row {
  id: i64,
  email: String,
  role: Option<String>,
  permissions: Option<String>,
}

struct Backup {
  id: i64,
  email: String,
  role: Option<String>,
  permissions: String,
  backed_up_at: Timestamp,
}

struct Update {
  id: i64,
  permissions: String,
}

/// Phase A of moving from roles to capabilities: materialise what each account's role grants today into its own
/// `permissions` array.
///
/// WHY
///
/// Capability resolution is about to stop consulting the role. That is only safe once every account's `permissions`
/// already reflects the access its role gives it, and two gaps make that untrue today:
///
///  1. The 2026_07_21 backfill granted `admin` 18 of the catalogue's 29 capabilities. It predates govapps.*,
///     phonebook.* and users.ban, so those admin accounts are 11 short of what their role actually gives them.
///  2. That same backfill only knew about `admin`, `syofficial_admin` and `transit_admin`. Accounts holding
///     phonebook_admin, places_admin, govapps_admin or users_admin were never given an array at all, so when role
///     prefixes stop resolving they are left with nothing.
///
/// This migration closes both by UNIONING each account's role grants into its existing list. Union, never replace: an
/// explicit grant is never revoked, and an account that already held more than its role implies keeps the extra.
///
/// The result is that effectivePermissions() returns exactly the same list before and after, asserted by
/// PermissionsRoleUnionTest, which snapshots both sides. This phase changes no access whatsoever; it only makes the
/// existing access explicit, so that later phases can stop reading the role.
///
/// DETERMINISM
///
/// The role -> capability mapping is hardcoded rather than read from User::ROLE_MODULE_PREFIXES or
/// PermissionCatalogue. A migration must produce the same result every time it runs, including years from now;
/// reading live config would silently change history if the catalogue grows. The cost is a hardcoded list that can
/// drift, so PermissionsRoleUnionTest pins it against PermissionCatalogue and fails when the catalogue moves without
/// this file being updated deliberately.
///
/// ROLLBACK
///
/// Every touched row's original role and permissions are copied to users_role_grants_backup first, so down() is a
/// restore rather than a re-derivation. The migration refuses to run if that table already exists, which stops it
/// being re-applied over restored data and quietly re-granting capabilities to accounts that had them revoked in the
/// meantime.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  if tx.schema().has_table(BACKUP_TABLE).await? {
    return Err(laravel::Error::msg(format!(
      "Table \"{}\" already exists, so this migration has already run. \
       Refusing to re-apply: role grants would be re-merged into accounts \
       that may have had those capabilities revoked since. Restore from the \
       backup and drop the table first if you really need to re-run it.",
      BACKUP_TABLE
    )));
  }

  let catalogue = catalogue();
  // PORT NOTE: User::withTrashed() is the whole table, so no deleted_at filter.
  // TODO(port): unverified, CAST(permissions AS CHAR) read into Option<String>. users.permissions is a JSON column,
  // and sqlx does not decode a MySQL JSON column into a String. verified.md 19.1 has CAST(x AS CHAR) for a DATE and a
  // DATETIME only: the type and the collation of the result for a JSON column are not proven. This SELECT runs on
  // every fresh database, so the first MySQL CI run proves that the statement is accepted. It does not prove the
  // decode, because the users table has no rows then. 2026_09_27_090000 reads the column in the same form.
  let users = db::query!(tx, "SELECT id, email, role, CAST(permissions AS CHAR) AS permissions FROM users")
    .select_as::<Row>()
    .await?;

  let mut backup: Vec<Backup> = Vec::new();
  let mut updates: Vec<Update> = Vec::new();
  let mut log: Vec<String> = Vec::new();

  for user in users {
    // The `array` cast of the model: the decoded JSON, or null.
    let permissions = decode(user.permissions.as_deref());
    // A PHP array is a JSON list or a JSON object. `is_list` says whether its keys are 0, 1, 2 in order, which
    // `$merged === $existing` and json_encode both depend on.
    let (existing, is_list): (Vec<Value>, bool) = match &permissions {
      Value::Array(items) => (items.clone(), true),
      Value::Object(map) => (
        map.values().cloned().collect(),
        map.keys().enumerate().all(|(index, key)| *key == index.to_string()),
      ),
      _ => (Vec::new(), true),
    };
    let grants = grants_for(user.role.as_deref(), &catalogue);

    // Superadmins resolve the whole catalogue through isSuperAdmin(), so
    // writing 29 rows into their array would be noise that later reads as
    // a deliberate grant.
    if grants.is_empty() {
      continue;
    }

    // Backed up even when nothing changes, so a rollback restores the
    // exact prior state rather than a partially rewritten one.
    // PHP decoded a JSON object into an array, so one with list keys (also the empty one) encodes as a list.
    let encoded = if is_list && permissions.is_object() {
      Value::Array(existing.clone())
    } else {
      permissions
    };
    backup.push(Backup {
      id: user.id,
      email: user.email.clone(),
      role: user.role.clone(),
      permissions: php::json_encode(&encoded, php::JsonFlags::NONE),
      // TODO(port): unverified, a Timestamp bound in db::query!.
      backed_up_at: laravel::now().timestamp(),
    });

    let merged = ordered(&keys(&existing)?, &grants, &catalogue);

    if is_list && merged == existing {
      continue;
    }

    updates.push(Update {
      id: user.id,
      permissions: php::json_encode(&Value::Array(merged.clone()), php::JsonFlags::NONE),
    });
    log.push(format!(
      "  #{} {} role={}: {} -> {} capabilities",
      user.id,
      user.email,
      user.role.as_deref().unwrap_or(""),
      existing.len(),
      merged.len()
    ));
  }

  tx.schema()
    .create(BACKUP_TABLE, |table| {
      table.id();
      table.big_integer("user_id").unsigned().index();
      table.string("email").nullable();
      table.string("role").nullable();
      table.json("permissions").nullable();
      table.timestamp("backed_up_at");
    })
    .await?;

  for row in &backup {
    let user_id = row.id;
    let email = &row.email;
    let role = &row.role;
    let permissions = &row.permissions;
    let backed_up_at = row.backed_up_at;
    // db::query! takes a literal, so the name of BACKUP_TABLE is written out.
    // TODO(port): unverified, an Option<String> bound in db::query!.
    // TODO(port): unverified, a String of JSON text bound to the MySQL JSON column users_role_grants_backup.permissions.
    db::query!(
      tx,
      "INSERT INTO users_role_grants_backup (user_id, email, role, permissions, backed_up_at)
       VALUES ({user_id}, {email}, {role}, {permissions}, {backed_up_at})"
    )
    .insert()
    .await?;
  }

  for row in &updates {
    let id = row.id;
    let permissions = &row.permissions;
    // TODO(port): unverified, a String of JSON text bound to the MySQL JSON column users.permissions.
    db::query!(tx, "UPDATE users SET permissions = {permissions} WHERE id = {id}")
      .update()
      .await?;
  }

  // The point of the log: this is the only record of what changed, and it
  // is what makes the migration auditable after the fact.
  // The PHP text has a long dash, written here as its escape.
  // PORT NOTE: info() wrote to the log channel of Laravel (storage/logs/laravel.log). The record now goes to the
  // tracing subscriber of the Rust app.
  // TODO(port): unverified, that a tracing subscriber is active when the migrations run at boot. verified.md 14.8
  // did not assert the output of tracing::info!.
  tracing::info!(
    "users: materialised role grants into permissions \u{2014} backed up {} row(s), updated {}.",
    backup.len(),
    updates.len()
  );

  if !log.is_empty() {
    tracing::info!("users: role-grant union detail\n{}", log.join("\n"));
  }

  Ok(())
}

/// The full capability catalogue, as it stands at this migration.
fn catalogue() -> Vec<&'static str> {
  vec![
    "syofficial.create",
    "syofficial.edit",
    "syofficial.toggle",
    "syofficial.delete",
    "syofficial.reorder",
    "govapps.create",
    "govapps.edit",
    "govapps.toggle",
    "govapps.delete",
    "govapps.reorder",
    "transit.review_drafts",
    "transit.approve",
    "transit.reject",
    "transit.edit_routes",
    "transit.delete_routes",
    "places.review",
    "places.approve",
    "places.edit",
    "places.moderate_photos",
    "places.delete",
    "phonebook.create",
    "phonebook.edit",
    "phonebook.toggle",
    "phonebook.delete",
    "phonebook.reorder",
    "polls.create",
    "polls.edit",
    "polls.delete",
    "compass.stats",
    "compass.figures",
    "compass.personas",
    "promises.create",
    "promises.edit",
    "promises.rule",
    "promises.review",
    "promises.speakers",
    "promises.delete",
    "users.ban",
  ]
}

fn ordered(existing: &[Key], grants: &[&str], catalogue: &[&str]) -> Vec<Value> {
  // array_flip(array_merge(..)): each key once, at its first place.
  let mut held: Vec<Key> = Vec::new();
  for capability in existing
    .iter()
    .cloned()
    .chain(grants.iter().map(|capability| Key::Str(capability.to_string())))
  {
    if !held.contains(&capability) {
      held.push(capability);
    }
  }

  let known = catalogue
    .iter()
    .copied()
    .filter(|capability| held.iter().any(|key| matches!(key, Key::Str(name) if name == capability)))
    .map(Value::from);

  // array_filter keeps the key as array_keys gave it, so an integer key stays an integer in the result.
  let unknown = held.iter().filter_map(|key| match key {
    Key::Int(capability) => Some(Value::from(*capability)),
    Key::Str(capability) if !catalogue.contains(&capability.as_str()) => Some(Value::from(capability.as_str())),
    Key::Str(_) => None,
  });

  known.chain(unknown).collect()
}

/// What a role grants at this migration. Empty means "nothing to materialise": either a plain `user`, or a superadmin
/// who bypasses the array entirely.
fn grants_for(role: Option<&str>, catalogue: &[&'static str]) -> Vec<&'static str> {
  let Some(role) = role else {
    return Vec::new();
  };

  if CATCH_ALL_ROLES.contains(&role) {
    return catalogue.to_vec();
  }

  let prefix = ROLE_MODULE_PREFIXES.iter().find(|(name, _)| *name == role).map(|(_, prefix)| *prefix);

  let Some(prefix) = prefix else {
    return Vec::new();
  };

  catalogue.iter().copied().filter(|capability| capability.starts_with(prefix)).collect()
}

fn decode(permissions: Option<&str>) -> Value {
  permissions
    .and_then(|permissions| serde_json::from_str::<Value>(permissions).ok())
    .unwrap_or(Value::Null)
}

/// A key of a PHP array.
#[derive(Clone, PartialEq)]
enum Key {
  Int(i64),
  Str(String),
}

/// The keys that array_flip makes of the stored values. PHP makes an integer key of an integer and of a string in
/// canonical integer form ("123", "-1", not "007" and not "-0"). Any other value (float, bool, null, array) raised the
/// warning of array_flip, which Laravel throws as an ErrorException.
fn keys(existing: &[Value]) -> laravel::Result<Vec<Key>> {
  existing
    .iter()
    .map(|capability| {
      let key = match capability {
        Value::String(capability) => Some(match capability.parse::<i64>() {
          Ok(int) if int.to_string() == *capability => Key::Int(int),
          _ => Key::Str(capability.clone()),
        }),
        // json_decode gives a float for a number with a fraction or an exponent, for "-0" and for one outside the
        // range of an integer.
        Value::Number(number) => number.as_i64().filter(|int| int.to_string() == number.to_string()).map(Key::Int),
        _ => None,
      };

      key.ok_or_else(|| laravel::Error::msg("array_flip(): Can only flip string and integer values, entry skipped"))
    })
    .collect()
}

// PORT STATUS
//   source:     database/migrations/2026_09_26_230000_materialise_role_grants_into_permissions.php (255 lines)
//   confidence: medium
//   todos:      6
//   notes:      down() dropped. Schema and data ported in full on the users table, no model, no app code (the catalogue is hardcoded in PHP too); the loops have no rows on a fresh database. The summary log line goes to tracing, not to storage/logs/laravel.log, and a subscriber at migration time is not proven. Not from verified.md: CAST(json AS CHAR) into Option<String>, a Timestamp and an Option<String> bound in db::query!, has_table and create with a const &str, a String of JSON text bound to the MySQL JSON columns users.permissions and users_role_grants_backup.permissions, laravel::time::Timestamp (jiff::Timestamp, Copy) in a plain struct. A fresh database proves that the CAST SELECT is accepted, not its decode (no rows). keys() ports the key coercion of array_flip: an integer and a canonical integer string become an integer key and are written as a JSON integer, and any other non-string value fails as in PHP. `merged == existing` compares serde_json Values, so it is strict on the type as PHP === is.
//   review:     6 fixed, 0 rejected
