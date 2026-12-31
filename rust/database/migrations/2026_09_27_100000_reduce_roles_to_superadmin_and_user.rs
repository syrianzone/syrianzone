use laravel::db::{self, AnyTransaction};
use serde_json::Value;

use crate::support::php;

const BACKUP_TABLE: &str = "users_role_normalisation_backup";

const REPLACEMENT: &str = "user";

/// Every role value that no longer grants anything, and so can be rewritten to `user` without touching access.
///
/// `admin` is the catch-all that short-circuited every permission check. The six module roles stopped conferring
/// capabilities in phase D, once phase A had materialised what each of them granted.
const RETIRED_ROLES: [&str; 7] = [
  "admin",
  "syofficial_admin",
  "transit_admin",
  "govapps_admin",
  "phonebook_admin",
  "places_admin",
  "users_admin",
];

/// Module prefix per retired module role, so an account whose stored list is somehow short of its old module still
/// gets topped up rather than silently losing the difference. Mirrors the table phase D deleted.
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

/// Phase G, final step: leave `permissions` as the only thing that grants access, and `role` holding only two values.
///
/// WHY
///
/// `admin` was a catch-all: User::hasPermission() short-circuited to true for it, so the role and the access were the
/// same statement. It is a deprecated alias now only because phase A had to materialise what it granted before the
/// short-circuit could be deleted. With that done, removing it completes the migration: an account's access is
/// exactly the capability list an operator ticked.
///
/// After phases A to D, two kinds of role string were still in the column:
///
///  - `admin`, which resolved the entire catalogue through a short-circuit in hasPermission(). A code path, not a
///    stored list.
///  - the six module roles, left over from before phase D. These grant nothing at all now, phase A gave them explicit
///    capabilities and phase D deleted the prefix table, so they are inert labels on accounts that are already
///    correct.
///
/// Both are rewritten to 'user', which leaves the column holding exactly 'superadmin' and 'user'. For `admin` the
/// full catalogue is unioned in first, so the rewrite cannot lose access; for the module roles that union is a no-op
/// in practice, and is applied only where the stored list does not already cover the module the role used to imply.
///
/// superadmin is left alone. It short-circuits on isSuperAdmin(), it owns the Filament panel, and nothing in this
/// series touches it. It is also the only role value anything still queries by name.
///
/// IDEMPOTENCE
///
/// Skips when its backup table already exists rather than throwing, for the same reason as the phase D safety net: a
/// re-run must not re-grant capabilities an operator has since revoked, and a rewrite of role -> 'user' is not
/// something to perform twice over rows that may since have been promoted.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  if tx.schema().has_table(BACKUP_TABLE).await? {
    return Ok(());
  }

  // TODO(port): unverified, CAST(permissions AS CHAR) read into Option<String>. users.permissions is a JSON column,
  // and sqlx does not decode a MySQL JSON column into a String.
  // TODO(port): unverified, {...list} of &str elements in db::query!(tx, ..). verified.md 11.7 spreads an [i64; 2]
  // only; db/neutral/value.rs says each type that binds also spreads.
  let retired_roles = RETIRED_ROLES;
  let rows = db::query!(
    tx,
    "SELECT id, role, CAST(permissions AS CHAR) AS permissions FROM users WHERE role IN ({...retired_roles})"
  )
  .select_as::<Row>()
  .await?;

  // PORT NOTE: PHP read the catalogue before the users. The catalogue is not ported yet (see catalogue() below), so
  // it is read only when a user holds a retired role. A fresh database has no such user, and the migration then only
  // creates the backup table.
  let catalogue = if rows.is_empty() { Vec::new() } else { catalogue()? };

  tx.schema()
    .create(BACKUP_TABLE, |table| {
      table.id();
      table.big_integer("user_id").unsigned();
      table.string("role");
      table.text("permissions").nullable();
      table.timestamps();
    })
    .await?;

  for row in &rows {
    let stored = decode(row.permissions.as_deref());

    let module_prefix = ROLE_MODULE_PREFIXES.iter().find(|(role, _)| *role == row.role).map(|(_, prefix)| *prefix);

    let granted: Vec<String> = if row.role == "admin" {
      // The catch-all resolved everything, so it must end up holding
      // everything.
      // PORT NOTE: source looks wrong, the docblock says the catalogue is unioned in for admin, but PHP replaces the
      // stored list, so a stored capability outside the catalogue (such as `*`) is dropped; the backup row keeps it.
      catalogue.clone()
    } else if let Some(prefix) = module_prefix {
      // A module role's capabilities were materialised in phase A. Top
      // up only if the stored list is short, which should not happen.
      let mut granted: Vec<String> = Vec::new();
      for capability in stored.iter().chain(catalogue.iter().filter(|c| c.starts_with(prefix))) {
        if !granted.contains(capability) {
          granted.push(capability.clone());
        }
      }
      granted
    } else {
      stored.clone()
    };

    let user_id = row.id;
    let role = &row.role;
    let permissions = php::json_encode(&Value::from(stored), php::JsonFlags::NONE);
    // db::query! takes a literal, so the name of BACKUP_TABLE is written out.
    db::query!(
      tx,
      "INSERT INTO users_role_normalisation_backup (user_id, role, permissions) VALUES ({user_id}, {role}, {permissions})"
    )
    .insert()
    .await?;

    // TODO(port): unverified, a String of JSON text bound to the MySQL JSON column users.permissions. The value is a
    // list, so the key sort of MySQL (verified.md 19) does not change it.
    let granted = php::json_encode(&Value::from(granted), php::JsonFlags::NONE);
    let replacement = REPLACEMENT;
    db::query!(tx, "UPDATE users SET permissions = {granted}, role = {replacement} WHERE id = {user_id}")
      .update()
      .await?;
  }

  tracing::info!(
    "Phase G: rewrote role to `{}` on {} account(s) holding a retired role value.",
    REPLACEMENT,
    rows.len()
  );

  Ok(())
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
// database that has a user with a retired role fails here, which is safer than an admin rewritten to `user` with an
// empty catalogue.
fn catalogue() -> laravel::Result<Vec<String>> {
  Err(laravel::Error::msg(
    "PermissionCatalogue::all() is not ported yet: this migration cannot rewrite a database that has retired roles",
  ))
}

// PORT STATUS
//   source:     database/migrations/2026_09_27_100000_reduce_roles_to_superadmin_and_user.php (173 lines)
//   confidence: medium
//   todos:      4
//   notes:      down() dropped. Schema ported in full. The data step is blocked on permission_catalogue::all(): catalogue() is a stub that returns Err, called only when a user holds a retired role, so no role is rewritten until it lands; a database with no retired role only gets the backup table, as in PHP. Reads users.permissions, added by 2026_07_21_130000 (ported). Not from verified.md: CAST(json AS CHAR) into Option<String>, {...list} bound from a [&str; 7], a JSON text String bound to the MySQL JSON column, update() of two columns. The backup insert writes no timestamps, as PHP DB::table did.
//   review:     2 fixed, 1 rejected
