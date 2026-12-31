# Appendix: models

Eloquent models, casts, relationships, scopes, model events, observers, factories and seeders. Read `PORTING.md`, `DECISIONS.md` and `verified.md` sections 0, 11, 16, 17 and 18 first. Section 3 is the naming contract that `DECISIONS.md` refers to: other units call these names, so use them exactly. Section 13 lists the decisions that every row applies.

Module paths: `modgen.py` writes every `mod.rs` with `pub mod` lines only, no re-exports. Name a model by its file: `crate::models::poll::Poll`, `crate::models::route::RouteStop`, `crate::models::population::population_rainfall::PopulationRainfall`. Never `crate::models::Poll`.

Citations: `docs/` is the docs folder of the `laravel-rust-0.1.3` crate. `fw/` is `laravel-rust-0.1.3/src/` and `fwt/` is `laravel-rust-0.1.3/tests/`. `mm/` is `laravel-rust-model-macros-0.1.3/src/`. `db/` is `laravel-rust-database-0.1.3/src/`. `dm/` is `laravel-rust-database-macros-0.1.3/src/`. `core/` is `laravel-rust-core-0.1.3/src/`. `ev/` is `laravel-rust-events-0.1.3/src/`. `sqlx/` is `sqlx-mysql-0.9.1/src/`. `php/` is `vendor/laravel/framework/src/Illuminate/Database/Eloquent/` of the checkout. In table cells `\|` stands for `|`. In code cells `{ .. }` and `(..)` elide fields or arguments. Never copy them: a literal bare `..` compiles in `create!`, skips the compile-time check for required columns (`mm/write.rs:308` to 330), and fails at run time. The only literal bare `..` in this appendix is the one that `first_or_create` and `update_or_create` need (section 6).

## 1. What the app uses (measured in `app/`, `database/`, `tests/`)

| PHP idiom | Count | Evidence or note |
|---|---|---|
| Model classes | 67, plus 2 traits in `app/Models/Concerns` | Keys: integer 39, `HasUuids` 16, string 9, composite or none 3 |
| `belongsTo`, `hasMany`, `hasOne`, `belongsToMany` | 74, 33, 2, 2 | `app/Models/Promise.php:118` to `185`. Morph and through relations: 0 |
| Casts `array`, `integer`, `boolean`, `datetime`, `float`, `date:Y-m-d`, `date`, `AsJsonMap`, `hashed` | 45, 40, 37, 25, 19, 14, 6, 2, 1 | 15 of the 19 `float` casts sit on DECIMAL columns. `json`, `collection`, `decimal`, enum, `encrypted`: 0 |
| Local scopes | 27 | 21 only add `where`. 6 order, select or branch (`scopeOrdered` 4) |
| `SoftDeletes` | 3 models: `User`, `Promise`, `GovApp` | 54 query starts rely on the scope. `withTrashed` 24, `restore` 6, `onlyTrashed` 3, `forceDelete` 1 |
| `saving` hooks | 10 models through `FoldsSearchColumns`, 5 `booted()` | `app/Models/Concerns/FoldsSearchColumns.php:21`, `app/Models/Route.php:36` |
| Observers, `::saved` and `::deleted` closures | 9 classes, 5 models | `app/Providers/AppServiceProvider.php:80` to `98` |
| `->update(`, `->delete(`, `::create(`, `->save()`, `updateOrCreate`, `firstOrCreate` | 121, 102, 68, 65, 39, 10 | 137 writes pass an inline array, 51 pass a variable |
| `::query()`, `::where(`, `->fresh()`, `findOrFail`, `::find(`, `whereKey` | 167, 143, 91, 55, 38, 38 | `app/Services/Polls/PollDirectory.php:137` |
| `with`, `whereHas`, `withCount`, `relationLoaded`, `loadMissing`, `load`, `loadCount` | 83, 30, 20, 13, 12, 6, 6 | 35 lines load a relation with a column list: `with('user:id,name')` |
| `->get([..])`, `->select(`, `->first([..])` (column subsets) | 60, 33, 10 | `app/Services/GovApps/GovAppService.php:113` |
| `getOriginal`, `increment` and `decrement`, `touch`, `wasRecentlyCreated`, `isDirty`, `firstOrNew`, model `upsert` | 21, 8, 7, 5, 4, 2, 1 | `app/Observers/IndexNow/PlaceObserver.php:38` |
| `$hidden`, `$appends`, accessors, set mutator, `attributesToArray` | 4, 1, 3, 1, 1 models | `app/Models/GuessWhoCharacter.php:30`, `app/Models/RouteDraft.php:61` |
| Factories, seeders | 13 and 18 files (plus 2 PHP data arrays: `migrations.md` D3). In tests: `::factory()` 1488, `->create([..])` 841, `count` 52, `sequence` 3 | `has`, `for`, `recycle`, `make`: 0. Seeders: `updateOrCreate` 32 |
| Route model binding, `$with`, `$touches`, `getRouteKeyName`, `$connection`, `$visible`, global scopes, `replicate`, `Model::search()` | 0 | Do not port what the app does not use |

## 2. What Laravel Rust 0.1.3 lacks for this app

| Need | Framework | Source |
|---|---|---|
| Composite key, no key | NO EQUIVALENT: "a model needs a key". One key field for each model | mm/model.rs:1481 to 1496 |
| Timestamps on or off, `$fillable`, `$guarded` | No option. A field named `created_at` or `updated_at` is managed. Every column is settable | mm/model.rs:1561 to 1570 |
| Soft deletes | NO EQUIVALENT. Only the schema column helper exists. Hand-written, section 7 | docs/schema.md#column-types |
| `$appends`, accessors in JSON, `toArray` overrides, cast classes | NO EQUIVALENT. `#[serde(serialize_with = "..")]` on a column, or a response struct | docs/models.md#serializing-models |
| Eloquent JSON for dates and for `float` over DECIMAL | NO EQUIVALENT. Section 3 helpers | `jiff-1.0.3/src/timestamp.rs:2653`, core/numeric.rs:146 to 150 |
| Order in a relation definition, aliased aggregates (`withCount(['routes as routeCount'])`) | NO EQUIVALENT. Relations take `filter` only. Keys are always `<field>_count`, `<field>_exists` | mm/relation.rs:134 to 148, db/model/loaded.rs:247 to 268 |
| Lazy loading | NO EQUIVALENT by design. Reading an unloaded relation panics, and a panic answers 500 | docs/model-relationships.md#reading-loaded-relationships, docs/errors.md#panics |
| Column subset on a model query (`get(['id'])`, `with('user:id,name')`) | NO EQUIVALENT. A model query selects `table.*` | db/model/query.rs:506 to 515 |
| `saving`, `saved`, `restored`, observer classes, dirty tracking outside a write | Hooks `creating`, `updating`, `deleting`. Events `Created`, `Updated`, `Deleted`. `Changes` exists only in the hook and the event | db/model/lifecycle.rs:59 to 95, 168 to 398 |
| Factory `configure()`, `make()`, seeder console output, spatial column as a field | NO EQUIVALENT. Sections 9 and 4 | mm/factory.rs:42 to 111, dm/seeder.rs:47 to 52, sqlx/types/bytes.rs:17 to 31 |

## 3. Naming contract (hand-written, same names everywhere)

| Item | Rule |
|---|---|
| Key of a `HasUuids` model (M1) | `pub id: String`, `#[model(hooks)]`, and `eloquent::uuid_key(draft, Self::id);` in the `creating` hook. No call site sets `id`, as in PHP. Only `row!` for `Model::insert` sets it: no hook runs there |
| `scopeActive($q)` | `pub fn scope_active() -> Condition`. A scope that orders, selects, or returns the query unchanged in a branch: `pub fn scope_ordered(query: Builder<Self>) -> Builder<Self>`. The `scope_` prefix stays, so the name never meets a column constant (`CompassPersona::enabled`) |
| Relation `coSpeakerRows()` | Field and method `co_speaker_rows` |
| Relation with `orderBy` in its PHP definition (15) | Also `pub fn <relation>_order(query: Builder<Related>) -> Builder<Related>` on the parent model, for example `Poll::groups_order` |
| Model method that reads a relation | Stays a plain `fn` and reads the field. Doc line: `/// Needs: candidate, official_entity.` |
| Soft deletes on `User`, `Promise`, `GovApp` (M3) | `not_trashed() -> Condition`, `trashed(&self) -> bool`, `async fn trash(&mut self)`, `async fn restore(&mut self)`. Section 7 |
| Join row of `route_stop` | `crate::models::route::RouteStop`, declared in `models/route.rs` |
| Eloquent helpers (M1, M2) | `crate::support::eloquent`, a new file `rust/src/support/eloquent.rs`: |

