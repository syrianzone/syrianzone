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
  #[arg(long)]
  table: Option<String>,
  console: &mut Console,
) -> laravel::Result<u8> {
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
//   todos:      0
//   notes:      calls the real search_fold::columns_for(&str) -> &[&str], COLUMNS and backfill(Option<&str>) -> laravel::Result<i64>; the first paragraph of the doc comment is the PHP $description, the rest is the class comment and shows in --help; a let chain (edition 2024)
