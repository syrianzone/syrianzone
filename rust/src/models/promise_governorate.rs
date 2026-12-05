use laravel::model::model;

/// Pivot row: a promise scoped to one governorate (see App\Support\Governorates).
///
/// PORT NOTE: the table's key is (`promise_id`, `governorate`) and PHP sets `$primaryKey = null`. A model needs one
/// key field, so `#[key]` is on `governorate` (models.md, decision M4). The key is not unique: use reads, `insert`
/// and query writes only. `create!` reads the new row back by this key on MySQL and can return another row.
/// `delete()` and `update!` on a loaded row are forbidden too: they filter on this key alone and hit every promise
/// with the same governorate.
#[model(table = "promise_governorate")]
pub struct PromiseGovernorate {
  pub promise_id: String,
  #[key]
  pub governorate: String,
}

// PORT STATUS
//   source:     app/Models/PromiseGovernorate.php (19 lines)
//   confidence: high
//   todos:      0
//   notes:      keyless in PHP, #[key] on governorate by decision M4; promise_id is the String key of a HasUuids model; no timestamp fields; no create!, update! or delete() on a row of this model (models.md gotcha 8): PromiseEditor.php:497 to 531 uses query deletes and insert; the composite primary key is in the ported migration 2026_11_08_100000.
//   review:     0 fixed, 0 rejected (earlier run: 1 fixed, 0 rejected)
