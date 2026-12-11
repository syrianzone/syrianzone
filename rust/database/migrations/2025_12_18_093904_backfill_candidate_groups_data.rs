use laravel::db::{self, AnyTransaction};

use crate::support::{eloquent, php};

#[derive(db::FromRow)]
struct IdRow {
  id: String,
}

#[derive(db::FromRow)]
struct CategoryRow {
  category: String,
}

// PORT NOTE: a migration imports no model (migrations.md 8.1), so each Eloquent call is the SQL it ran, on the
// migration's transaction. On a fresh database polls is empty and the loop does nothing.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  // PORT NOTE: Poll::all() read every column. Only the id is used.
  let polls = db::query!(tx, "SELECT id FROM polls").select_as::<IdRow>().await?;

  for poll in polls {
    let poll_id = poll.id;
    let categories = db::query!(
      tx,
      "SELECT DISTINCT category FROM candidates WHERE poll_id = {poll_id} AND category IS NOT NULL"
    )
    .select_as::<CategoryRow>()
    .await?;

    for (index, row) in categories.into_iter().enumerate() {
      let category = row.category;
      let name = match category.as_str() {
        "minister" => "الحكومة".to_string(),
        "governor" => "المحافظون".to_string(),
        "security" => "مسؤولو الأمن".to_string(),
        "jolani" => "شخصيات الجولاني".to_string(),
        _ => php::ucfirst(&category),
      };

      // PORT NOTE: firstOrCreate() is a select on the two attributes, then an insert of the attributes and the values
      // with a new version 7 UUID (HasUuids) and both timestamps. Its createOrFirst() catch of a unique violation
      // cannot fire: candidate_groups has no unique key on (poll_id, key). `key` is a reserved word on MySQL.
      // TODO(port): unverified, a backtick-quoted column in db::query! on SQLite and MySQL.
      let existing = db::query!(
        tx,
        "SELECT id FROM candidate_groups WHERE poll_id = {poll_id} AND `key` = {category} LIMIT 1"
      )
      .select_one_as::<IdRow>()
      .await?;
      let group_id = match existing {
        Some(group) => group.id,
        None => {
          let id = eloquent::new_unique_id();
          // Simple initial sort
          let sort_order = index;
          // TODO(port): unverified, a Timestamp bound in db::query!.
          // PORT NOTE: on SQLite the stored text of a Timestamp is RFC 3339 (`2026-12-01T10:20:30+00:00`, verified.md
          // 19.1), where PHP wrote `2026-12-01 10:20:30`. MySQL stores the PHP form. The UPDATE below binds one too.
          let now = laravel::now().timestamp();
          // TODO(port): unverified, insert() on db::query!(tx, ..) (db/neutral/query.rs:328). The migrator writes its own
          // migrations row this way (db/migrations.rs:304).
          db::query!(
            tx,
            "INSERT INTO candidate_groups (id, poll_id, `key`, name, sort_order, updated_at, created_at)
             VALUES ({id}, {poll_id}, {category}, {name}, {sort_order}, {now}, {now})"
          )
          .insert()
          .await?;
          id
        }
      };

      // PORT NOTE: update() on an Eloquent query also sets updated_at, so the SQL does too.
      // TODO(port): unverified, a Timestamp bound in db::query!.
      let now = laravel::now().timestamp();
      db::query!(
        tx,
        "UPDATE candidates SET updated_at = {now}, candidate_group_id = {group_id} WHERE poll_id = {poll_id} AND category = {category}"
      )
      .update()
      .await?;
    }
  }

  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2025_12_18_093904_backfill_candidate_groups_data.php (49 lines)
//   confidence: high
//   todos:      4
//   notes:      class C, ported in full per the coordinator (migrations.md 8.3 said no-op): Poll, Candidate and CandidateGroup calls are db::query!(tx, ..) in PHP order; no rows on a fresh database, so no test reaches the loop. select_as and select_one_as on db::query!(tx, ..) are the AnyQuery methods of verified.md 11.7 (neutral/transaction.rs:63). Not in verified.md: insert() on db::query!(tx, ..), a usize and a Timestamp binding (neutral/value.rs:263, 269), a backtick-quoted `key` (the query! parser treats backticks as quotes, database-macros query.rs:200), eloquent::new_unique_id from src/support/eloquent.rs. down() dropped.
//   review:     2 fixed, 1 rejected
