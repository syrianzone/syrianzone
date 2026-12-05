use laravel::db::{self, Builder, col};
use laravel::model::{BelongsTo, BelongsToMany, Changes, Draft, HasOne, Hooks, join_row, model};
use laravel::time::Timestamp;

use crate::models::city::City;
use crate::models::concerns::folds_search_columns;
use crate::models::route_geometry::RouteGeometry;
use crate::models::stop::Stop;
use crate::models::user::User;
use crate::support::eloquent;

// PORT NOTE: Scout dropped, nothing calls search(). `toSearchableArray()` goes with the trait (models.md section 10).
// PORT NOTE: the column order is the MySQL order of the migrations: `name_ar_fold` after `name_ar`,
// `withdrawn_for_draft_id` after `status`, and `user_id` last.
#[model(hooks, table = "routes")]
pub struct Route {
  pub id: String,
  pub city_id: String,
  pub name_ar: String,
  pub name_ar_fold: Option<String>,
  pub name_en: Option<String>,
  #[default]
  pub color_index: i64,
  pub price_old: Option<i64>,
  pub price_new: Option<i64>,
  #[default]
  pub status: String,
  pub withdrawn_for_draft_id: Option<i64>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,
  pub user_id: Option<i64>,

  #[belongs_to(filter = User::not_trashed())]
  pub user: BelongsTo<Option<User>>,
  #[belongs_to]
  pub city: BelongsTo<City>,
  #[has_one]
  pub geometry: HasOne<Option<RouteGeometry>>,
  #[belongs_to_many]
  pub stops: BelongsToMany<Stop, RouteStop>,
}

/// The pivot columns of `route_stop` that PHP read with `withPivot('order')`. `Route::stops` and `Stop::routes` name
/// it as their second type parameter.
// PORT NOTE: PHP printed the pivot as `pivot` with `route_id`, `stop_id` and `order`. The framework prints the
// declared columns only, under `join` (verified.md trap 14, models.md gotcha 15). No PHP code serializes loaded stops
// or reads `->pivot`, and resources/js reads no `pivot.order`. PHP had no `withTimestamps()`, so the timestamps of
// `route_stop` are not declared here either.
#[join_row(table = "route_stop")]
pub struct RouteStop {
  pub order: i64,
}

/// The pending edit that took this route off the map, if any, is recorded
/// in `withdrawn_for_draft_id` and only that edit's review may restore it.
/// Any status change that does not set the column itself clears it, so a
/// later decision (an admin hiding or republishing the route, a combine or
/// split) is never undone by an old edit's review ending.
// PORT NOTE: `use FoldsSearchColumns` and the `static::saving` closure of `booted()`. Both `saving` closures are both
// hooks here, the fold first, as PHP registered the trait's closure before `booted()` (models.md section 8). The fold
// pairs are those of `search_fold::COLUMNS` for `routes` (models/concerns/folds_search_columns.rs).
impl Hooks for Route {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    // TODO(port): CI has not compiled `Draft::get` and `Draft::set` on `Column<Route, Option<String>>` (the fold, its
    // own TODO) or on `Column<Route, Option<i64>>` (below). By source both type-check (`Option<i64>: IntoExpr` through
    // db/db/neutral/value.rs:399), and a setter stores the column's own type (db/model/embed.rs:49 to 58), so `get` sees
    // an explicit `None`. Prove it: create a Route with and without `withdrawn_for_draft_id`, read both back.
    folds_search_columns::creating(draft, Self::name_ar, Self::name_ar_fold);

    // PHP `isDirty` on a create is "the create sets the column" (models.md section 8).
    if draft.get(Self::status).is_some() && draft.get(Self::withdrawn_for_draft_id).is_none() {
      draft.set(Self::withdrawn_for_draft_id, None);
    }

    Ok(())
  }

  // TODO(port): `updating` and `Changes::has` are not probed (verified.md section 18). The form is the framework's
  // own (db/model/lifecycle.rs:74 to 82 and 245): `has` is true when the column's value differs, as `isDirty`.
  async fn updating(&mut self, changes: &Changes<Self>) -> laravel::Result<()> {
    self.name_ar_fold = folds_search_columns::fold(&self.name_ar);

    if changes.has(Self::status) && !changes.has(Self::withdrawn_for_draft_id) {
      self.withdrawn_for_draft_id = None;
    }

    Ok(())
  }
}

/// One stop of `Route::stop_points`, with its point.
// PORT NOTE: PHP returned a Collection of `object{id: string, name_ar: string, geojson: ?string}`. The rows are only
// read, so they are a `db::table` row struct with the fields of the select list, in its order.
#[derive(Clone, Debug, db::FromRow)]
pub struct StopPoint {
  pub id: String,
  pub name_ar: String,
  // PORT NOTE: MySQL types `ST_AsGeoJSON(..)` as JSON, which a `String` does not decode (queries.md section 7). The
  // value comes decoded, so callers drop their `json_decode`: TransitLines.php:65, TransitAdminController.php:268
  // and 300, TransitPresenter.php:45.
  pub geojson: Option<serde_json::Value>,
}

