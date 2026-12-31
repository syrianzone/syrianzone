use laravel::db::Builder;
use laravel::model::{BelongsTo, BelongsToMany, Changes, Draft, Hooks, model};
use laravel::time::Timestamp;

use crate::models::city::City;
use crate::models::concerns::folds_search_columns;
use crate::models::route::{Route, RouteStop};
use crate::support::eloquent;

// PORT NOTE: Scout dropped, nothing calls search(). `toSearchableArray()` goes with the trait (models.md section 10).
#[model(table = "stops", hooks)]
pub struct Stop {
  pub id: String,
  pub city_id: String,
  pub name_ar: String,
  pub name_ar_fold: Option<String>,
  // PORT NOTE: `geometry` (point) comes here. It is a spatial column, which a model field cannot hold, so it has no
  // field and is read and written with raw SQL (models.md section 4).
  // TODO(port): `geometry` is NOT NULL without a default, so `create!(Stop { .. })` fails at the insert, where PHP
  // filled it through `$fillable`. A Stop insert is a `db::table("stops")` insert with the spatial value, which runs
  // no hook (verified.md trap 22): that insert must set `name_ar_fold` itself.
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[belongs_to]
  pub city: BelongsTo<City>,
  // PORT NOTE: PHP printed each route's pivot as `pivot` with `stop_id`, `route_id` and `order`. The framework prints
  // the declared columns of `RouteStop` only (`order`), under `join` (verified.md trap 14).
  #[belongs_to_many]
  pub routes: BelongsToMany<Route, RouteStop>,
}

// PORT NOTE: `use FoldsSearchColumns`. The trait's `saving` closure is both hooks here, with the pairs of
// `search_fold::COLUMNS` for `stops` (models/concerns/folds_search_columns.rs).
impl Hooks for Stop {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    // TODO(port): CI has not compiled `folds_search_columns::creating` with a `Column<Stop, Option<String>>` yet
    // (its own TODO). Prove it: create a Stop row through the model, assert `name_ar_fold` is Some.
    folds_search_columns::creating(draft, Self::name_ar, Self::name_ar_fold);

    Ok(())
  }

  // TODO(port): `updating` is not probed: verified.md 11.13 has `creating` and `deleting` only. The form is the
  // framework's own (db/model/lifecycle.rs), as in models/route.rs.
  async fn updating(&mut self, _changes: &Changes<Self>) -> laravel::Result<()> {
    self.name_ar_fold = folds_search_columns::fold(&self.name_ar);

    Ok(())
  }
}

impl Stop {
  // PORT NOTE: a relation definition takes no order. Every load and every query of `routes` applies this
  // (models.md section 3): `.with(Stop::routes.query(Stop::routes_order))`.
  // TODO(port): a join row column in `order_by` of the related builder is from models.md section 5 and
  // docs/model-relationships.md (`roles.order_by(Membership::created_at.desc())`), not from verified.md.
  pub fn routes_order(query: Builder<Route>) -> Builder<Route> {
    query.order_by(RouteStop::order)
  }
}

// PORT STATUS
//   source:     app/Models/Stop.php (40 lines)
//   confidence: medium
//   todos:      4
//   notes:      String key that the caller gives; hooks fold name_ar through concerns::folds_search_columns (creating with Column<Stop, Option<String>> is not compiled yet, updating is not probed and is not PHP saving: no hook on a clean update); no field for the spatial geometry, so create! cannot insert a Stop (NOT NULL, no default) and the JSON has no geometry key: inserts are db::table with the spatial value and their own fold, but only where PHP used Stop::create, which is tests only (TransitRouteWithdrawalTest.php:142, SearchFoldTest.php:115, PublicContractTest.php:99, TransitHardeningTest.php:394): the raw INSERT INTO stops of TransitImports.php:115, TransitAdminService.php:632 and StagingTransitSeeder.php:318 ran no saving hook in PHP either and leave name_ar_fold NULL, and TransitAdminService.php:506 folds by hand; routes names crate::models::route::{Route, RouteStop}, RouteStop is #[join_row(table = "route_stop")] with `order` and prints as join {order}, not pivot {stop_id, route_id, order}; the relation takes no order, so every load of routes needs .query(Stop::routes_order) (PHP has no caller of Stop::routes in app/ or database/: TransitNetwork.php:219 is Stop::query() with a whereExists on route_stop); routes_order orders by RouteStop::order, a bare column (From<Column<M, T>> for Order, model/column.rs:588), not in verified.md; Scout and toSearchableArray dropped (M6).
//   review:     7 fixed, 3 rejected
