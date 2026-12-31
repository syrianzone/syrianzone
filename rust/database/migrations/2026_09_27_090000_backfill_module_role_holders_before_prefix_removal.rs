use laravel::db::{self, AnyTransaction};
use serde_json::Value;

use crate::support::php;

const BACKUP_TABLE: &str = "users_role_prefix_cleanup_backup";

/// Role values that grant a whole module, and the module prefix. Mirrors the User::ROLE_MODULE_PREFIXES that this
/// phase removes.
const ROLE_MODULE_PREFIXES: [(&str, &str); 6] = [
  ("syofficial_admin", "syofficial."),
  ("transit_admin", "transit."),
  ("govapps_admin", "govapps."),
  ("phonebook_admin", "phonebook."),
  ("places_admin", "places."),
  ("users_admin", "users."),
];

#[derive(db::FromRow)]
struct Row {
  id: i64,
  role: String,
  permissions: Option<String>,
}

struct Repaired {
  user_id: i64,
  role: String,
  permissions: Vec<String>,
  granted: Vec<String>,
}

/// Phase D safety net: give any account still leaning on a module role its capabilities explicitly, one last time,
/// before the role prefixes are removed.
///
/// WHY THIS EXISTS
///
/// Phase A materialised role grants into `permissions`, and Phase B stopped the Filament role select offering the six
/// module roles. Between those two deploys there was a window in which the select still offered `transit_admin` and
/// the form still saved it. An account created in that window carries a module role and whatever capabilities the
/// operator happened to tick, possibly none.
///
/// Phase A cannot help such an account: it had already run, and it refuses to re-apply. So when Phase D removes
/// User::ROLE_MODULE_PREFIXES, that account resolves nothing and its owner is locked out of the module they were
/// hired for. This migration closes the window.
///
/// It unions the module's capabilities into any account that would otherwise lose them, and touches nothing else. An
/// account whose `permissions` already cover the module is left completely alone, so this is a no-op on a database
/// that has had no activity since Phase A.
///
/// DETERMINISM
///
/// The role -> module mapping is hardcoded rather than read from User::ROLE_MODULE_PREFIXES, which this phase
/// deletes. A migration must produce the same result every time it runs; reading live config would rewrite history if
/// the catalogue grows. PhaseDRolePrefixesRemovedTest pins the list against PermissionCatalogue so drift fails loudly
/// instead of silently.
///
/// IDEMPOTENCE
///
/// Unlike Phase A this migration does NOT throw when its backup table already exists, it skips. It is a safety net,
/// and a safety net that re-grants capabilities on every re-run would undo a deliberate revocation. Skipping is the
/// safe direction to be wrong in: an account that still needs repair was missed once and can be repaired by hand,
/// whereas a re-grant is invisible.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  if tx.schema().has_table(BACKUP_TABLE).await? {
    // Already applied. Re-granting here would resurrect capabilities an
    // operator has since revoked, so skipping is the safe direction.
    return Ok(());
  }

  // TODO(port): unverified, CAST(permissions AS CHAR) read into Option<String>. users.permissions is a JSON column,
  // and sqlx does not decode a MySQL JSON column into a String.
  let rows = db::query!(tx, "SELECT id, role, CAST(permissions AS CHAR) AS permissions FROM users")
    .select_as::<Row>()
    .await?;

  // PORT NOTE: PHP read the catalogue before the users. The catalogue is not ported yet (see catalogue() below), so
  // it is read only when a user holds a module role, the only rows that use it. A database with no such user takes
  // the `repaired` is empty path as in PHP, and the migration then only creates the backup table.
  let holds_module_role = rows.iter().any(|row| ROLE_MODULE_PREFIXES.iter().any(|(role, _)| *role == row.role));
  let catalogue = if holds_module_role { catalogue()? } else { Vec::new() };

  let mut repaired: Vec<Repaired> = Vec::new();

  for row in rows {
    let Some(prefix) = ROLE_MODULE_PREFIXES.iter().find(|(role, _)| *role == row.role).map(|(_, prefix)| *prefix) else {
      continue;
    };

    let stored = decode(row.permissions.as_deref());
    let module: Vec<String> = catalogue.iter().filter(|capability| capability.starts_with(prefix)).cloned().collect();

    // Already fully covered, or a wildcard that already covers everything.
    if module.is_empty() || stored.iter().any(|capability| capability == "*") || module.iter().all(|capability| stored.contains(capability)) {
      continue;
    }

    let mut granted: Vec<String> = Vec::new();
    for capability in stored.iter().chain(module.iter()) {
      if !granted.contains(capability) {
        granted.push(capability.clone());
      }
    }

    repaired.push(Repaired {
      user_id: row.id,
      role: row.role,
      permissions: stored,
      granted,
    });
  }

  if repaired.is_empty() {
    // Nothing to do. Still create the table so a re-run stays a no-op for
    // the same reason a second application would be.
    create_backup_table(tx).await?;

    return Ok(());
  }

  create_backup_table(tx).await?;

  for row in &repaired {
    let user_id = row.user_id;
    let role = &row.role;
    let permissions = php::json_encode(&Value::from(row.permissions.clone()), php::JsonFlags::NONE);
    // db::query! takes a literal, so the name of BACKUP_TABLE is written out.
    db::query!(
      tx,
      "INSERT INTO users_role_prefix_cleanup_backup (user_id, role, permissions) VALUES ({user_id}, {role}, {permissions})"
    )
    .insert()
    .await?;

    // TODO(port): unverified, a String of JSON text bound to the MySQL JSON column users.permissions. The value is a
    // list, so the key sort of MySQL (verified.md 19) does not change it.
    let granted = php::json_encode(&Value::from(row.granted.clone()), php::JsonFlags::NONE);
    db::query!(tx, "UPDATE users SET permissions = {granted} WHERE id = {user_id}")
      .update()
      .await?;
  }

  tracing::info!(
    "Phase D: granted explicit capabilities to {} account(s) still holding a module role.",
    repaired.len()
  );

  Ok(())
}

