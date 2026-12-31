use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;

use crate::models::route::Route;
use crate::support::eloquent;

#[model(table = "route_geometries")]
pub struct RouteGeometry {
  pub id: i64,
  pub route_id: String,
  // PORT NOTE: `geometry` (a LINESTRING or a MULTILINESTRING) comes here. It is a spatial column, which a model field
  // cannot hold, so it has no field and is read and written with raw SQL (models.md section 4, queries.md section 7).
  // TODO(port): `geometry` is NOT NULL without a default, so `create!(RouteGeometry { .. })` fails at the insert, where
  // PHP listed it in `$fillable`. No PHP code writes this model: every insert is a `DB::statement` with
  // `ST_GeomFromGeoJSON`, which ports to `db::query!(..).statement()` (queries.md section 4).
  // TODO(port): a model query selects `*` (db/model/query.rs:21), so every read of this model, `RouteGeometry::find`
  // or a load of `Route::geometry`, also brings the `geometry` column back, which no field reads. No probe reads a
  // model from a table with a spatial column on MySQL. No PHP code reads this model through Eloquent today.
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[belongs_to]
  pub route: BelongsTo<Route>,
}

// PORT STATUS
//   source:     app/Models/RouteGeometry.php (18 lines)
//   confidence: medium
//   todos:      2
//   notes:      no field for the spatial geometry, so create! cannot insert a RouteGeometry (NOT NULL, no default); every write is raw SQL with ST_GeomFromGeoJSON, as in PHP; a model read also gets the geometry column, unprobed on MySQL; route reads route_id (String) and needs crate::models::route::Route of the same wave; the timestamps print through support/eloquent.rs.
//   review:     1 fixed, 0 rejected
