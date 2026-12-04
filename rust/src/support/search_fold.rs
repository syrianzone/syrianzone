//! Where the Arabic fold is stored.
//!
//! A `LIKE '%…%'` search over a runtime expression cannot use an index and re-folds every row on every keystroke, so
//! each searched Arabic text column gets a `*_fold` twin: written by `App\Models\Concerns\FoldsSearchColumns` on
//! save, filled for existing rows by the migration that adds the columns, and rebuilt by `search:backfill-fold` after
//! a rule change in `arabic_search::fold`.
//!
//! `COLUMNS` is the one list of what is stored folded: the trait and the backfill both read it, so a table cannot be
//! given a fold column and then be forgotten by the writers. Only Arabic text is listed. An English or numeric
//! column is matched with the raw pattern.

use laravel::db::{self, AnyRow, Values, col};

use crate::support::arabic_search;

/// Searched Arabic text column per table.
pub const COLUMNS: [(&str, &[&str]); 10] = [
  ("routes", &["name_ar"]),
  ("stops", &["name_ar"]),
  ("places", &["name", "description"]),
  ("phonebook_entries", &["name_ar"]),
  ("official_entities", &["name_ar", "description_ar"]),
  ("gov_apps", &["name_ar", "description_ar"]),
  ("govt_officials", &["full_name_ar", "display_name_ar", "bio_summary_ar"]),
  ("govt_official_aliases", &["alias_ar"]),
  ("govt_office_slots", &["title_ar"]),
  ("govt_tenures", &["role_title_ar"]),
];

/// The fold column that stores `column`.
pub fn column(column: &str) -> String {
  format!("{column}_fold")
}

/// The searched Arabic columns of `table`.
pub fn columns_for(table: &str) -> &'static [&'static str] {
  COLUMNS
    .iter()
    .find(|(name, _)| *name == table)
    .map(|(_, columns)| *columns)
    .unwrap_or_default()
}

/// Re-fold every row of one table or of all of them, in id order.
///
/// Idempotent: a row whose fold columns already match is left untouched, so a re-run writes nothing. Only the fold
/// columns are written. `updated_at` stays as it was, because re-folding is not an edit of the row (the sitemap's
/// lastmod reads it).
///
/// A table or column that does not exist yet is skipped: the migration that added the first ones calls this, and a
/// later rule change adds more.
///
/// Returns the number of rows written.
pub async fn backfill(table: Option<&str>) -> laravel::Result<i64> {
  let mut written = 0;

  let names: Vec<&str> = match table {
    None => COLUMNS.iter().map(|(name, _)| *name).collect(),
    Some(table) => vec![table],
  };
  for name in names {
    written += backfill_table(name).await?;
  }

  Ok(written)
}