impl Route {
  // PORT NOTE: a relation definition takes no order. Every load and every query of `stops` applies this
  // (models.md section 3): `.with(Route::stops.query(Route::stops_order))`,
  // `route.stops().query().scope(Route::stops_order)`, or `route.stops().query().order_by(RouteStop::order)` (models.md
  // section 5). The PHP reads also order by hand: TransitRouteComposer.php:121 and 275, TransitAdminService.php:481.
  // TODO(port): a join row column in `order_by` of the related builder is from models.md section 5 and
  // docs/model-relationships.md (`roles.order_by(Membership::created_at.desc())`), not from verified.md.
  pub fn stops_order(query: Builder<Stop>) -> Builder<Stop> {
    query.order_by(RouteStop::order)
  }

  /// Add `stops_count` by counting the pivot rows.
  ///
  /// withCount('stops') counts through a join to the stops table, which the
  /// foreign key on route_stop already guarantees; counting route_stop alone
  /// is the same number from an index on route_id, without touching stops.
  // PERF(port): `selectSub` of `count(*)` over `route_stop` alone. A model query has no `select` or `add_select`
  // (queries.md section 2), so this is `with_count`, which joins `stops` as PHP `withCount('stops')` did. The count
  // is the same, read as `route.stops.count()` and printed as `stops_count`. `with_count` is a method of the model's
  // `Builder<M>` (db/model/relation.rs:650 and 689), and the framework's own test runs it over a `BelongsToMany` with
  // a join row (laravel-rust tests/model_filters.rs:484).
  // PORT NOTE: PHP selected `routes.*` first when the query had no column list. A model query always selects
  // `routes.*`, so that branch goes.
  pub fn scope_with_stops_count(query: Builder<Self>) -> Builder<Self> {
    query.with_count(Self::stops)
  }

  /// This route's stops in travel order, each with its point as GeoJSON, in
  /// one query.
  ///
  /// Geometry cannot come through Eloquent (it is a spatial column and needs
  /// ST_AsGeoJSON), so callers used to load the stops and then ask for each
  /// point separately: one query per stop.
  // PORT NOTE: MySQL only, as in PHP. SQLite has no `ST_AsGeoJSON`, and the PHP tests registered one with
  // `sqliteCreateFunction`, which sqlx cannot do (DECISIONS.md, Database).
  // TODO(port): one `db::raw!` select item with three columns and an alias in the SQL, read into a `db::FromRow`
  // struct, is queries.md section 2 (`selectRaw`, from dbm/query.rs:106 to 114), not verified.md: 11.7 verifies
  // `select_as` into a struct and `.get()` of named columns, and `get` is `select_as` (db/db/builder/execute.rs:145).
  // `ST_AsGeoJSON` into `Option<serde_json::Value>` on MySQL is UNVERIFIED (queries.md section 7).
  pub async fn stop_points(&self) -> laravel::Result<Vec<StopPoint>> {
    db::table("route_stop")
      .join("stops", col("stops.id").eq(col("route_stop.stop_id")))
      .filter(col("route_stop.route_id").eq(self.id.as_str()))
      .order_by("route_stop.order")
      .select([db::raw!("stops.id, stops.name_ar, ST_AsGeoJSON(stops.geometry) as geojson")])
      .get::<StopPoint>()
      .await
  }
}

// PORT STATUS
//   source:     app/Models/Route.php (115 lines)
//   confidence: medium
//   todos:      4
//   notes:      String key that the caller gives; hooks fold name_ar through concerns::folds_search_columns and clear withdrawn_for_draft_id on a status change (updating and Changes::has are not probed; Draft::get/set on Option<String> and Option<i64> columns are not compiled yet); RouteStop is the #[join_row(table = "route_stop")] that Stop::routes also names; stops_order orders by RouteStop::order (not in verified.md), and TransitRouteComposer.php:121, 275 and TransitAdminService.php:481 order by it; scope_with_stops_count is with_count(Route::stops) (framework test model_filters.rs:484); stop_points is a db::table join with one db::raw! select item (queries.md, not verified.md) into StopPoint with geojson as Option<serde_json::Value>, MySQL only, so TransitLines.php:65, TransitAdminController.php:268 and 300 and TransitPresenter.php:45 drop their json_decode; user has filter = User::not_trashed(); Scout and toSearchableArray dropped (M6).
//   review:     4 fixed, 2 rejected