async fn create_backup_table(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create(BACKUP_TABLE, |table| {
      table.id();
      table.big_integer("user_id").unsigned();
      table.string("role");
      table.text("permissions").nullable();
      table.timestamps();
    })
    .await
}

fn decode(permissions: Option<&str>) -> Vec<String> {
  let Some(permissions) = permissions.filter(|permissions| !permissions.is_empty()) else {
    return Vec::new();
  };

  // A PHP array is a JSON list or a JSON object, and array_values keeps the values of both.
  match serde_json::from_str::<Value>(permissions) {
    Ok(Value::Array(decoded)) => decoded.into_iter().filter_map(string).collect(),
    Ok(Value::Object(decoded)) => decoded.into_iter().filter_map(|(_, value)| string(value)).collect(),
    _ => Vec::new(),
  }
}

fn string(value: Value) -> Option<String> {
  match value {
    Value::String(value) => Some(value),
    _ => None,
  }
}

// TODO(port): calls crate::support::permissions::permission_catalogue::all(), not ported yet. Until it lands, a
// database that has a user with a module role fails here, which is safer than a repair computed from an empty
// catalogue.
fn catalogue() -> laravel::Result<Vec<String>> {
  Err(laravel::Error::msg(
    "PermissionCatalogue::all() is not ported yet: this migration cannot repair a database that has module role holders",
  ))
}

// PORT STATUS
//   source:     database/migrations/2026_09_27_090000_backfill_module_role_holders_before_prefix_removal.php (172 lines)
//   confidence: medium
//   todos:      3
//   notes:      down() dropped. Schema ported in full. The data step is blocked on permission_catalogue::all(): catalogue() is a stub that returns Err, called only when a user holds one of the six module roles, so no account is repaired until it lands; a database with no module role holder only gets the backup table, as in PHP. Reads users.permissions, added by 2026_07_21_130000 (ported). Not from verified.md: CAST(json AS CHAR) into Option<String>, a JSON text String bound to the MySQL JSON column. tx.schema().has_table and create take the const &str. The backup insert writes no timestamps, as PHP DB::table did.
//   review:     4 fixed, 1 rejected
