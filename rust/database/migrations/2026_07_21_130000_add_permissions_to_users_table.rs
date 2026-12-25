use laravel::db::{self, AnyTransaction};
use serde_json::Value;

use crate::support::php;

#[derive(db::FromRow)]
struct Row {
  id: i64,
  role: String,
}

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("users", |table| {
      table.json("permissions").nullable().after("role");
    })
    .await?;

  // Backfill permissions based on legacy role string for existing accounts
  // PORT NOTE: PHP read through the User model, whose SoftDeletes scope skips a trashed account. No model here, so
  // the scope is written out.
  // PERF(port): User::chunk(100) read the table 100 rows at a time.
  let users = db::query!(tx, "SELECT id, role FROM users WHERE deleted_at IS NULL ORDER BY id")
    .select_as::<Row>()
    .await?;
  for user in users {
    let mut perms: &[&str] = &[];
    if user.role == "admin" {
      perms = &[
        "syofficial.create",
        "syofficial.edit",
        "syofficial.toggle",
        "syofficial.delete",
        "syofficial.reorder",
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
        "polls.create",
        "polls.edit",
        "polls.delete",
      ];
    } else if user.role == "syofficial_admin" {
      perms = &[
        "syofficial.create",
        "syofficial.edit",
        "syofficial.toggle",
        "syofficial.delete",
        "syofficial.reorder",
      ];
    } else if user.role == "transit_admin" {
      perms = &["transit.review_drafts", "transit.approve", "transit.reject", "transit.edit_routes"];
    }

    if !perms.is_empty() {
      let id = user.id;
      let permissions = php::json_encode(&Value::from(perms.to_vec()), php::JsonFlags::NONE);
      // PORT NOTE: $user->update() on the model also wrote updated_at. It also fired the model events of User
      // (saving, updating, updated, saved) and its observers. The raw UPDATE fires none (verified.md trap 22). The loop
      // has no rows on a fresh database.
      // TODO(port): unverified, a Timestamp bound in db::query!.
      // TODO(port): unverified, a String of JSON text bound to the MySQL JSON column users.permissions.
      let now = laravel::now().timestamp();
      db::query!(tx, "UPDATE users SET permissions = {permissions}, updated_at = {now} WHERE id = {id}")
        .update()
        .await?;
    }
  }

  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_07_21_130000_add_permissions_to_users_table.php (50 lines)
//   confidence: medium
//   todos:      2
//   notes:      down() dropped. Schema and backfill ported in full on the users table, no model; the loop has no rows on a fresh database. Not from verified.md: after() (blueprint.rs:941), a Timestamp bound in db::query!, a String of JSON text bound to the MySQL JSON column users.permissions, update() of two columns, Value::from(Vec<&str>). The raw UPDATE fires no User event or observer. 2026_09_22_000000 has a TODO that this file settles.
//   review:     3 fixed, 0 rejected
