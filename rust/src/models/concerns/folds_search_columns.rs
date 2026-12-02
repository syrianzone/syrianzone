//! Keeps the `*_fold` search columns in step with the Arabic text they fold.
//!
//! Every writer (admin panel, import, MCP tool, seeder, moderation service) goes
//! through the model, so filling the fold on `saving` means no call site has to
//! know the column exists. Each model's `impl Hooks` lists the pairs of `search_fold::columns_for(<table>)`: see the
//! PORT NOTE, the list is by hand.
//!
//! PORT NOTE: the PHP trait registers one `saving` closure that loops over `SearchFold::columnsFor($model->getTable())`
//! and reads and writes the attributes by name. A Rust model has typed columns and no `saving` hook, and a trait cannot
//! add to a model's one `impl Hooks`. So each of the 10 models has `#[model(hooks)]` and calls this file once for each
//! pair of `search_fold::COLUMNS`, in both hooks:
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
//! The model's list of pairs replaces the read of `search_fold::COLUMNS`: nothing checks that the two agree, so a
//! column added to `COLUMNS` and not to its model gets no fold and no error.
//! TODO(port): a test that creates each of the 10 models and asserts that every column of
//! `search_fold::columns_for(table)` has its `*_fold` set. Write it with the first model that has the hooks.
//!
//! A write that is not on a model (`db::table`, `upsert`, a bulk `update!`) runs no hook (verified.md trap 22), where
//! PHP's `Model::insert` and query-builder writes also skipped `saving`.
//!
//! PORT NOTE: `updating` is not `saving`. The two differ only when a fold is stale (a row written by `db::table`, or a
//! fold rule change before its backfill):
//! - An update with no changes runs no hook (db/model/update.rs:466, models.md gotcha 12). PHP fired `saving` before
//!   the dirty check, so a clean `save()` repaired a stale fold and moved `updated_at`. Here `search_fold::backfill`
//!   is the only repair.
//! - `updating` runs on every model update, also where PHP fired no `saving`: `update!(m { x += 1 })` (PHP
//!   `increment` and `decrement`), a `quietly()` update and the `GovApp` soft delete (`runSoftDelete` is a query
//!   update). Those writes then also repair a stale fold, and PHP wrote only its own columns.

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
///
/// `draft.get` is also `None` when the create gives the column an expression with no Rust value (`col(..)`,
/// `db::raw!`, a column comparison in a find-or-create: db/model/lifecycle.rs:107, db/builder/model.rs:57). The row
/// then gets text and a NULL fold, where PHP folded the attribute. No call site does this today: the find-or-create
/// calls on the fold models key on `slug` or `id`.
/// TODO(port): fail loudly on such a value. `Draft` has no public test for "set, with no typed value".
/// TODO(port): no model calls this yet, so CI has not compiled `Draft::get` and `Draft::set` on
/// `Column<M, Option<String>>`. A setter stores the column's own `T` (db/model/embed.rs:49 to 58), so `get` should
/// see it. Prove it with the first model: create a `Place` with `description` set, assert `description_fold` is Some.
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
//   todos:      3
//   notes:      no Rust trait hook: fold(&T) -> Option<String> and creating(draft, column, fold_column), which each of the 10 models calls from its own impl Hooks (creating and updating) with its pairs from search_fold::COLUMNS. No caller yet and models.md section 8 inlines the fold instead, so the coordinator must choose one coding. Not compiled by CI: Draft::get/set with Column<M, Option<String>> (set needs Option<String>: IntoExpr, from expr.rs:1561, not verified.md). updating is not saving: see the second PORT NOTE. Every *_fold field is Option<String>.
//   review:     7 fixed, 3 rejected
