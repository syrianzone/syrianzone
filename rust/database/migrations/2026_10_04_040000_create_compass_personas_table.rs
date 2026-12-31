use laravel::db::{self, AnyTransaction};
use serde_json::Value;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  // Admin-managed personas (spectra). One is chosen per run by the same whitened distance the figures use, and its
  // copy is shown on the result page and the share image.
  tx.schema()
    .create("compass_personas", |table| {
      table.id();
      table.string("slug").unique(); // stable id stored on results
      table.string("name");
      table.string("icon").length(64).nullable(); // lucide icon name
      table.text("short").nullable(); // ~30-word summary
      table.json("stances"); // string[]
      table.text("factoid").nullable(); // ~100-word historical note
      table.json("center"); // {axisId: number|null}
      table.json("ranges").nullable(); // {axisId: {min,max}} optional windows
      table.boolean("enabled").default(true);
      table.integer("sort_order").unsigned().default(0);
      table.timestamps();

      table.index(["enabled", "sort_order"]);
    })
    .await?;

  // Seed the built-in personas as ENABLED (the decision for this module), in the migration so a fresh/test database
  // has them without a seeder.
  //
  // PORT NOTE: PHP required database/seeders/data/compass_personas.php at run time. The port compiles in the JSON copy
  // of that file (DECISIONS.md, Database).
  // TODO(port): unverified, include_str! of a file outside rust/ in a migration module.
  let seed = serde_json::from_str::<Vec<Value>>(include_str!("../../../database/seeders/data/compass_personas.json"))?;
  // TODO(port): unverified, a Timestamp bound in db::query!.
  let now = laravel::now().timestamp();
  // PERF(port): DB::table()->insert($rows) was one statement for all rows.
  // TODO(port): unverified, insert() on db::query!(tx, ..), and usize and Option<&str> bindings (query.rs:328, value.rs:263, 399).
  for (i, persona) in seed.iter().enumerate() {
    let slug = persona["id"].as_str();
    let name = persona["name"].as_str();
    let icon = persona["icon"].as_str();
    let short = persona["short"].as_str();
    let stances = serde_json::to_string(&persona["stances"])?;
    let factoid = persona["factoid"].as_str();
    let center = serde_json::to_string(&persona["center"])?;
    let ranges = None::<&str>;
    let enabled = true;
    db::query!(
      tx,
      "INSERT INTO compass_personas
         (slug, name, icon, short, stances, factoid, center, ranges, enabled, sort_order, created_at, updated_at)
       VALUES
         ({slug}, {name}, {icon}, {short}, {stances}, {factoid}, {center}, {ranges}, {enabled}, {i}, {now}, {now})"
    )
    .insert()
    .await?;
  }

  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_10_04_040000_create_compass_personas_table.php (59 lines)
//   confidence: medium
//   todos:      3
//   notes:      class A seed (10 rows, tests read them). include_str! needs database/seeders/data/compass_personas.json in the commit: rust/porting/golden/gen_compass_data.php writes it, a JSON list with the keys of the PHP rows. The insert loop and its bindings have no proof in verified.md. down() dropped.
//   review:     1 fixed, 0 rejected
