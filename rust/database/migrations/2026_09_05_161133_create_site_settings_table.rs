use laravel::db::{self, AnyTransaction};
use serde_json::json;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("site_settings", |table| {
      table.id();
      table.string("key").unique();
      table.json("value");
      table.foreign_id("updated_by").nullable().references("users").null_on_delete();
      table.timestamps();
    })
    .await?;

  let key = "homepage_popup";
  // PORT NOTE: PHP json_encode escaped the Arabic text as \uXXXX, serde_json writes it raw. The decoded value is equal.
  let value = json!({
    "enabled": true,
    "title": "صوتك بيعمل فرق!",
    "description": "ساهم في فك الحظر عن الخدمات التقنية في سوريا. صوّت للخدمات الأكثر أهمية بالنسبة لك لتكون من أولويات العمل.",
    "buttonText": "صوّت الآن",
    "dismissText": "لاحقاً",
    "link": "https://unblocksyria.com",
    "version": 1,
  })
  .to_string();
  // TODO(port): unverified, a Timestamp bound in db::query!.
  let now = laravel::now().timestamp();
  // PORT NOTE: PHP's DB::table()->insert() quoted the column names. In raw SQL `key` needs backticks, a reserved word
  // on MySQL. SQLite reads backticks as identifier quotes too.
  // TODO(port): unverified, a backtick-quoted column in db::query! on SQLite and MySQL.
  db::query!(
    tx,
    "INSERT INTO site_settings (`key`, value, created_at, updated_at) VALUES ({key}, {value}, {now}, {now})"
  )
  .insert()
  .await?;

  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_09_05_161133_create_site_settings_table.php (39 lines)
//   confidence: high
//   todos:      2
//   notes:      class A seed row, PHP tests read it. db::query!(tx, "INSERT ..").insert() is the form of migrations.md 8.2 and of the framework's own migrations row (db/migrations.rs:304), so the row is in the migration transaction on every connection; db::table would always use the default connection. down() dropped.
//   review:     4 fixed, 0 rejected
