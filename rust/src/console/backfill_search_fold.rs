use laravel::console::{Console, command};

use crate::support::search_fold;

/// Recompute the stored *_fold search columns
///
/// Re-fold the stored `*_fold` search columns.
///
/// The columns are written when a row is saved, so this is only needed after the
/// fold rules themselves change (`arabic_search::fold()`): existing rows still
/// carry the fold the old rules produced. It is chunked and idempotent, so a
/// re-run writes nothing, and it never touches `updated_at`.
#[command("search:backfill-fold")]
pub async fn handle(
  /// Only this table
  // PHP `{--table=}` is VALUE_OPTIONAL: a bare `--table` reads null and re-folds every table.
  // TODO(port): UNVERIFIED: `Option<Option<String>>` is the clap derive form of an option with an optional value
  // (`num_args = 0..=1`). The macro passes the field to clap as it is (macros src/command.rs:196). Not in verified.md.
  #[arg(long)]
  table: Option<Option<String>>,
  console: &mut Console,
) -> laravel::Result<u8> {
  let table = table.flatten();
  if let Some(table) = &table
    && search_fold::columns_for(table).is_empty()
  {
    console.error(format!(
      "No folded columns for {}. Known tables: {}.",
      table,
      search_fold::COLUMNS.iter().map(|(name, _)| *name).collect::<Vec<_>>().join(", "),
    ));

    return Ok(1);
  }

  let written = search_fold::backfill(table.as_deref()).await?;

  console.info(format!("{written} row(s) re-folded."));

  Ok(0)
}

// PORT STATUS
//   source:     app/Console/Commands/BackfillSearchFold.php (42 lines)
//   confidence: high
//   todos:      1
//   notes:      calls the real search_fold::columns_for(&str) -> &[&str], COLUMNS and backfill(Option<&str>) -> laravel::Result<i64>; the first paragraph of the doc comment is the PHP $description, the rest is the class comment and shows in --help; a let chain (edition 2024); table is Option<Option<String>> so a bare --table is None as in PHP, flattened in the first line
//   review:     1 fixed, 0 rejected
