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

use laravel::db::{self, Values, col};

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

  // PORT NOTE: chunkById became offset pages, the loop does not change the row set. `chunk_by_id` reads the key as
  // an `i64` and needs fixed fields, and `routes` and `stops` have string keys (queries.md section 3).
  let mut page = 1;
  loop {
    let rows = db::table(table)
      .select(selected.clone())
      .order_by("id")
      .for_page(page, 500)
      .into_query()
      .select()
      .await?;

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

      // TODO(port): the key is an integer on some tables and a string on others, and PHP passed `$row->id` as it
      // came. This tries `i64` first and expects the decode of a text key to fail. Not compiled and not run. A MySQL
      // BIGINT UNSIGNED key decodes as `i64` (laravel-rust-database row.rs, `impl Decode for i64`).
      match row.try_get::<i64>("id") {
        Ok(id) => db::table(table).filter(col("id").eq(id)).update(values).await?,
        Err(_) => db::table(table).filter(col("id").eq(row.try_get::<String>("id")?)).update(values).await?,
      };
      written += 1;
    }

    if rows.len() < 500 {
      break;
    }
    page += 1;
  }

  Ok(written)
}

// PORT STATUS
//   source:     app/Support/SearchFold.php (128 lines)
//   confidence: medium
//   todos:      2
//   notes:      backfill is async, takes Option<&str>, returns laravel::Result<i64>; it runs on the default connection and has no tx parameter, see the TODO in backfill_table: the 2026_11_13_120000 migration must not call it until CI shows that the call joins its transaction; AnyRow, Values::set, for_page, into_query and default_connection().schema() are from the 0.1.3 source, not from verified.md
//   review:     2 fixed, 1 rejected
