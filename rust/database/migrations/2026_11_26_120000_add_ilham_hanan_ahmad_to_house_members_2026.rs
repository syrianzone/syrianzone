use laravel::cache;
use laravel::db::{self, AnyTransaction};

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  // An empty roster (a fresh install or the test database) gets this member from the seeder's CSV; only a seeded
  // roster needs the insert.
  // PERF(port): doesntExist() asked EXISTS. COUNT(*) into i64 is the verified scalar form (verified.md 11.7).
  if !tx.schema().has_table("house_members_2026").await?
    || db::query!(tx, "SELECT COUNT(*) FROM house_members_2026")
      .scalar::<i64>()
      .await?
      .unwrap_or(0)
      == 0
  {
    return Ok(());
  }

  // Presidential Decree No. 200 of 2026 (26 Nov 2026) appointing Ilham Hanan Ahmad to the People's Assembly.
  let member_number = "208";
  let name_ar = "إلهام حنان أحمد";
  let governorate_ar = "حلب";
  let district = "عفرين";
  let town = "عفرين";
  let gender = "F";
  let birth_year: i32 = 1963;
  let age: i32 = 62;
  let selection_method = "تعيين";
  let category = "";
  let status = "active";
  let management_position = "";
  // TODO(port): unverified, a Timestamp bound in db::query!. docs/database.md:567 shows it, verified.md does not.
  // PORT NOTE: on SQLite the stored text of a Timestamp is RFC 3339 (`2026-11-26T10:20:30+00:00`, verified.md 19.1),
  // where PHP wrote `2026-11-26 10:20:30`. MySQL stores the PHP form.
  let now = laravel::now().timestamp();

  // PORT NOTE: updateOrInsert() is an exists check on the key, then an insert of the key and the values, or an update
  // of the values with LIMIT 1. SQLite has no UPDATE .. LIMIT and member_number is unique, so the update has no LIMIT.
  // The PHP nulls of facebook_url and twitter_url are written as NULL.
  let exists = db::query!(tx, "SELECT COUNT(*) FROM house_members_2026 WHERE member_number = {member_number}")
    .scalar::<i64>()
    .await?
    .unwrap_or(0)
    > 0;
  if !exists {
    // TODO(port): unverified, insert() on db::query!(tx, ..) (db/neutral/query.rs:328). The migrator writes its own
    // migrations row this way (db/migrations.rs:304).
    db::query!(
      tx,
      "INSERT INTO house_members_2026 (member_number, name_ar, governorate_ar, district, town, gender, birth_year, age,
       selection_method, category, status, management_position, facebook_url, twitter_url, updated_at, created_at)
       VALUES ({member_number}, {name_ar}, {governorate_ar}, {district}, {town}, {gender}, {birth_year}, {age},
       {selection_method}, {category}, {status}, {management_position}, NULL, NULL, {now}, {now})"
    )
    .insert()
    .await?;
  } else {
    db::query!(
      tx,
      "UPDATE house_members_2026 SET name_ar = {name_ar}, governorate_ar = {governorate_ar}, district = {district},
       town = {town}, gender = {gender}, birth_year = {birth_year}, age = {age}, selection_method = {selection_method},
       category = {category}, status = {status}, management_position = {management_position}, facebook_url = NULL,
       twitter_url = NULL, updated_at = {now}, created_at = {now} WHERE member_number = {member_number}"
    )
    .update()
    .await?;
  }

  // PORT NOTE: HouseMember2026::forgetRosterCache() is one Cache::forget of its CACHE_KEY and nothing else. The model
  // (crate::models::house_member2026, manifest.tsv:170) is not ported yet, so the key is written here.
  // TODO(port): unverified, cache::forget inside a migration. With CACHE_STORE=database the store writes through its
  // own connection (cache/database.rs:63). Whether that write joins tx or waits on its lock on SQLite is not known.
  cache::forget("house:members_2026_v1").await?;
  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_11_26_120000_add_ilham_hanan_ahmad_to_house_members_2026.php (53 lines)
//   confidence: medium
//   todos:      3
//   notes:      class C. Per the coordinator, the guard, DB::table()->updateOrInsert() and forgetRosterCache() are ported in PHP order as db::query!(tx, ..) on the table and cache::forget of the model's key (migrations.md 8.3 said no-op). The guard returns on a fresh database, so no test reaches the writes or the forget. scalar() on db::query!(tx, ..) is the AnyQuery::scalar of verified.md 11.7 on the same type (db.rs:811, neutral/transaction.rs:63). down() dropped.
//   review:     5 fixed, 1 rejected