```rust
// `HasUuids`: sets a v7 UUID (`laravel::str::uuid7().to_string()`) when `draft.get(key)` is `None`.
pub fn uuid_key<M>(draft: &mut Draft<M>, key: Column<M, String>);
// The rest are `#[serde(serialize_with = "crate::support::eloquent::<name>")]` targets. `S: serde::Serializer`.
pub fn timestamp<S>(value: &Timestamp, serializer: S) -> Result<S::Ok, S::Error>; // "2026-11-10T09:00:00.000000Z"
pub fn timestamp_opt<S>(value: &Option<Timestamp>, serializer: S) -> Result<S::Ok, S::Error>; // the same, or null
pub fn date<S>(value: &Date, serializer: S) -> Result<S::Ok, S::Error>; // "2026-11-10T00:00:00.000000Z"
pub fn date_opt<S>(value: &Option<Date>, serializer: S) -> Result<S::Ok, S::Error>;
pub fn float<S>(value: &Decimal, serializer: S) -> Result<S::Ok, S::Error>; // a JSON number: 36 for 36.00, 12.5 for 12.50
pub fn float_opt<S>(value: &Option<Decimal>, serializer: S) -> Result<S::Ok, S::Error>;
```

The names follow `DECISIONS.md` (wire format: `eloquent::timestamp`, `eloquent::float`). The foundation unit writes this file. Model units only call it. Why the key hook: a `String` key is never generated (db/model/mod.rs:315), and PHP fills it at insert (php/Model.php:1582). The `creating` hook runs before the insert (db/model/create.rs:423), a `hooks` model has no compile-time check of required columns (mm/model.rs:361 to 366), and typed columns are `Copy` (db/model/column.rs:115). Why the JSON helpers: Eloquent prints each timestamp and each `datetime` or `date` cast with `Carbon::toJSON()`: six fraction digits and `Z` (php/Concerns/HasAttributes.php:329, 1649, `vendor/nesbot/carbon/src/Carbon/Traits/Converter.php:442`). `Timestamp` prints `2026-11-10T09:00:00Z` and `Decimal` prints a string. The docs allow serde attributes on columns (docs/models.md#serializing-models). UNVERIFIED by a test: no framework test puts `serialize_with` on a model column.

Bodies of the JSON helpers (UNVERIFIED by a compile): `timestamp` is `serializer.collect_str(&value.strftime("%Y-%m-%dT%H:%M:%S.%6fZ"))` (`jiff-1.0.3/src/timestamp.rs:2183`, `%6f` in `jiff-1.0.3/src/fmt/strtime/mod.rs:235`). `date` is `serializer.serialize_str(&format!("{value}T00:00:00.000000Z"))`. `float` takes `let f = value.to_f64().unwrap_or_default();` and calls `serializer.serialize_i64(f as i64)` when `f.fract() == 0.0 && f.abs() < 1e15`, else `serializer.serialize_f64(f)`: serde_json prints `36.0` for an f64, PHP prints `36` (`DECISIONS.md`, wire format). The `_opt` forms call these, or `serialize_none`. The model derives `Serialize` through `laravel::model::__serde`, which is `pub use serde` (db/model/mod.rs:104), so `S: serde::Serializer` is the same trait.

## 4. Declaring a model

Imports, take only the ones the file uses: `use laravel::db::{self, Builder, Condition}; use laravel::model::{BelongsTo, HasMany, HasOne, create, model, update}; use laravel::numeric::Decimal; use laravel::prelude::*; use laravel::time::{Timestamp, civil::Date};`. CI runs `cargo clippy --all-targets -- -D warnings` (`.github/workflows/rust.yml:96`), so an unused import fails the build.

| PHP | Rust | Source |
|---|---|---|
| `class Promise extends Model`, `protected $table` | `#[model(table = "promises")] pub struct Promise { .. }`. Always write `table`. The names are in section 12 | docs/models.md#table-and-column-names |
| Every `#[model(..)]` option | `table` and `hooks` (section 8), in any order. Not used here: `connection`, `route_key`, `morph`, `searchable` (M6). Field attributes: `#[key]`, `#[column("..")]`, `#[default]`. `$with` has no counterpart | mm/model.rs:12 to 24, 1007 to 1044 |
| A column | One `pub` field, in the table's column order: the `Schema::create` order, with each later `->after('x')` column in its place. Field order is JSON key order | docs/models.md#serializing-models |
| `->nullable()` | `Option<T>`. A NULL in a field that is not `Option` fails the whole query | db/db/neutral/row.rs:205 to 207 |
| `->default(..)`, `->useCurrent()` on a NOT NULL column | `#[default]` above the field. `create!` may then leave it out | docs/models.md#defining-fields |
| Column `type` (4 tables) | `pub r#type: String`. The column and the JSON key are `type`. The constant is `PromiseSource::r#type` | mm/model.rs:1034 (`unraw`). UNVERIFIED by a test: no framework test has a raw identifier field |
| A column that Rust never reads | May have no field: reads decode by field name. A field with no column fails every read | db/model/query.rs:506 to 515 |
| `Clone`, `Debug`, `Serialize` | Derived by `#[model]`. A second derive does not compile | mm/model.rs:1418 to 1440 |
| `$table->id()`, `foreignId` | `pub id: i64`, `i64` or `Option<i64>` | docs/models.md#primary-keys |
| `HasUuids`, `uuid('id')`, `foreignUuid` (16 models) | `String`, with the key hook of section 3 (M1). PHP makes a UUID v7 (php/Concerns/HasUuids.php:16) | db/model/mod.rs:315 to 319 |
| `$incrementing = false; $keyType = 'string'` (9) | `pub id: String`. The caller gives the id, as in PHP. `create!` without `id` does not compile, or fails before the insert on a `hooks` model | mm/model.rs:1057 to 1076 |
| `$table->timestamps()` | `pub created_at: Option<Timestamp>, pub updated_at: Option<Timestamp>`. Both columns are nullable. The framework sets them | db/db/schema/blueprint.rs:318 to 322 |
| `$timestamps = false` (5), `UPDATED_AT = null` (2) | The first: declare no timestamp field. The second: declare only `created_at` | mm/model.rs:1561 to 1570 |

Field type by migration column. The PHP cast only decides the last column of this table.

