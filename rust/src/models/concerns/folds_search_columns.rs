//! Keeps the `*_fold` search columns in step with the Arabic text they fold.
//!
//! Every writer (admin panel, import, MCP tool, seeder, moderation service) goes
//! through the model, so filling the fold on `saving` means no call site has to
//! know the column exists. `search_fold::COLUMNS` decides which columns a table
//! folds.
//!
//! PORT NOTE: the PHP trait registers one `saving` closure that loops over `SearchFold::columnsFor($model->getTable())`
//! and reads and writes the attributes by name. A Rust model has typed columns and no `saving` hook, and a trait cannot
//! add to a model's one `impl Hooks`. So each of the 10 models has `#[model(hooks)]` and calls this file once for each
//! pair of `search_fold::COLUMNS`, in both hooks (models.md section 8):
//!
//! ```ignore
//! impl Hooks for Place {
//!   async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
//!     folds_search_columns::creating(draft, Self::name, Self::name_fold);
//!     folds_search_columns::creating(draft, Self::description, Self::description_fold);
//!     Ok(())
//!   }
//!
//!   async fn updating(&mut self, _changes: &Changes<Self>) -> laravel::Result<()> {
//!     self.name_fold = folds_search_columns::fold(&self.name);
//!     self.description_fold = folds_search_columns::fold(&self.description);
//!     Ok(())
//!   }
//! }
//! ```
//!
//! The model's list of pairs replaces the read of `search_fold::COLUMNS`: nothing checks that the two agree.
//! A write that is not on a model (`db::table`, `upsert`, a bulk `update!`) runs no hook (verified.md trap 22), where
//! PHP's `Model::insert` and query-builder writes also skipped `saving`.

use laravel::model::{Column, Draft};

use crate::support::arabic_search;

/// The text of a folded column: `String` for a NOT NULL column, `Option<String>` for a nullable one.
pub trait FoldSource {
  /// PHP `$model->getAttribute($column)`: `None` for NULL.
  fn fold_source(&self) -> Option<&str>;
}

impl FoldSource for String {
  fn fold_source(&self) -> Option<&str> {
    Some(self.as_str())
  }
}

impl FoldSource for Option<String> {
  fn fold_source(&self) -> Option<&str> {
    self.as_deref()
  }
}

/// PHP `$value === null ? null : ArabicSearch::fold((string) $value)`.
pub fn fold<T: FoldSource>(value: &T) -> Option<String> {
  value.fold_source().map(arabic_search::fold)
}

/// The `saving` closure of `bootFoldsSearchColumns` on a create, for one column.
///
/// A column that the create does not set reads as NULL, as `getAttribute` did, and its fold is set to NULL.
pub fn creating<M, T>(draft: &mut Draft<M>, column: Column<M, T>, fold_column: Column<M, Option<String>>)
where
  T: FoldSource + 'static,
{
  let value = draft.get(column).and_then(FoldSource::fold_source);
  let folded = value.map(arabic_search::fold);
  // set, not the create's fields: a fold column is derived, so no caller gives it.
  draft.set(fold_column, folded);
}

// PORT STATUS
//   source:     app/Models/Concerns/FoldsSearchColumns.php (33 lines)
//   confidence: medium
//   todos:      0
//   notes:      no Rust trait hook: fold(&T) -> Option<String> and creating(draft, column, fold_column), which each of the 10 models calls from its own impl Hooks (creating and updating) with its pairs from search_fold::COLUMNS; no implementer yet, so the compiler has not seen Draft::get/set with Column<M, Option<String>> (set needs Option<String>: IntoExpr, from expr.rs:1561, not verified.md); every *_fold field is Option<String>.