async fn backfill_table(table: &str) -> laravel::Result<i64> {
  // TODO(port): this runs on the default connection, and so does every `db::table(..)` below. The one caller, the
  // 2026_11_13_120000 migration, needs it on its `tx`: PHP's Schema and DB facades shared the migration's connection.
  // That a call without `tx` joins the transaction is UNVERIFIED (migrations.md 8.1). If it does not, `has_column`
  // misses the uncommitted fold columns and this returns 0 without a write, or it waits on a lock (verified.md
  // trap 19). Then `backfill` must take the `AnyTransaction`.
  let connection = db::default_connection()?;

  if !connection.schema().has_table(table).await? {
    return Ok(0);
  }

  let mut columns: Vec<&str> = Vec::new();
  for column in columns_for(table) {
    if connection.schema().has_column(table, *column).await? && connection.schema().has_column(table, self::column(column)).await? {
      columns.push(column);
    }
  }

  if columns.is_empty() {
    return Ok(0);
  }

  let fold_columns: Vec<String> = columns.iter().map(|column| self::column(column)).collect();
  let mut written = 0;

  let mut selected = vec!["id".to_owned()];
  selected.extend(columns.iter().map(|column| (*column).to_owned()));
  selected.extend(fold_columns.iter().cloned());

  // PORT NOTE: PHP's chunkById starts each page after the last id of the one before it (`id > ?`), so the loop's own
  // updates and rows written meanwhile never shift a page. The framework's `chunk_by_id` reads that key as an `i64`,
  // and nine of the ten tables have a string or uuid key (only `places` has `$table->id()`), so the pages are built
  // here in the same shape.
  // TODO(port): no test runs this loop yet (the port of tests/Feature/SearchFoldTest.php is pending). These calls are
  // from the 0.1.3 source, not verified.md: `has_table` and `has_column` on an `AnyConnection` (verified.md has them
  // on a transaction), `limit` with `col(..).gt(..)` on `db::table`, `into_query().select()`, `AnyRow::try_get`,
  // `Values::new` and `set`, and `update` on a filtered `db::table`. All but `gt` and the `AnyRow` import compiled in
  // CI with the pilot.
  let mut last_id: Option<Key> = None;
  loop {
    let query = db::table(table).select(selected.clone()).order_by("id").limit(500);
    let query = match &last_id {
      None => query,
      Some(Key::Integer(id)) => query.filter(col("id").gt(*id)),
      Some(Key::Text(id)) => query.filter(col("id").gt(id.clone())),
    };
    let rows = query.into_query().select().await?;

    for row in &rows {
      let mut folds: Vec<(String, Option<String>)> = Vec::new();

      for column in &columns {
        let value = row.try_get::<Option<String>>(*column)?;
        folds.push((self::column(column), value.map(|value| arabic_search::fold(&value))));
      }

      let mut stale = false;
      for (fold, value) in &folds {
        if row.try_get::<Option<String>>(fold.as_str())? != *value {
          stale = true;
        }
      }

      if !stale {
        continue;
      }

      let mut values = Values::new();
      for (fold, value) in folds {
        values = values.set(fold, value);
      }

      match key(row)? {
        Key::Integer(id) => db::table(table).filter(col("id").eq(id)).update(values).await?,
        Key::Text(id) => db::table(table).filter(col("id").eq(id)).update(values).await?,
      };
      written += 1;
    }

    if rows.len() < 500 {
      break;
    }
    last_id = rows.last().map(key).transpose()?;
  }

  Ok(written)
}

/// `$row->id` as it came: an integer on `places`, a string or a uuid on the other tables.
enum Key {
  Integer(i64),
  Text(String),
}

// TODO(port): the key type is read from each row, because PHP passed `$row->id` as it came. `i64` comes first, and a
// text key fails that decode (sqlx checks the column type, laravel-rust-database neutral/row.rs `impl Decode for
// i64`) and is read as a `String`. A MySQL BIGINT UNSIGNED key decodes as `i64` up to `i64::MAX`, above it both arms
// fail (an auto-increment id does not get there). The same probe compiled inline in CI with the pilot. No test runs it.
fn key(row: &AnyRow) -> laravel::Result<Key> {
  match row.try_get::<i64>("id") {
    Ok(id) => Ok(Key::Integer(id)),
    Err(_) => row.try_get::<String>("id").map(Key::Text),
  }
}

// PORT STATUS
//   source:     app/Support/SearchFold.php (128 lines)
//   confidence: medium
//   todos:      3
//   notes:      backfill is async, takes Option<&str>, returns laravel::Result<i64>; it runs on the default connection and has no tx parameter, see the TODO in backfill_table: the 2026_11_13_120000 migration must not call it until CI shows that the call joins its transaction; chunkById is a keyset loop (id > last id, as PHP) over the private Key enum, because the framework's chunk_by_id needs an i64 key; new in this review and not compiled yet: col("id").gt(..) and the laravel::db::AnyRow import; the other db calls compiled with the pilot and no test runs them
//   review:     2 fixed, 2 rejected