| Migration column | PHP cast | Rust field type | Direct JSON against PHP |
|---|---|---|---|
| `id`, `foreignId`, every integer kind, `year` | `integer` or none | `i64`. It decodes every MySQL width, signed or not (db/db/neutral/row.rs:348 to 384). verified.md 11.2 also ran `i32` on `integer`. Give an integer literal its type in `create!`, `update!` and a factory: `sort_order: 0_i64`, `fake.number(1..=20_i64)` (verified.md 11.3 writes `rating: 4_i16`) | same |
| `boolean` | `boolean` (all 37 are cast) | `bool` | same |
| `string`, `char`, `text`, `longText`, `enum` | none, `hashed` | `String`. Keep `enum` columns as strings: the app has no enum, `encrypted` or `collection` cast, so do not add `#[derive(Enum)]` or `Encrypted<T>` (docs/models.md#enum-columns). `password`: `#[serde(skip)] pub password: PasswordHash` (`auth.md`) | same |
| `json`, or `text` with an `array` cast | `array` | `serde_json::Value` or `Option<serde_json::Value>`. It decodes a JSON or a text column (db/db/neutral/row.rs:494, sqlx/types/json.rs:18 to 22). `db::Json<Vec<String>>` only when every stored row has that shape (`Json` in the prelude is the HTTP type). A `String` field fails on a MySQL JSON column (sqlx/types/str.rs:25 to 44) | same. PHP stores an empty array as `[]`, also for a map: keep `[]` |
| `json` | `AsJsonMap::class` (2) | `Option<serde_json::Value>` plus `serialize_with` that applies the port of `JsonMap::of` | by hand |
| `timestamp`, `dateTime`, `softDeletes` | `datetime`, or a framework timestamp | `Timestamp` | DIFFERS (verified.md 17). Add `eloquent::timestamp` or `timestamp_opt` |
| `date` | `date:Y-m-d` (14), or none (1) | `Date` | same: `2026-11-10` |
| `date` | `date` (6) | `Date` | DIFFERS. Add `eloquent::date` or `date_opt` |
| `decimal` | `float` (15) | `Decimal`. `f64` does not decode a MySQL DECIMAL (sqlx/types/float.rs:10 to 13). In code: `value.to_f64()` returns `Option<f64>`, `None` only on overflow (core/numeric.rs:234): write `.to_f64().unwrap_or_default()` | DIFFERS. Add `eloquent::float` or `float_opt` |
| `float` | `float` (4) | `f64` | same |
| `geometry` (4 columns) | none | No field. Raw SQL only (`queries.md`) | PHP never selects it |

| PHP | Rust | Source |
|---|---|---|
| `$m->getTable()`, `(new X)->getTable()` (18) | `<X as laravel::model::Model>::META.table`, a `&'static str`. `M::META.key` is the key column (db/model/mod.rs:155 to 168) |
| `$fillable` (66 models), `$guarded` (1) | No counterpart. `create!` and `update!` name each column. An array key that is not in `$fillable` is dropped by PHP without an error: do not set it | docs/models.md#fill-structs |
| `Model::create(['a' => 1, 'b' => $b])` | `create!(Model { a: 1, b }).await?` | docs/models.md#creating-models |
| `Model::create($attributes)`, `$m->update($changes)`, `$m->fill($x)->save()` | The array becomes a struct with `#[derive(Fill)] #[fills(Model)]` (`laravel::model::Fill`). A key the array may omit is `Sometimes<T>` (`laravel::validation::Sometimes`). Then `create!(Model { ..attributes })`, `update!(m { ..&changes })`. A field with no column gets `#[fill(skip)]`. Request input: `#[laravel::input(fills = Model)]`, see `validation.md` | mm/fill.rs:63 to 108, fwt/model_lifecycle.rs:47 to 80 |
| `$hidden` | `#[serde(skip)]` on the field | docs/models.md#serializing-models |
| `getThumbUrlAttribute()`, `$appends` | Method `thumb_url()`. The key is not in the model's JSON. Where PHP serializes the model, return a wrapper: `#[derive(Serialize)] struct XResource { #[serde(flatten)] x: X, thumb_url: String }`. The model's keys come first, then the wrapper's | verified.md 11.3 (`PostResource`), 16 |
| `Attribute::make(set: ..)` (`Candidate::xHandle`), `attributesToArray()` override (`RouteDraft`) | The mutator: `#[model(hooks)]`, normalize in `creating` and in `updating` (section 8). The override: `#[serde(serialize_with = "..")]` on `geojson`, with the function in the model file | |
| `$m->toArray()`, `response()->json($m)`, `toPayload()` style methods (14 in `app/Models`) | `serde_json::to_value(&m)?`, `Json(m)`. Keys: columns in field order, then loaded relations and their aggregates in field order. A payload method returns a `#[derive(Serialize)]` struct from the model file, fields in the PHP key order (`PORTING.md` rule 4) | docs/model-relationships.md#serializing-relationships |

## 5. Relationships

| PHP | Rust | Note |
|---|---|---|
| `belongsTo(User::class)` (74), `belongsTo(User::class, 'submitted_by')` | `#[belongs_to] pub user: BelongsTo<User>`, `#[belongs_to(foreign_key = "submitted_by")] pub submitter: BelongsTo<Option<User>>` | The default reads `user_id`. `foreign_key` names a field of this model. An `Option` key needs `BelongsTo<Option<User>>`, and the reverse: a mismatch does not compile (mm/relation.rs:1054 to 1067). Leave `owner_key` out |
| `hasMany(Candidate::class)` (33), `hasMany(GovtTenure::class, 'official_id')` | `#[has_many] pub candidates: HasMany<Candidate>`, `#[has_many(foreign_key = "official_id")] pub tenures: HasMany<GovtTenure>` | Default key: `<parent in snake case>_id`, `candidate_group_id` for `CandidateGroup` (mm/relation.rs:822 to 825). `foreign_key` names a field of the related model |
| `hasOne(RouteGeometry::class)` (2) | `#[has_one] pub geometry: HasOne<Option<RouteGeometry>>` | Use `Option` unless a row always exists |
| `->where('status', 'current')` in the definition | `filter = GovtTenure::status.eq("current")` in the attribute | docs/model-relationships.md#filtered-relationships |
| `->orderBy(..)` in the definition | NO EQUIVALENT. Write `<relation>_order` (section 3). Apply it at every load and every query | mm/relation.rs:134 to 148 |
| `hasOne(..)->where(..)->latest('published_at')` (`Promise::restatedBy`) | `#[has_one(foreign_key = "restates_promise_id", latest_of_many = Promise::published_at, filter = Promise::review_status.eq("published") & Promise::not_trashed())] pub restated_by: HasOne<Option<Promise>>` | A row with NULL `published_at` is never picked (docs/model-relationships.md#has-one-of-many) |
| `belongsToMany(Stop::class, 'route_stop')->withPivot('order')->orderBy('pivot_order')` (2) | `#[join_row(table = "route_stop")] pub struct RouteStop { pub order: i64 }` and `#[belongs_to_many] pub stops: BelongsToMany<Stop, RouteStop>` | Join keys default to `route_id`, `stop_id` (mm/relation.rs:879). Ordered read: `route.stops().query().order_by(RouteStop::order).get().await?`. PHP writes `route_stop` with `DB::table`: `queries.md` |
| Relation to `User`, `Promise` or `GovApp`. `morphTo`, `morphMany`, `hasManyThrough` | The first: section 7. The others: 0 uses, and `HasApiTokens::tokens()` is in `auth.md` | docs/model-relationships.md#polymorphic-relationships |

| PHP | Rust | Source |
|---|---|---|
| `$post->user`, `$post->comments` after `with(..)` | `post.user` derefs to `User`. `BelongsTo<Option<User>>` derefs to `Option<User>`: `post.user.as_ref()`. `&post.comments` is `&[Comment]` | docs/model-relationships.md#reading-loaded-relationships |
| `$post->comments()->where(..)->get()`, `$post->user()->first()` | `post.comments().filter(..).get().await?`, `post.user().first().await?`. The method returns `Builder<Related>` | #querying-related-models |
| `->with('user')`, `->with(['a', 'b'])` | `.with(Post::user)`, `.with((Post::a, Post::b))`. A tuple holds 8 at most. Chain `.with` for more | db/model/relation.rs:446 to 449 |
| `->with('tenures.institution')`, `->with(['updates' => fn ($q) => $q->where(..)->orderBy(..)])` | `.with(GovtOfficial::tenures.with(GovtTenure::institution))`, `.with(Promise::updates.query(\|q\| q.filter(..).order_by(..)))` | #nested-eager-loading, #constraining-eager-loads |
| `->with('groups')` on an ordered relation | `.with(Poll::groups.query(Poll::groups_order))`. Query: `poll.groups().scope(Poll::groups_order)` | db/db/builder.rs:703 |
| `->with('user:id,name')` | `.with(M::user)` loads the whole row. Write `PERF(port)`. If the result is serialized: gotcha 2 | |
| `$m->load('a')`, `$m->loadMissing('a', 'b')`, `$m->relationLoaded('a')` | `m.load(M::a).await?`, `m.load_missing((M::a, M::b)).await?`, `m.a.is_loaded()`. `m` is `mut`. The loads work on a `Vec<M>` too | #loading-into-models-you-already-have |
| `->withCount('promises')`, `$m->promises_count`, `$m->loadCount('promises')` | `.with_count(M::promises)`, `m.promises.count()` (`u64`), `m.load_count(M::promises).await?`. JSON key `promises_count`. With a closure: `.with_count(M::promises.query(\|q\| q.filter(..)))` | #counting-related-rows |
| `->withCount(['routes as routeCount' => ..])`, `->withExists(['saves as saved_by_me' => ..])` (4) | NO EQUIVALENT for the alias. Count the same way, read `.count()` or `.exists()`, and write the alias key in a response struct | |
| `array_key_exists('promises_count', $m->getAttributes())` then `loadCount` (`PromisePresenter::adminSpeaker`), `$model->getRelation($name)?->{$attr}` with a dynamic name (`TransitPresenter::loaded`) | No test for "was this counted", and no relation by string name. First: `m.load_count(M::promises).await?` always, `PERF(port)`. Second: `m.<rel>.try_loaded().map(\|x\| x.attr.clone())` per call site, or `TODO(port)` when the name is a variable | docs/model-relationships.md#reading-loaded-relationships |
| `->whereHas('route', fn ($r) => $r->whereIn('city_id', $ids))` (30), `->has('x')`, `->whereDoesntHave('x', fn ..)` | `.has_where(TransitRouteLog::route, Route::city_id.is_in(ids))`, `.has(M::x)`, `.doesnt_have_where(M::x, condition)` (db/model/relation.rs:827 to 879). Inside `orWhere` or a scope: `M::x.exists()` and `M::x.exists_where(condition)` are `Condition` values (db/model/relation.rs:162, 175). `->where(a)->orWhereHas('x', fn)` (10): `.filter(a \| M::x.exists_where(condition))`. `whereDoesntHave` (1, `database/seeders/PhonebookSeeder.php:128`): `.doesnt_have_where(PhonebookCategory::entries, PhonebookEntry::is_active.eq(true))` | #filtering-by-related-rows, docs/model-relationships.md (`exists_where`) |

The no-lazy-loading rule:

1. Port each PHP `with`, `load`, `loadMissing` and `withCount` at the same place.
2. A PHP read `$m->rel` that no visible code loaded is a lazy load. Load at that line with `m.load_missing(M::rel).await?`, or query: `m.rel().first().await?`, `m.rel().get().await?`.
3. Before a call to a model method with a `/// Needs:` line, the caller loads those relations. `try_loaded()` may choose between the loaded rows and a query, as `relationLoaded` does in PHP. Do not use it to skip data: that turns a 500 into wrong output.
4. `.load`, `.keys()`, and `M::rel.with`, `.query`, `.exists` are trait methods. The file needs `use laravel::prelude::*;` (fw/prelude.rs:38).

## 6. Reads, writes and scopes

| PHP | Rust | Source |
|---|---|---|
| `Model::query()`, `Model::where('a', $b)`, `Model::all()`, `Model::count()` | `Model::query()`, `Model::query().filter(Model::a.eq(b))`, `Model::all().await?`, `Model::query().count().await?` (`u64`). Conditions and ordering: `queries.md` | docs/models.md#retrieving-models |
| `->pluck('id')`, `->value('c')` on a model query or a relation (`$poll->groups()->pluck('id')`) | `.pluck(Model::id).await?` gives `Vec<T>` typed by the column, `.value(Model::c).await?` gives `Option<T>`: on an `Option` column that is `Option<Option<U>>` (db/model/query.rs:437 to 455). The keyed form `pluck('v', 'k')`: `queries.md` | db/model/query.rs:423, docs/models.md#retrieving-models |
| `Model::find($id)`, `Model::where(..)->first()`, `->whereKey($id)` | `Model::find(id).await?`, `Model::first_where(condition).await?` (both give `Option<Model>`), `.filter(Model::id.eq(id))` | mm/model.rs:663 to 695 |
| `findOrFail($id)`, `->firstOrFail()` | `Model::find_or_fail(id).await?`, `.first_or_fail().await?`. `ModelNotFound` answers 404. Its message differs from PHP (verified.md 11.5, 17): `core.md` owns the body | db/model/mod.rs:321 to 362 |
| `->sole()` (31, all in `tests/`) | `.sole().await?` on a model query: 404 for no row, 500 (`MultipleRecordsFound`) for several | db/model/query.rs:456 to 466 |
| `->get(['id', 'name'])`, `->first([..])`, `->select(..)` on a model | The code then uses model methods, relations or writes: `.get()`, `.first()` load whole rows, write `PERF(port)`. The rows are only read or serialized: `db::table` with a row struct of exactly those columns (`queries.md` section 3), and on a soft-delete model its filter by hand | docs/models.md#retrieving-models |
| `Model::create([..])`, then often `->fresh()` | `create!(Model { a, b: 1 }).await?`. It returns the stored row with the database defaults, so drop the `fresh()`. A relation given as a model (`poll: &poll`) or a factory stays loaded and prints in the JSON: pass the key (`poll_id: poll.id.clone()`) or call `.without_relations()` before serializing (verified.md 0 trap 11, 11.3) | db/model/create.rs:811 to 816 |
| `->lockForUpdate()` | `queries.md` (`.lock_for_update()`) | |
| `$parent->children()->create([..])` (17) | `create!(parent.children() { a }).await?` | docs/model-relationships.md#creating-related-models |
| `$m->update(['a' => 1])`, `$m->a = 1; $m->save();`, `forceFill([..])->save()`, `Model::where(..)->update([..])` | `update!(m { a: 1 }).await?`. Assignments in branches before one `save()`: `let mut update = m.update().a(1); if c { update = update.b(2); } update.await?;` A query: `update!(Model::query().filter(..) { a: 1 }).await?` gives the row count | docs/models.md#updating-models, #building-an-update-in-steps, #updating-many-rows |
| `$m->x = $v` or `$m->setAttribute('x', $v)` with no write after it, `syncOriginalAttribute('x')` (`TransitAdminService.php:106`, `PlaceImageService.php:97`) | `m.x = v;` in memory. Nothing to sync. Never assign a field and then call `update!` or `.update()` for that column: the update diffs against a clone taken when it is awaited, so the assigned value is never written. Put the value in the `update!` | db/model/update.rs:235, 465 |
| `firstOrNew([..])`, change, `save()` (2) | `match Model::first_where(cond).await? { Some(mut m) => update!(m { .. }).await?, None => { create!(Model { .. }).await?; } }`. A model value cannot be built by hand: `#[model]` adds a hidden field | mm/model.rs:190 to 194 |
| `firstOrCreate($attrs, $values)` (10), `updateOrCreate` (39) | `Model::first_or_create(Model::a.eq(a) & Model::b.eq(b), create!(Model { c, .. })).await?`, `Model::update_or_create(..)` with the same arguments. The `eq` values go into the insert. No other values: `create!(Model { .. })`. Never repeat the key or a lookup column in the `create!` of `update_or_create`: it writes every one of those values to a found row (db/model/create.rs:342). `->wasRecentlyCreated` (5): `.found_or_created().await?` in place of `.await?`, then `row.was_created()` and `row.into_model()` (db/model/write.rs:668 to 684) | docs/models.md#finding-or-creating-models, db/model/write.rs:637 to 684 |
| `Model::upsert($rows, ['a', 'b'], ['c', 'd'])` | `Model::upsert(rows.iter().map(\|r\| row!(Model { .. })), (Model::a, Model::b), (Model::c, Model::d)).await?`. An array (`[Model::a]`) takes columns of one type only, so use it for one column and a tuple for mixed types (docs/models.md#upserts). Leave `updated_at` out of the last list: the framework sets it | docs/models.md#upserts |
| `Model::insert($rows)` (3), `insertOrIgnore`, `DB::table(..)->upsert` | `Model::insert(rows.iter().map(\|r\| row!(Model { .. }))).await?`. The other two: `db::table`, see `queries.md` | docs/models.md#inserting-many-rows |
| `$m->increment('version')`, `decrement` (8), `Model::query()->increment('position')` | `update!(m { version += 1 }).await?`, `Model::query().increment(Model::position, 1).await?` | docs/models.md#incrementing-a-column, db/model/update.rs:624 |
| `$m->touch()` (7) | `update!(m { updated_at: laravel::now() }).await?` | docs/models.md#timestamps |
| `$m->fresh()` (91), `$m->refresh()` (1) | `m.fresh().await?` gives `Option<Model>` with no relations. PHP uses the result as non-null: add `.or_abort(500)?`. `$m->fresh() ?? $m`: `.unwrap_or(m)`. `fresh(['a'])`: then `.load(Model::a)`. `m.refresh().await?` reloads the loaded relations too, so the JSON of the two differs | docs/models.md#reloading-from-the-database, core/error.rs:875 |
| `$m->delete()`, `Model::where(..)->delete()` | `m.delete().await?` consumes `m`: clone what you still need. `Model::query().filter(..).delete().await?` gives the row count. Soft-delete models: section 7 | docs/models.md#deleting-models |
| `->saveQuietly()`, `$m->getKey()`, `$a->is($b)`, `$a->isNot($b)` (13 `is` calls, most on requests), `replicate()` (0 uses) | `.quietly()` before `.await`, `m.id`, `a.is(&b)`, `a.is_not(&b)`, `create!(Model { ..m.replicate() })` | docs/models.md#muting-events, #replicating-models |
| `->chunkById(500, fn)`, `->lazyById(200)`, `->cursor()` | `.chunk_by_id(500)`, `.lazy_by_id(200)`, `.cursor()`, with `use laravel::stream::TryStreamExt;` and `while let Some(x) = stream.try_next().await? { .. }`. `chunk_by_id` and `lazy_by_id` fail at run time on a `String` key: on those models use `.order_by(M::id).cursor()`. The PHP `lazyById` here walks `PlacePhoto` (`i64`), so it is safe | docs/models.md#chunking-and-streaming, db/model/query.rs:566 |
| `scopeForModule($q, string $module)`: `$q->where('module', $module)`. `scopeOrdered($q)`: `$q->orderBy('sort_order')->orderBy('id')` | `pub fn scope_for_module(module: &str) -> Condition { Self::module.eq(module) }`. `pub fn scope_ordered(query: Builder<Self>) -> Builder<Self> { query.order_by(Self::sort_order).order_by(Self::id) }` | docs/models.md#scopes, fwt/model_lifecycle.rs:37 |
| `Model::active()->ordered()->get()` | `Model::query().filter(Model::scope_active()).scope(Model::scope_ordered).get().await?` | db/db/builder.rs:703 |
| A scope with `whereHas` (`PromiseReport::scopeInReviewQueue`) | `Self::status.eq("pending") & Self::promise.exists_where(Promise::not_trashed())` | |
| A scope with a nested `where(fn)` and `orWhere` (`Poll::scopeIdOrSlug`) | A `Condition` with `&`, `\|` and explicit parentheses: `pub fn scope_id_or_slug(value: &str) -> Condition { Self::id.eq(value) \| Self::slug.eq(value) }`. `whereNull('x')->orWhereNotIn('x', $ids)` is `Self::x.is_null() \| Self::x.is_not_in(ids)`. A `Vec<String>` is a valid list for an `Option<String>` column | docs/models.md#scopes, db/model/column.rs:638, 672 to 677 |
| A scope with an argument and a branch (`Candidate::scopeOutsideDisabledGroups($q, $ids)` returns `$q` when `$ids` is empty) | `pub fn scope_outside_disabled_groups(query: Builder<Self>, ids: &[String]) -> Builder<Self>`. Call it through a closure: `.scope(\|query\| Candidate::scope_outside_disabled_groups(query, &ids))` | db/db/builder.rs:703 |

## 7. Soft deletes (hand-written in `models/user.rs`, `models/promise.rs`, `models/gov_app.rs`)

```rust
impl GovApp {
  /// The SoftDeletes scope. PHP adds it to every query that has no `withTrashed()`.
  pub fn not_trashed() -> Condition {
    Self::deleted_at.is_null()
  }

  pub fn trashed(&self) -> bool {
    self.deleted_at.is_some()
  }

  /// `$app->delete()`. PHP writes `deleted_at` and `updated_at` with no `updating` or `updated`, then fires `deleted`.
  pub async fn trash(&mut self) -> laravel::Result<()> {
    self.update().deleted_at(laravel::now()).quietly().await?;
    laravel::event::dispatch(Deleted { model: self.clone() }).await
  }

  /// `$app->restore()`. `Updated` fires, as PHP fires `updated` and `saved`.
  pub async fn restore(&mut self) -> laravel::Result<()> {
    self.update().deleted_at(None::<Timestamp>).await
  }
}
```

`SoftDeletes` is the only global scope in the app. Sources: php/SoftDeletes.php:137 to 187, `quietly` (mm/model.rs:1274), `laravel::event::dispatch` (ev/event/mod.rs:446), `Deleted` has one public field (db/model/lifecycle.rs:394). `quietly()` mutes `Updated`. The `updating` hook still runs: on `GovApp` it writes the same fold values again. `trash()` dispatches `Deleted` by hand, so it also fires inside `model::without_events` (the mute flag is private, db/model/lifecycle.rs:401). Imports for this block: `use laravel::db::Condition; use laravel::model::Deleted; use laravel::time::Timestamp;`.

| PHP | Rust |
|---|---|
| `GovApp::query()`, `::where`, `::with`, `::find`, `::all`, `::count`, a scope call: every start with no `withTrashed()` | `GovApp::query().filter(GovApp::not_trashed())`, then the rest. `find($id)`: `.find(id)` on that query. In `first_or_create` and `update_or_create`, add `& GovApp::not_trashed()` to the condition |
| `GovApp::withTrashed()->..`, `User::onlyTrashed()` | `GovApp::query()..`, `User::query().filter(User::deleted_at.is_not_null())` |
| `$m->delete()`, `$m->restore()`, `$m->trashed()`, `$m->forceDelete()` (1) | `m.trash().await?`, `m.restore().await?`, `m.trashed()`, `m.delete().await?` |
| Relation to one of the three with `->withTrashed()` (`Place::user`, `PlaceReport::user`) | Plain `#[belongs_to]` |
| Relation to one of the three, no `withTrashed()`, foreign key field is `Option` | `#[belongs_to(filter = User::not_trashed())] pub user: BelongsTo<Option<User>>`. A trashed parent reads as `None`, as in PHP |
| The same, foreign key field is not `Option` (`promise_sources.promise_id`, `boards.user_id`) | No filter: with a filter `.with(..)` fails on a trashed parent (db/model/relation.rs:943 to 949). Write `// PORT NOTE: PHP hides a trashed parent here.` At the uses: `whereHas('promise')` becomes `.has_where(M::promise, Promise::not_trashed())`, and a PHP null check on the relation becomes `m.promise.trashed()` |
| `hasMany` or `hasOne` to one of the three (`PromiseSpeaker::promises`, `PromiseSector::promises`) | Add `filter = Promise::not_trashed()` |

## 8. Hooks, events, observers

| PHP | Rust | Source |
|---|---|---|
| `static::saving(fn)` in `booted()` (5), `FoldsSearchColumns` (10 models), `HasUuids` (16) | `#[model(hooks)]` and one `impl Hooks for M` for all of them: `saving` code goes into both `creating` and `updating`, the key hook into `creating`. `create!` then checks the required columns at run time, not at compile time | docs/models.md#hooks, mm/model.rs:361 to 366 |
| `$m->getAttribute('x')` in `saving`, on a create | `draft.get(M::x)` gives `Option<&T>`, `None` when the create does not set the column. On a nullable column `T` is `Option<String>`: `draft.get(Place::description).and_then(Option::as_deref)` gives `Option<&str>`. Write with `draft.set(M::x_fold, value)`, where `value` has the column's exact type (`Option<String>` for a fold) | db/model/lifecycle.rs:112 to 122 |
| `$m->isDirty('status')` in `saving` | Create: `draft.get(M::status).is_some()`. Update: `changes.has(M::status)` | db/model/lifecycle.rs:245 |
| `$m->x = ..` in `saving`, on an update | `self.x = ..;` The update writes it | db/model/lifecycle.rs:74 to 82 |
| `Model::observe(XObserver::class)` (9) | `services.md` section 6 owns the file shape: `rust/src/observers/index_now/x_observer.rs` with three functions `created`, `updated`, `deleted`. Each is `#[listener(at_dispatch)]` (`DECISIONS.md`: all nine), such as `#[listener(at_dispatch)] pub async fn updated(event: Event<Updated<Promise>>, index_now: Inject<IndexNow>) -> laravel::Result<()>` | ev/event/mod.rs:24 to 45, verified.md 11.13 (plain `#[listener]`) |
| `$model`, `$model->getOriginal('slug')` (21) in an observer | `&event.model`, `event.changes.old(M::slug)`. `old` reads any column, changed or not. `event.changes.has(M::slug)` | db/model/lifecycle.rs:270, 374 to 398 |
| `Model::saved(fn)` (5 models) | Two listeners: `Event<Created<M>>` and `Event<Updated<M>>`, as `events.listen` closures in `rust/src/app.rs` (`services.md` section 6) | |
| `Model::deleted(fn)`, observer `deleted` | `Event<Deleted<M>>`. On `Promise` and `GovApp` it runs on a soft delete too: `trash()` dispatches it | section 7 |

`at_dispatch` (M5): PHP runs an observer inside the write. A plain `#[listener]` waits for the commit of an open transaction and is dropped on rollback (ev/event/mod.rs:480 to 517). So all nine observers are `#[listener(at_dispatch)]`: `CityObserver`, `GovAppObserver`, `GovtOfficialObserver`, `GovtTenureObserver`, `PlaceObserver`, `PlacePhotoObserver`, `PollObserver`, `PromiseObserver`, `TransitRouteObserver` (`Route`). The `saved` and `deleted` closures (`Promise`, `PromiseUpdate`, `PromiseSpeaker`, `PromiseSector`, `HouseMember2026`) stay `events.listen` closures as `services.md` section 6 says: they flush a cache, so after the commit is fine. Imports: `use laravel::event::{Event, listener}; use laravel::model::{Changes, Created, Deleted, Draft, Hooks, Updated};`. `Changes::old` panics in a queued listener only (db/model/lifecycle.rs:262 to 272).

```rust
use crate::support::{arabic_search, eloquent}; // `arabic_search` is the port of `App\Support\ArabicSearch`

#[model(hooks, table = "govt_tenures")]
pub struct GovtTenure {/* .. */}

impl Hooks for GovtTenure {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    eloquent::uuid_key(draft, Self::id);
    let fold = draft.get(GovtTenure::role_title_ar).map(|value| arabic_search::fold(value));
    draft.set(GovtTenure::role_title_ar_fold, fold);
    Ok(())
  }

  async fn updating(&mut self, _changes: &Changes<Self>) -> laravel::Result<()> {
    self.role_title_ar_fold = Some(arabic_search::fold(&self.role_title_ar));
    Ok(())
  }
}
```

A nullable source column (`Option<String>`): `draft.get(M::x).and_then(Option::as_deref).map(arabic_search::fold)` in `creating`, and `self.x_fold = self.x.as_deref().map(arabic_search::fold);` in `updating`. PHP writes `null` for a null source.

## 9. Factories and seeders

| PHP | Rust | Source |
|---|---|---|
| `class PlaceFactory extends Factory` | In the model file, below the model: `#[factory(Place)] pub struct PlaceFactory;` It adds `Place::factory()` | docs/factories.md#where-factories-live |
| `definition(): array` | `fn definition(fake: &mut Faker) -> impl IntoCreate<Place> { create!(Place { .. }) }`. It sets every required column | docs/factories.md#defining-factories |
| `'user_id' => User::factory()` | `user: User::factory()` (the relation field) | docs/factories.md#parents-in-a-definition |
| `'user_id' => User::factory()->create(['role' => 'user'])->id` (`BoardFactory`) | `user: create!(User::factory() { role: "user" })` | mm/model.rs:1226 to 1230 |
| `fn approved() { return $this->state(fn () => [..]); }` | `pub fn approved(self) -> Self { self.state(\|place, _\| place.status("approved").approved_at(laravel::now())) }`. With an argument, own the value and pass a reference: `let c = json!(capabilities); self.state(move \|user, _\| user.permissions(&c))` | docs/factories.md#factory-states |
| `configure()` with `afterCreating` (`PromiseFactory`) | NO EQUIVALENT for a default callback: `after_creating` is a method of a factory value (docs/factories.md#after-creating-callbacks). Put the child rows in the definition as a nested create: `sources: [PromiseSource { url, r#type: "news_article", is_primary: true }]`. The callback reads the key: make it in the definition (`let id = laravel::str::uuid7().to_string();`) and set `id` in the `create!`. The nested create leaves `sources` loaded on the returned model, so its JSON prints them: a test that serializes a factory promise calls `.without_relations()` | docs/models.md#creating-related-models-together. UNVERIFIED: no probe nests a `has_many` create in a factory |
| A state that runs a query (`PromiseFactory::published` calls `nextNumber`, 100 uses in tests, which read `->number` to build `/promises/{number}` URLs) | NO EQUIVALENT for the query: a state closure is a sync `Fn` (mm/factory.rs:46 to 54). `after_creating` is async but runs after the insert, and the caller gets the model as created (mm/factory.rs:89 to 97). M10 (section 13): a private `fn next_number() -> i64` in `models/promise.rs` over `static NEXT: AtomicI64`, with the `Facts` loop, and `self.state(\|promise, _\| promise.review_status("published").number(next_number()).published_at(laravel::now()))`. Write `// PORT NOTE: PHP also takes max(withTrashed number); the counter does not query.` | mm/factory.rs:46 to 54, `database/factories/PromiseFactory.php:49` to `70` |
| `Place::factory()->create()`, `->create(['a' => 1])`, `->approved()->count(3)->create()` | `Place::factory().create().await?`, `create!(Place::factory() { a: 1 }).await?`, and in the same order: custom states first, then `.count(3)`, `.create().await?`, which gives `Vec<Place>`. A custom state after `count` does not compile: `count` returns the generic `Many<Place>` | verified.md 0 trap 18, 11.9, mm/factory.rs:100 |
| `->count(10)->sequence(fn ($seq) => ['sort' => $seq->index])->create(['place_id' => $p->id])` | `.count(10).sequence(\|photo, _, index\| photo.sort(index as i64)).for_(PlacePhoto::place, &place).create().await?` | docs/factories.md#sequences |
| `name()`, `word()`, `words(2, true)`, `sentence(6)`, `paragraph()`, `slug(2)`, `company()`, `city()`, `url()`, `safeEmail()`, `numberBetween(1, 20)`, `randomElement([..])`, `randomFloat(7, $a, $b)` | `fake.name()`, `fake.word()`, `fake.words(2)`, `fake.sentence()`, `fake.paragraph()`, `fake.slug()`, `fake.company()`, `fake.city()`, `fake.url()`, `fake.email()`, `fake.number(1..=20_i64)`, `*fake.pick(&["a", "b"])` (`pick` returns `&T`, and a `&&str` fills no column, db/model/write.rs:154 to 170). With `null` in the list, on an `Option<String>` column: `*fake.pick(&[Some("a"), None])`. `randomFloat(7, $a, $b)` on a DECIMAL column: `fake.decimal(a..=b, 7)` takes only `i64` bounds (faker.rs:244), so with fractional bounds (`PlaceFactory`, the Syria box) write `format!("{:.7}", fake.float(a..=b)).parse::<Decimal>().expect("a formatted float parses")` (core/numeric.rs:268). `unique()` stays: `fake.unique().slug()`. `jobTitle()`, `imageUrl()`: NO EQUIVALENT, use `fake.sentence()`, `fake.url()` with a `PORT NOTE` | db/model/faker.rs:164 to 523 |
| `class XSeeder extends Seeder`, `run()`, `DatabaseSeeder` | `#[seeder] pub async fn x_seeder() -> laravel::Result<()>` in `rust/database/seeders/x_seeder.rs` (`use laravel::db::seeder;`). `database/seeders/Staging/XSeeder.php` goes to `rust/database/seeders/staging/x_seeder.rs`. `Staging/StagingSeed.php` is a helper, not a seeder: a plain module with no `#[seeder]`. Each seeder file needs a `mod` line and a `pub use` of its function (docs/seeding.md#where-seeders-live): record them for the coordinator. No parameters. The function name is the CLI name: `db:seed x_seeder`. `DatabaseSeeder` is `#[seeder(default)] pub async fn database_seeder()` (`DECISIONS.md`), and the skeleton's `#[seeder(default, without_events)] database()` in `rust/database/seeders/mod.rs` goes: record it for the coordinator. No `without_events`: the PHP seeders do not mute model events | docs/seeding.md#writing-seeders, dm/seeder.rs:17 to 52 |
| `$this->command->warn(..)`, `Model::unguard()`, `Route::withoutSyncingToSearch(fn)` | NO EQUIVALENT for console output: `tracing::warn!(..)`. Nothing for `unguard`. Run the body of the closure | section 10 |
| `$this->call([A::class, B::class])`, `try { $this->call($m) } catch` (`StagingSeeder`) | `super::a_seeder().await?; super::b_seeder().await?;` A staging module from `StagingSeeder`: `super::staging::staging_users_seeder().await`. A seeder runs once in one `db:seed` run. `if let Err(error) = super::m().await { .. }`. NOTE: one `db:seed` run is one transaction, so the writes of a failed module stay in it | docs/seeding.md#calling-additional-seeders, #running-seeders |

## 10. Scout

`Route` and `Stop` use `Laravel\Scout\Searchable` with `toSearchableArray()`. The app never calls `search()` on a model (`app/Services/Transit/TransitNetwork.php:183` explains why), and `SCOUT_DRIVER` defaults to `collection`, which keeps no index. Decided (M6): drop the trait and `toSearchableArray()`. Write `// PORT NOTE: Scout dropped, nothing calls search().` on each struct. No `searchable` option, no `#[search]` field. `Route::withoutSyncingToSearch(fn)` runs the body of the closure.

## 11. Gotchas that break silently

1. No lazy loading. Reading an unloaded relation panics and the request answers 500 (db/model/loaded.rs:50, docs/errors.md#panics). Follow the rule in section 5.
2. A serialized model prints every column of itself and of each loaded relation. PHP `with('user:id,name')` and `get(['id', 'name'])` print only those keys. Where PHP serializes such a result (`Envelope::make($this->transit->drafts(..))`), return a `#[derive(Serialize)]` struct with exactly the PHP keys, in select-list order (for a plain `get([..])`, the `db::table` row struct of `queries.md`). Never serialize a loaded `User`: it prints `email`, `google_id` and `settings` (`auth.md`: only `AuthPayload` leaves the server).
3. Soft deletes do not exist. `GovApp::query()`, `find`, `all`, `count` and every relation see trashed rows, and `.delete()` removes the row for good. Section 7.
4. A NULL in a field that is not `Option` fails the whole query. Nullable in the migration means `Option` in the struct, and `timestamps()` columns are nullable.
5. `f64` on a DECIMAL column fails on MySQL and can pass on SQLite, so the suite can stay green. Use `Decimal`.
6. Without the section 3 helpers, every timestamp, every `date` cast and every DECIMAL float prints differently from PHP. The helpers are for serialized models only: a hand-built payload uses the format of its PHP call (`toIso8601String()`, `format(..)`: see `php-to-rust.md`). A model that derives `Deserialize` cannot read back a field printed by `eloquent::date` (`jiff-1.0.3/src/fmt/temporal/parser.rs:150`): cache plain structs.
7. PHP `Model::create([..])` returns only the attributes it set, in the order: set attributes, `updated_at`, `created_at`, `id`. `create!` returns the stored row. If PHP serializes that model with no `fresh()` or `refresh()`, shape the response by hand or write `TODO(port)`.
8. On MySQL `create!` reads the new row back by its key (db/model/create.rs:846 to 869). On a model whose `#[key]` is not unique (M4) it returns another row. SQLite uses RETURNING, so the tests pass. On those models use only reads, `insert`, `upsert` and query writes.
9. `#[model]` on `Promise` makes a builder type named `PromiseUpdate` in `models/promise.rs` (mm/model.rs:367 to 371). There, `use crate::models::promise_update::PromiseUpdate;` clashes with it. Write the full path in the field: `HasMany<crate::models::promise_update::PromiseUpdate>`. Elsewhere import the model as `crate::models::promise_update::PromiseUpdate`, never `crate::models::promise::*`. The same holds for every `<Model>Create`, `<Model>Row`, `<Model>Update` and `<Model>MassUpdate` name.
10. A function cannot share its name with a column constant of the same model. Scopes keep `scope_`. `CandidateGroup::isActive()` has no function: callers read the field. A field cannot have the name of a generated method (`query`, `find`, `create`, `update`, `delete`, `load`, `fill`, `fresh`, `is` and more: mm/model.rs:79 to 114). `PromiseSpeaker::ref()` is a keyword: `pub fn r#ref(&self)`.
11. A field named `created_at` or `updated_at` is set by the framework, whatever `$timestamps` says in PHP.
12. An `update!` that changes nothing runs no query, no hook and no event (db/model/update.rs:466 to 468). PHP still fires `saving` and `saved`, so a clean `save()` repairs a stale `*_fold` column and Rust does not. `update!(m { n += 1 })` fires `Updated`. PHP `increment` fires `updated` but not `saved` (php/Model.php:1129 to 1140). In this app both only add or drop a cache flush.
13. Keep the kind of each write. `update!(query)`, query `.delete()`, `insert`, `upsert` and `update_values` run no hook and no event, as in PHP (docs/models.md#which-writes-run-hooks-and-events). A model write that becomes a query write loses the fold columns and the IndexNow ping. `Model::insert` in Rust sets both timestamps. Eloquent `insert` does not: the 3 uses write tables with no timestamp columns.
14. `m.rel.count()` panics when the query neither counted nor loaded the relation (db/model/loaded.rs:97 to 107). PHP `$m->rel_count ?? 0` gave 0, and `isset($m->rel_count)` has no counterpart. Count in every query that feeds such a read. The PHP fallback chain "loaded, else counted, else query" (`PlaceIndexability::photoCount`) becomes `if place.photos.is_loaded() { place.photos.count() } else { place.photos().count().await? }` with `PERF(port)`: a counted relation that is not loaded runs the query (db/model/loaded.rs:646, 657). `places.saves_count` is a stored column next to the relation `Place::saves`: `with_count(Place::saves)` would print the key `saves_count` twice.
15. Loaded relations print after the columns, in field order. PHP prints them in `with()` order. A join row prints as `join` with only its declared columns. PHP prints `pivot` with both keys.
16. `delete` consumes the model. `update!`, `load` and `refresh` need a `mut` binding. `m.update().a(m.b.clone())` does not compile, because the builder holds `&mut m`: `update!` reads its values first (mm/write.rs:119). In `create!`, a struct literal or an array of struct literals as a value means "create a related model": put a plain value in parentheses. A bare `None` works in `create!` and `update!`, and a builder setter needs `None::<Timestamp>` (mm/write.rs:196, 374).
17. `update_or_create` writes every value of its `create!` to a found row, the key included (db/model/create.rs:342). Give the lookup columns only in the condition. `Model::insert` runs no hook: on a `HasUuids` model each `row!` sets `id`, as `BallotItem::insert` does in PHP.

## 12. The 69 files

Key: `i64` is `$table->id()`. `uuid` is a `String` key with the `HasUuids` hook of section 3. `String` is a string key that the caller gives. All have both timestamp fields unless the row says so.

| Model and table | Key | By hand, or not expressible |
|---|---|---|
| `AbroadCountry` `abroad_countries`, `AbroadResource` `abroad_resources` | i64 | `scope_ordered` takes a `Builder`. `AbroadResource::verified_at`: `date` cast, `eloquent::date_opt` |
| `AdminAuditEvent` `admin_audit_events`, `McpToolCall` `mcp_tool_calls` | i64 | Only `created_at`. `user_id` is nullable: filter rule of section 7 |
| `AnswerSocialPost` `answer_social_posts`, `Ballot` `ballots`, `GovtCvEntry` `govt_cv_entries`, `GovtEvidenceLink` `govt_evidence_links`, `TierlistSocialPost` `tierlist_social_posts`, `TierlistSocialState` `tierlist_social_states` | uuid | Nothing else |
| `BallotItem` `ballot_items` (uuid), `PromiseCoSpeaker` `promise_co_speakers` (i64) | | No timestamp fields. PHP writes `BallotItem` with `insert` and its own ids |
| `Board` `boards` | i64 | Factory creates its user |
| `Candidate` `candidates` | uuid | Set mutator on `x_handle`: hooks. `term_started_at`, `term_ended_at`: `date` cast. `scope_outside_disabled_groups(query, ids)` takes a `Builder`. Factory `jobTitle()` |
| `CandidateGroup` `candidate_groups` | uuid | `isActive()`: gotcha 10. Section 14 |
| `City` `cities` | String | `center`, `bounds` are spatial: no fields. Observer |
| `CompassFigure` `compass_figures`, `CompassPersona` `compass_personas` | i64 | Column `enabled` and `scopeEnabled`: `scope_enabled` |
| `CompassResult` `compass_results`, `PromiseVote` `promise_votes` | i64 | Hidden: `CompassResult::user_id`, `PromiseVote::voter_key` and `ip_hash`. `CompassResult::top_score`, `consistency` are DECIMAL |
| `Contribution` `contributions`, `Contributor` `contributors`, `PromiseSource` `promise_sources` | i64 | `r#type` on `Contribution` and `PromiseSource`. `Contribution::date` is a `Date` with no cast. `Contributor` has a factory |
| `Crossing` `crossings`, `SyrianSite` `syrian_sites` | i64 | Both: `HasUniqueSlug`, `scope_ordered` takes a `Builder`. `Crossing`: `r#type`, and `lat`, `lng` are DECIMAL |
| `DailyScore` `daily_scores` | none | Key is (`poll_id`, `candidate_id`, `day`). M4: `#[key]` on `candidate_id`. Only `updated_at`, with `#[default]`. Reads only: PHP writes with `DB::table` |
| `DirectorySuggestion` `directory_suggestions` | i64 | `user`, `reviewer`: nullable keys to `User`, with the filter |
| `GovApp` `gov_apps` | String | Soft deletes. Fold hook (`name_ar`, `description_ar`). `links`: `AsJsonMap`. `verified_at`: `date` cast. Observer. Factory |
| `GovtOfficeSlot` `govt_office_slots`, `GovtOfficialAlias` `govt_official_aliases`, `GovtTenure` `govt_tenures` | uuid | Fold hook (`title_ar`, `alias_ar`, `role_title_ar`). `booted()` and the trait write the same column: one hook. Ordered relations. `GovtTenure`: observer |
| `GovtOfficial` `govt_officials` | uuid | Fold hook (`full_name_ar`, `display_name_ar`, `bio_summary_ar`). 5 ordered relations, one by a raw `CASE` (`queries.md`). `resolvedPortrait()`, `resolvedSocials()` read 4 relations: `/// Needs:`. Observer |
| `GuessWhoCharacter` `guess_who_characters` | i64 | `$appends = ['image_url']`: method `image_url()`, and a response struct where PHP serializes the model |
| `Hotel` `hotels`, `PlaceEditSuggestion` `place_edit_suggestions` | i64 | DECIMAL: `Hotel` `lat`, `lng`, `rating`, `now_show_rate`, and `PlaceEditSuggestion` `lat`, `lng` (nullable). `Hotel`: accessor `thumb_url()` |
| `HouseMember2026` `house_members_2026` | i64 | `saved` and `deleted` closures |
| `OfficialCategory` `official_categories`, `PhonebookCategory` `phonebook_categories` | String | `OfficialCategory::entities` is ordered. `OfficialCategory` has a factory |
| `OfficialEntity` `official_entities`, `PhonebookEntry` `phonebook_entries` | String | Fold hook (`name_ar` and `description_ar`, `name_ar`). `OfficialEntity`: `socials` is `AsJsonMap`, and it has a factory |
| `Place` `places` | i64 | Fold hook (`name`, `description`). `lat`, `lng` are DECIMAL. `user` has `withTrashed`. `photos` is ordered. Stored `saves_count` (gotcha 14). Observer. Factory |
| `PlacePhoto` `place_photos` | i64 | Accessors `thumb_url()`, `display_url()`. Observer. Factory |
| `GuessWhoCategory` `guess_who_categories`, `GuessWhoGame` `guess_who_games`, `PlaceReport` `place_reports`, `PlaceSave` `place_saves`, `QuranBookmark` `quran_bookmarks`, `TransitRouteLog` `transit_route_logs` | i64 | Nothing else, but `PlaceReport::user` has `withTrashed` |
| `Poll` `polls` | uuid | `user_id` hidden. `groups` is ordered. Observer. Factory |
| `PopulationDemographic` `pop_demographics`, `PopulationEnvironmentalLog` `pop_environmental_log`, `PopulationRainfall` `pop_rainfall` | i64 | In `models/population/`. `date`: `date` cast. `year` is `i64`. `lat`, `lon`, `rainfall`, `rainfall_avg` are `f64` |
| `Promise` `promises` | uuid | Soft deletes. Gotcha 9. `target_value`, `baseline_value` are DECIMAL. `original_deadline_date`: `date` cast. 3 ordered relations and `restated_by`. Observer and closures. Factory: `configure()` (nested `sources` create) and `published()` (M10) |
| `PromiseGovernorate` `promise_governorate`, `PromiseTag` `promise_tags` | none | Keys are (`promise_id`, `governorate`) and (`promise_id`, `tag`). M4: `#[key]` on `governorate` and on `tag`. No timestamp fields. Gotcha 8 |
| `PromiseReport` `promise_reports` | i64 | `scope_in_review_queue` (section 6) |
| `PromiseSector` `promise_sectors` | String | `promises` with the filter. Closures |
| `PromiseSpeaker` `promise_speakers` | uuid | `r#ref`. `promises` with the filter. `resolvedImage()`, `resolvedXHandle()`, `toAdminPayload()` read relations and `promises_count`: `/// Needs:`. Closures. Factory |
| `PromiseUpdate` `promise_updates` | i64 | `r#type`. `value` is DECIMAL. Gotcha 9. Closures |
| `Question` `questions` | i64 | The table does not exist (M7) |
| `Route` `routes` | String | Hooks: fold `name_ar`, and the `withdrawn_for_draft_id` rule. `stops` with `RouteStop`. `scope_with_stops_count` becomes `with_count(Route::stops)`, `PERF(port)`. `stopPoints()` is raw SQL. Scout (M6). Observer |
| `RouteDraft` `route_drafts`, `RouteGeometry` `route_geometries` | i64 | `RouteDraft`: `attributesToArray` override, `serialize_with` on `geojson`. `RouteGeometry::geometry` is spatial: no field |
| `SiteSetting` `site_settings` | i64 | `key` and `value` are legal field names. `firstOrNew` (section 6) |
| `Stop` `stops` | String | Fold hook (`name_ar`). `geometry` is spatial: no field. `routes` with `RouteStop`. Scout (M6) |
| `User` `users` | i64 | Soft deletes. `password`, `remember_token` hidden. Methods and sign-in: `auth.md`. Factory |
| `WildlifeSpecies` `wildlife_species` | i64 | `$guarded`: nothing to port. `draft_author`, `publisher`: nullable keys to `User`, with the filter |
| `Concerns/FoldsSearchColumns.php` | | No Rust trait. Each of the 10 models writes its hook with its columns from `SearchFold::COLUMNS` (`app/Support/SearchFold.php:26`) |
| `Concerns/HasUniqueSlug.php` | | The two static functions, with `db::is_unique_violation(&error)` for the retry (docs/database.md#metadata-errors-and-escaping) |

## 13. Decisions

Settled by `DECISIONS.md` (database section) unless the row says otherwise. Each row is the code shape to write.

| Id | Decision | Consequence |
|---|---|---|
| M1 | `HasUuids` key (16 models) | `pub id: String`, `String` foreign keys, `#[model(hooks)]`, `eloquent::uuid_key(draft, Self::id)` in `creating`. A `whereUuid` route parameter is `Uuid`, the handler passes `id.to_string()`. Never `laravel::str::Uuid` as the key |
| M2 | JSON of dates and DECIMAL floats | `#[serde(serialize_with = "crate::support::eloquent::<helper>")]` on each such field (section 3). Never `Json(model)` for a model whose date fields lack the helper |
| M3 | Soft deletes | Section 7, hand-written on `User`, `Promise`, `GovApp`. Every read adds `not_trashed()` |
| M4 | `PromiseTag`, `PromiseGovernorate`, `DailyScore` | `#[model]` with `#[key]` on one column. Reads, `insert` and query writes only (gotcha 8) |
| M5 | Observer timing | All nine observers are `#[listener(at_dispatch)]` (section 8) |
| M6 | Scout on `Route`, `Stop` | Dropped, with a `PORT NOTE` (section 10) |
| M7 | `Question` | Ported as it is. Its table was dropped (`database/migrations/2025_12_17_183437_create_poll_tables.php:20`) and one command reads it behind a table check |
| M8 | Default seeder | `#[seeder(default)] pub async fn database_seeder()`. The skeleton's `database()` goes |
| M9 | MySQL session time zone | Out of this port (`DECISIONS.md`, "Not in this port"): the framework connects with `time_zone = '+00:00'` (sqlx/options/mod.rs:129), so production must run UTC at cutover |
| M10 | `PromiseFactory::nextNumber` | NOT in `DECISIONS.md`: this appendix's choice until the coordinator overrides it. `static NEXT: AtomicI64 = AtomicI64::new(1000);` and `fn next_number() -> i64 { loop { let n = NEXT.fetch_add(1, Ordering::Relaxed) + 1; if <facts port>::promise_search_override(n).is_none() { return n; } } }`. 1000 sits above every fixed number the tests write (`'number' =>` in `tests/`: 2 to 999) and above the one override (40, `resources/data/promises.json:179`). If the `Facts` port is async, drop the loop and write `TODO(port)`. No test asserts a factory number |

## 14. Worked example: `app/Models/CandidateGroup.php` and its factory to `rust/src/models/candidate_group.rs`

```rust
use laravel::db::Condition;
use laravel::model::{BelongsTo, Draft, Faker, HasMany, Hooks, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

use crate::models::candidate::Candidate;
use crate::models::poll::Poll;
use crate::support::eloquent;

#[model(hooks, table = "candidate_groups")]
pub struct CandidateGroup {
  pub id: String,
  pub poll_id: String,
  pub name: String,
  pub key: Option<String>,
  #[default]
  pub sort_order: i64,
  #[default]
  pub is_default: bool,
  #[default]
  pub is_active: bool,
  #[serde(serialize_with = "crate::support::eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "crate::support::eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[belongs_to]
  pub poll: BelongsTo<Poll>,
  #[has_many]
  pub candidates: HasMany<Candidate>,
}

// PORT NOTE: `use HasUuids`. The framework makes no `String` key, so this hook does (models.md, decision M1).
impl Hooks for CandidateGroup {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    eloquent::uuid_key(draft, Self::id);
    Ok(())
  }
}

impl CandidateGroup {
  /// Categories a guest may see and vote in. A disabled category keeps its
  /// row, its candidates and its scores; it just drops out of every public
  /// read (tierlist tabs, leaderboard rankings, X snapshots).
  pub fn scope_active() -> Condition {
    CandidateGroup::is_active.eq(true)
  }

  pub fn scope_disabled() -> Condition {
    CandidateGroup::is_active.eq(false)
  }

  // PORT NOTE: `isActive()` has no function. `CandidateGroup::is_active` is already the column constant, and a
  // function of the same name does not compile. The source returns `(bool) $this->is_active`, so a caller reads
  // the field `group.is_active`.
}

#[factory(CandidateGroup)]
pub struct CandidateGroupFactory;

impl CandidateGroupFactory {
  fn definition(fake: &mut Faker) -> impl IntoCreate<CandidateGroup> {
    create!(CandidateGroup {
      poll: Poll::factory(),
      name: fake.word(),
      key: fake.unique().slug(),
      sort_order: 0_i64,
      is_default: false,
    })
  }
}

// PORT STATUS
//   source:     app/Models/CandidateGroup.php (47 lines), database/factories/CandidateGroupFactory.php (23 lines)
//   confidence: high
//   todos:      0
//   notes:      needs crate::support::eloquent (models.md section 3). isActive() is the field is_active.
```

Column order and defaults come from `2025_12_18_093131_create_candidate_groups_table.php`, `2025_12_18_103603_add_is_default_to_candidate_groups_table.php` and `2026_10_19_000000_add_is_active_to_candidate_groups_table.php` (`is_active` goes `->after('is_default')`). `rustfmt --check` accepts the file. The factory gives `poll` a factory, so the created group has `poll` loaded and its JSON prints it (verified.md 0 trap 11). Callers: `$poll->groups()->disabled()->pluck('id')` (`app/Services/Polls/PollDirectory.php:95`) becomes `poll.groups().filter(CandidateGroup::scope_disabled()).scope(Poll::groups_order).pluck(CandidateGroup::id).await?`, and `$group->isActive()` becomes `group.is_active`.
