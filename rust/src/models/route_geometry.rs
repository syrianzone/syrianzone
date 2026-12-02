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
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[belongs_to]
  pub route: BelongsTo<Route>,
}

// PORT STATUS
//   source:     app/Models/RouteGeometry.php (18 lines)
//   confidence: high
//   todos:      1
//   notes:      no field for the spatial geometry, so create! cannot insert a RouteGeometry (NOT NULL, no default); every write is raw SQL with ST_GeomFromGeoJSON, as in PHP; route reads route_id (String) and needs crate::models::route::Route of the same wave; the timestamps print through support/eloquent.rs.
