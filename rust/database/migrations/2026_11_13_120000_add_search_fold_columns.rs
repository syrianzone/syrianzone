use laravel::db::AnyTransaction;

/// The stored Arabic fold behind every `LIKE` search.
///
/// `GlobalSearchController`, the transit search and the Mishwar places list used to compare the query against the raw
/// column, so «احمد» never found «أحمد» and «صلاه» never found «صلاة» on the server (the browser already folded both
/// sides). Comparing folded to folded is what closes that gap; storing the fold keeps the comparison a plain column
/// read instead of a `REPLACE()` chain that no index can answer.
///
/// A `*_fold` column mirrors the type of the column it folds: `string(255)` for a name, `text` for a description, so a
/// long description cannot overflow. The backfill runs here (one statement per row group, in chunks) because both
/// tables are already populated in production and a `CREATE INDEX` cannot express a fold. `search:backfill-fold` runs
/// the same code after a rule change.
///
/// PORT NOTE: the backfill is not ported yet (the TODO at the end of `migrate`), so a database with rows keeps every
/// `*_fold` column NULL after this file.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("routes", |table| {
      table.string("name_ar_fold").length(255).nullable().after("name_ar");
      // TODO(port): unverified, .name(..) on an index definition. IndexDefinition::name is in the 0.1.3 source
      // (blueprint.rs:1231), not in verified.md. This file has 6 of them.
      table.index("name_ar_fold").name("routes_name_ar_fold_index");
    })
    .await?;

  tx.schema()
    .alter("stops", |table| {
      table.string("name_ar_fold").length(255).nullable().after("name_ar");
      table.index("name_ar_fold").name("stops_name_ar_fold_index");
    })
    .await?;

  tx.schema()
    .alter("places", |table| {
      table.string("name_fold").length(255).nullable().after("name");
      table.index("name_fold").name("places_name_fold_index");
      table.text("description_fold").nullable().after("description");
    })
    .await?;

  tx.schema()
    .alter("phonebook_entries", |table| {
      table.string("name_ar_fold").length(255).nullable().after("name_ar");
      table.index("name_ar_fold").name("phonebook_entries_name_ar_fold_index");
    })
    .await?;

  tx.schema()
    .alter("official_entities", |table| {
      table.string("name_ar_fold").length(255).nullable().after("name_ar");
      table.index("name_ar_fold").name("official_entities_name_ar_fold_index");
      table.text("description_ar_fold").nullable().after("description_ar");
    })
    .await?;

  tx.schema()
    .alter("gov_apps", |table| {
      table.string("name_ar_fold").length(255).nullable().after("name_ar");
      table.index("name_ar_fold").name("gov_apps_name_ar_fold_index");
      table.text("description_ar_fold").nullable().after("description_ar");
    })
    .await?;

  // TODO(port): calls crate::support::search_fold::backfill(None), not ported yet (w1-support-root-1). Read its real
  // signature when it lands and drop the row count it returns, as PHP did. It must run on `tx`: on SQLite the fold
  // columns above are not committed yet, and PHP ran no transaction here. A fresh database has no rows, so it writes
  // nothing there.
  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_11_13_120000_add_search_fold_columns.php (99 lines)
//   confidence: medium
//   todos:      2
//   notes:      class C (migrations.md 8.3). The six alter calls are ported; SearchFold::backfill() stays a TODO until src/support/search_fold.rs exists, and it must take tx. Until then a database with rows keeps NULL folds after this file; a fresh one has no rows. after() is from blueprint.rs:941 and compile.rs:696 (MySQL only, SQLite skips it), not verified.md, with no use-site TODO as in the sibling migrations. Each PHP index name equals the default name; .name() keeps the PHP call. down() dropped.
//   review:     2 fixed, 1 rejected
