use laravel::db::{self, AnyTransaction};
use serde_json::Value;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  // Admin-managed compass roster. Replaces the compiled figures.ts as the source the matcher runs against: the client
  // is handed the enabled rows.
  tx.schema()
    .create("compass_figures", |table| {
      table.id();
      table.string("name").unique();
      table.string("category").length(32); // founder|baath|islam|civ|kurd|minority|current
      table.string("align").length(64).default("neutral"); // foreign alignment blocs, e.g. "west/neutral"
      table.json("positions"); // {axisId: number|null}
      table.string("image_path").nullable(); // storage key (R2 or public)
      table.string("image_url").length(2048).nullable(); // resolved URL the client renders
      table.boolean("enabled").default(false);
      table.integer("sort_order").unsigned().default(0);
      table.timestamps();

      table.index(["enabled", "sort_order"]);
    })
    .await?;

  // Seed the built-in roster as DISABLED. Doing it in the migration (rather than a seeder) guarantees the rows exist
  // after any `migrate`, including a fresh test database. Enabling them is an explicit operator action.
  //
  // PORT NOTE: PHP required database/seeders/data/compass_figures.php at run time. The port compiles in the JSON copy
  // of that file (DECISIONS.md, Database).
  // TODO(port): unverified, include_str! of a file outside rust/ in a migration module.
  let seed = serde_json::from_str::<Vec<Value>>(include_str!("../../../database/seeders/data/compass_figures.json"))?;
  // TODO(port): unverified, a Timestamp bound in db::query!.
  let now = laravel::now().timestamp();
  // PERF(port): DB::table()->insert($rows) was one statement for all rows.
  // TODO(port): unverified, insert() on db::query!(tx, ..), and usize and Option<&str> bindings (query.rs:328, value.rs:263, 399).
  for (i, figure) in seed.iter().enumerate() {
    let name = figure["name"].as_str();
    let category = figure["category"].as_str();
    let align = figure["align"].as_str();
    let positions = serde_json::to_string(&figure["positions"])?;
    let image_path = None::<&str>;
    let image_url = figure["image"].as_str();
    let enabled = false;
    db::query!(
      tx,
      "INSERT INTO compass_figures
         (name, category, align, positions, image_path, image_url, enabled, sort_order, created_at, updated_at)
       VALUES
         ({name}, {category}, {align}, {positions}, {image_path}, {image_url}, {enabled}, {i}, {now}, {now})"
    )
    .insert()
    .await?;
  }

  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_10_04_020000_create_compass_figures_table.php (55 lines)
//   confidence: medium
//   todos:      3
//   notes:      class A seed (41 rows, tests read them). include_str! needs database/seeders/data/compass_figures.json in the commit: rust/porting/golden/gen_compass_data.php writes it, a JSON list with the keys of the PHP rows. The insert loop and its bindings have no proof in verified.md. down() dropped.
//   review:     1 fixed, 0 rejected
