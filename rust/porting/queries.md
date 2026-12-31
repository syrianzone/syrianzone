# Appendix: queries

Query builder, raw SQL, pagination, transactions, MySQL and SQLite differences, spatial columns. Read `PORTING.md` first. Model declarations, relationships, scopes, soft deletes and writes of one model are in `models.md`. This file covers the queries. `verified.md` 11.4 to 11.11 hold the forms that compiled: when a row names a section, copy the form from there.

Proof column: `V 11.5` is a `verified.md` section (compiled and run in CI). `S:` is the 0.1.3 source or docs only. `T:` is one of the framework's own tests (`laravel-rust-0.1.3/tests/`). This port has not compiled the `S` and `T` forms yet. `UNVERIFIED` means: write `TODO(port)` at the use site. Paths: `docs/` is the docs folder of `laravel-rust-0.1.3` and `fw/` its `src/`, `db/` is `laravel-rust-database-0.1.3/src/`, `dbm/` is `laravel-rust-database-macros-0.1.3/src/`, `mm/` is `laravel-rust-model-macros-0.1.3/src/`, `core/` is `laravel-rust-core-0.1.3/src/`, `php/` is `vendor/laravel/framework/src/Illuminate/` (13.29.0, the version the app pins). In a table cell, `\|` stands for `|`.

CI runs every test twice: on SQLite in memory, then on MySQL 8.4 (`.github/workflows/rust.yml`, `app::testing::on_mysql()` in `rust/src/testing.rs`). `verified.md` ran on SQLite only, so a MySQL claim in this file comes from source until that job has run it.

Imports. Always: `use laravel::db::{self, col, values};` (fw/db/mod.rs:43 to 58, V 11.7). When the code needs them: `use laravel::prelude::*;` (`.or_abort(404)`, relation conditions such as `M::rel.exists_where(..)`), `use laravel::stream::TryStreamExt;` (`try_next` on a stream), `use laravel::db::Driver;`, `use laravel::db::sqlx::AssertSqlSafe;`, `use laravel::pagination::Paginator;`, `use laravel::time::{Timestamp, civil::Date};`.

## 1. What the app uses (measured in `app/`)

| PHP idiom | Count | Evidence |
|---|---|---|
| `where(` / every `where*` / `orWhere(` / every `orWhere*` | 546 / 743 / 49 / 68 | `app/Services/Users/UserAdminService.php:55` |
| `$query->where(..);` as a statement (the PHP builder mutates) / `(clone $query)` | 117 / 6 | `app/Services/Hotels/HotelDirectory.php:72` |
| `->get(` / `first` / `find` / `findOrFail` / `firstOrFail` (collection calls included) | 274 / 95 / 101 / 55 / 8 | |
| Column lists: `get([..])` / `first([..])` / `select(` / `with('rel:id,name')` | 59 / 10 / 38 / 26 | `app/Services/Users/UserAdminService.php:74` |
| `orderBy` / `orderByDesc` / `latest` / `orderByRaw` / `reorder` / `inRandomOrder` | 166 / 30 / 25 / 6 / 1 / 1 | `app/Services/GuessWho/GuessWhoRooms.php:57` |
| `count()` / `exists()` / `pluck` (keyed form) / `value` / `max('c')` / `min` / `sum` (collection calls included) | 129 / 54 / 73 (16) / 18 / 35 / 1 / 1 | `app/Services/GovApps/GovAppService.php:165` |
| `'like'` | 65 | `app/Services/Search/GlobalSearch.php:131` |
| `whereIn` / `whereNotNull` / `whereNull` / `whereNotIn` / `whereKey` / `whereKeyNot` | 53 / 21 / 18 / 8 / 38 / 11 | |
| `when` / `whereHas` / `orWhereHas` / `withCount` / `with` | 50 / 32 / 10 / 20 / 83 | `models.md` owns `with` and the relation rows |
| `withTrashed` / `onlyTrashed` | 18 / 3 | `models.md` section 7 |
| `select` / `selectRaw` / `DB::raw` / `whereRaw` and `orWhereRaw` / `selectSub` | 38 / 25 / 15 / 8 / 1 | `app/Services/Transit/TransitNetwork.php:135` |
| `join` / `groupBy` / `limit` and `take` / `offset` | 13 / 14 / 53 / 1 | `app/Services/Places/GuideLeaderboard.php:65` |
| `DB::table(..)` | 57: 54 on 12 tables (`route_stop` 16, `stops` 6, `route_geometries` 6, `cities` 6), 3 with a variable | `app/Support/SearchFold.php:98` |
| `Schema::hasTable`, `Schema::hasColumn` in app code | 17 | `app/Services/Account/AccountHub.php:51` |
| `update` / `delete` / `insert` / `insertOrIgnore` / `upsert` / `increment` / `decrement` | 118 / 96 / 6 / 4 / 2 / 7 / 1 | `app/Services/FakeNews/FakeNewsStats.php:35` |
| `DB::transaction` / `lockForUpdate` / `DB::beginTransaction` / `DB::afterCommit` | 71 / 40 / 3 / 1 | `app/Services/Transit/TransitImports.php:64` |
| `paginate` on a builder (always `LengthAwarePaginator`) / with an explicit page | 14 / 2 | `app/Services/Hotels/HotelDirectory.php:88`, `app/Services/Places/PlacePresenter.php:45` |
| `cursor` / `chunkById` / `lazyById` / `toBase` | 5 / 1 / 1 / 6 | `app/Support/SearchFold.php:101` |
| `DB::statement` (all spatial writes) / `ST_AsGeoJSON` / `ST_GeomFromGeoJSON` | 6 / 22 / 12 | `app/Services/Transit/TransitRouteComposer.php:261` |
| `getDriverName()` | 3 | `app/Services/VotingService.php:282` |
| `whereColumn` / `whereExists` / `orWhereNotExists` / `whereBetween` / `whereDate` / `orWhereJsonLength` | 4 / 2 / 1 / 2 / 2 / 1 | |
| `simplePaginate`, `cursorPaginate`, `union`, `distinct`, `having`, `insertGetId`, `updateOrInsert`, `sharedLock`, `DB::select`, JSON `->` paths, `GROUP_CONCAT`, `MATCH AGAINST`, `DB::transaction(fn, attempts)`, a sort column or direction taken from the request | 0 | Do not port what the app does not use |

## 2. Two builders, typed columns, run-time names

`Model::query()` and `db::table("t")` are two types with different methods. A reader with no compiler must pick the column of the builder in hand.

| Need | `Model::query()`, a `db::Builder<Model>` | `db::table("t")`, a `db::Builder` | Proof |
|---|---|---|---|
| Start | `Model::query()`. The only read statics are `all`, `find`, `find_or_fail`, `find_many` and `first_where`. PHP `Model::where(..)`, `Model::count()`, `Model::max(..)`, `Model::orderBy(..)` all start with `Model::query()` | `db::table("t")`, `db::table("t as x")`, `db::table(name)` with a `&str` or a `String` | S: mm/model.rs:652 to 748, db/db/builder.rs:54 |
| Rows | `.get().await?` is `Vec<Model>`. `.first().await?` is `Option<Model>`. `.first_or_fail().await?` is a 404 error when empty | `.get::<Row>().await?`, `.first::<Row>().await?` then `.or_abort(404)?`. `Row` derives `db::FromRow`, or is a tuple of 1 to 16 values by position, or one value | V 11.5, V 11.7, S: db/db/neutral/row.rs:88 to 135 |
| By key | `.find(id)`, `.find_or_fail(id)`, `.find_many(ids)` | `.find::<Row>(id)` filters on the column `id` | V 11.5, V 11.12, S: db/db/builder/execute.rs:176 |
| One column | `.pluck(Model::c)`, `.value(Model::c)`: a typed column only. The result has the field's type, so `value` of an `Option<T>` field is `Option<Option<T>>` | `.pluck::<T>("c")`, `.value::<T>("c")` (`None` for no row and for NULL). For a nullable column: `pluck::<Option<T>>` | V 11.5, V 11.7, S: db/model/query.rs:423 to 455, execute.rs:225 to 287 |
| Column list | NONE: no `select`, no `add_select`. `.select_column(Model::c)` turns the query into a table builder, for a subquery | `.select(["a", "b as x"])`, `.select(("a", expr.alias("x")))`, `.add_select([..])` | V 11.5, S: db/db/builder.rs:306 to 343, db/model/query.rs:488 |
| Aggregates (both builders) | `.count()` is `u64`. `.exists()`. `.max::<T>(c)`, `.min`, `.sum` are `Option<T>`. `.avg(c)` is `Option<f64>`. `c` is `Model::c` or `"c"` | the same | V 11.5, S: execute.rs:343 to 423 |
| Newest first | `.latest(Model::created_at)`. A column name does NOT compile here | `.latest("created_at")` | V 11.5, S: db/db/builder/expr.rs:1700 to 1727 |
| Update many | `update!(query { c: v })` (V 11.4) or `.update_values(values! {..})`. Both set `updated_at` | `.update(values! {..})` | S: db/model/update.rs:582, execute.rs:1363, V 11.7 |
| Counter | `.increment(Model::c, 1)`, `.decrement(Model::c, 2)`: the amount has the field's type | `.increment("c", 1)`, `.decrement("c", 2)`: a `&str`, so a run-time column works | S: update.rs:624, execute.rs:1372 |
| Delete many | `.delete()`. A join, an order and a limit are allowed | `.delete()`. It fails at run time with a join, `order_by`, `limit`, `offset` or `having` | V 11.5, S: update.rs:613, db/db/builder/compile.rs:1590 |
| Insert | `create!`, `Model::insert`, `Model::upsert`: `models.md` | `.insert(..)`, `.insert_or_ignore(..)`, `.upsert(..)` (section 3) | V 11.7, S: execute.rs:695 to 759 |
| Streams | `.cursor()` (fails with `.with(..)`), `.chunk_by_id(500)`, `.lazy_by_id(200)`: an integer key only | `.cursor::<Row>()`, `.chunk_by_id::<Row>(500, "id")`, `.lazy_by_id::<Row>(200, "id")`: an integer key that the query selects | S: db/model/query.rs:526 to 596, execute.rs:466 to 672 |
| Page | `.paginate(20)` | `.paginate::<Row>(20)` | V 11.10, S: db/pagination/query.rs:43 |
| Relations | `with`, `with_count`, `has`, `has_where`, `doesnt_have`: `models.md`, V 11.6 | none | |
| Timestamps, hooks, events | A query write (`update!` of a query, `update_values`, `increment`) sets `updated_at`. It runs no hook and no event, and neither does a query `delete` | No timestamps, no hooks, no events. Set `created_at` and `updated_at` in `values!`, as the PHP code does | S: db/model/update.rs:522 to 613, db/db/builder/model.rs:212, V 11.13 |

| Case | Write | Proof |
|---|---|---|
| A column that is a field of the model | `Post::votes.ge(10)`. The value type is checked. `is_null()` exists only on an `Option` field, `like` only on a text field, `date()` only on a date field | V 11.5, S: db/model/column.rs:288 to 470 |
| A column that is not a field (joined table, alias), or a value of another type than the field (a float against a `Decimal` field) | `col("users.deleted_at").is_null()`, `col("lat").between(a, b)`. `filter` takes it on both builders. Nothing is checked: a wrong name fails when the query runs | S: db/db/builder.rs:511 |
| A run-time table (`DB::table($table)`, 3) | `db::table(table)` | S: db/db/builder.rs:54 |
| A run-time column in a condition or an order | `col(name)`. Names are always quoted, so no injection. Keep the PHP allow-list check | docs/queries.md#select-statements |
| A write with run-time keys (`->update($folds)`, `SearchFold.php:121`) | `let mut changes = db::Values::new(); for (name, value) in folds { changes = changes.set(name, value); }` then `.update(changes)` | S: db/db/builder/expr.rs:2050 |

## 3. Builder rows

Each `filter` call is ANDed and gets its own parentheses. `&` is `and`, `|` is `or`, `!` is `not`. Rust gives `&` a higher precedence than `|`, the same as SQL. For the typed forms on a model, V 11.5 has the complete table. On `db::table`, write the same methods on `col("a")`.

| PHP | Laravel Rust | Proof |
|---|---|---|
| `$q = Hotel::query(); if (..) { $q->where(..); }` (117) | `let mut q = Hotel::query(); if .. { q = q.filter(..); }`. Each clause takes the query by value and returns it. One optional clause: `.when(cond, \|q\| ..)` or `.filter(opt.map(\|v\| ..))` | V 11.10, S: db/db/builder.rs:150 |
| `(clone $q)->count()` (6) | The run methods borrow: `q.count().await?` then `q.get().await?`. To branch into two queries: `q.clone().filter(..)` | docs/queries.md#introduction |
| `where('a', $v)`, `where('a', '>=', $v)`, `where('a', '!=', $v)` | `.filter(Model::a.eq(v))`, `.ge(v)`, `.ne(v)`. Operators: `eq ne lt le gt ge` | V 11.5, V 11.7 |
| `where('a', null)`, `where('a', $nullable)` | `eq` of a `None` writes `is null`, `ne` writes `is not null`, as in PHP | S: db/db/builder/expr.rs:720 |
| `where('a', 'like', $p)` (65) | `.filter(Model::a.like(p))`. Build `p` exactly as PHP does (`'%'.addcslashes($q, '%_\\').'%'` too). Do NOT switch to `contains`: it escapes for you and adds `escape '\'` on SQLite, PHP did neither | V 11.5, S: compile.rs:532 to 566 |
| `where(x)->where(a)->orWhere(b)` at the top level | ONE filter: `.filter(x & a \| b)`. An `orWhere` in a `filter` of its own is ANDed, which changes the result | docs/queries.md#combining-conditions |
| `where(fn ($w) => $w->where(a)->orWhere(b))` | `.filter(a \| b)`. Nest Rust parentheses as the PHP closures nest | V 11.5 |
| `whereIn('a', $ids)`, `whereNotIn`, `orWhereIn` | `.is_in(&ids)`, `.is_not_in(&ids)`, `\| col("a").is_in(&ids)`. An empty list matches nothing (`is_in`) or everything (`is_not_in`), as in PHP | V 11.5, docs/queries.md#lists-and-ranges |
| `whereIn('a', $subquery)` | `col("a").is_in(db::table("x").select(["id"]).filter(..))`. A model subquery: `Other::query().filter(..).select_column(Other::id)` | V 11.5 |
| `whereNull`, `whereNotNull`, `orWhereNull` | `.is_null()`, `.is_not_null()`, `\| col("a").is_null()` | V 11.5, V 11.7 |
| `whereBetween('a', [$x, $y])` | `.between(x, y)` | V 11.5 |
| `whereColumn('a', 'b')` | `col("a").eq(col("b"))`. Typed: `Author::id.eq(Post::author_id)` | V 11.5, V 11.7 |
| `whereDate('c', $d)` | `col("c").date().eq(d)` with `d: Date` (`"2026-01-31".parse::<Date>()?`) | S: docs/queries.md#dates, compile.rs:756 |
| `whereKey($id)`, `whereKey($ids)`, `whereKeyNot($id)` | `Model::id.eq(id)`, `.is_in(&ids)`, `.ne(id)`, on the key field of the model | V 11.5 |
| `whereExists(fn)`, `orWhereNotExists(fn)` | `db::exists(db::table("route_stop").filter(col("route_stop.stop_id").eq(col("stops.id"))))`, `\| !db::exists(..)`. Drop `select(DB::raw(1))`. A join goes on the inner builder | S: expr.rs:290, docs/queries.md#subqueries-and-exists |
| `whereHas`, `orWhereHas`, `has`, `withCount` | `.has_where(M::rel, cond)`, `\| M::rel.exists_where(cond)`, `.has(M::rel)`, `.with_count(M::rel)`: `models.md` | V 11.5, V 11.6, S: db/model/relation.rs:162 to 879 |
| A read of `User`, `Promise` or `GovApp`, `withTrashed()`, `onlyTrashed()` | `models.md` section 7: every read adds `.filter(Model::not_trashed())`. In a join, in `db::table` and in raw SQL write it by hand: `col("users.deleted_at").is_null()` | DECISIONS.md (Database), V 11.4 |
| `whereRaw('x = ?', [$v])`, `orWhereRaw` | `.filter(db::raw!("x = {v}"))`, `\| db::raw!(..)`. Two raws: `db::raw!(..) \| db::raw!(..)`. Section 4 has the template rules | S: docs/queries.md#raw-expressions, expr.rs:1423 to 1476 |
| `orWhereJsonLength('permissions', '>', 0)` | `\| User::permissions.json_length().gt(0)` on a JSON field, or `col("permissions").json_length().gt(0)`. It writes `json_length(..)` on MySQL and `json_array_length(..)` on SQLite, as PHP does | S: column.rs:523, compile.rs:1095 |
| `when($cond, fn ($q) => ..)` (50) | `.when(cond, \|q\| q.filter(..))` with a real `bool`. PHP truthiness: `0`, `""`, `"0"`, `[]` and `null` are false. Write `!s.is_empty()`, `n != 0` | S: db/db/builder.rs:717 |
| `when($value, fn ($q, $value) => ..)` | `.when_some(opt, \|q, v\| ..)` or `.filter(opt.map(\|v\| ..))`, only when `null` was the only false case | V 11.10, S: db/db/builder.rs:729 |
| `get(['a', 'b'])` (59), `first([..])`, `select(..)` on a model, `with('rel:id,name')` | DECISION. The rows are only printed: `db::table` and a `FromRow` struct with exactly those fields, in that order, plus the soft-delete filter by hand. The code calls model methods, relations or writes: load the model with `.get()` and write `PERF(port): column list dropped` | DECISIONS.md (Database), `models.md` |
| `select('id', DB::raw('ST_AsGeoJSON(g) as geojson'))` | `.select(("id", db::raw!("ST_AsGeoJSON(g)").alias("geojson")))`. An array holds one item type, a tuple mixes names and expressions (1 to 12 items). Put the alias in `.alias(..)`, not in the SQL | S: expr.rs:1826 to 1890, execute.rs:289 |
| `selectRaw('k, count(*) as c')->groupBy('k')->pluck('c', 'k')` (4) | `.select(("k", col("*").count().alias("c"))).group_by(["k"]).get::<(K, i64)>().await?`, then collect into an `IndexMap` | S: docs/queries.md#ordering-grouping-limit-and-offset, T: tests/database_writes.rs:43 |
| `selectRaw('COUNT(*) as cnt, MAX(updated_at) as m')->first()` | `.select((col("*").count().alias("cnt"), col("updated_at").max().alias("m"))).first::<(i64, Option<Timestamp>)>()`. For `avg(x)` write `col("x").avg()`: it decodes as `Option<f64>` on both drivers | S: expr.rs:1092 to 1130, compile.rs:653 |
| `selectRaw('a, sum(case when x >= ? then 1 else 0 end) as n', [$since])`, `selectRaw(self::TALLY_SQL)` | One raw item keeps the PHP text: `.select([db::raw!("a, sum(case when x >= {since} then 1 else 0 end) as n")])`. A `const TALLY_SQL: &str` goes in as `db::raw!(TALLY_SQL)`, and `'promise_id, '.self::TALLY_SQL` is `.select(("promise_id", db::raw!(TALLY_SQL)))`. The row struct maps by the SQL aliases | S: dbm/query.rs:106 to 114, `sqlx-core-0.9.1/src/sql_str.rs:52` |
| `selectSub($q, 'n')` (1, `Route::scopeWithStopsCount`) | Table only: `.add_select([sub.alias("n")])`. On a model: `models.md` (`with_count`) | S: db/db/builder.rs:329, 430 |
| `join('u', 'u.id', '=', 'p.user_id')` (13) | `.join("u", col("u.id").eq(col("p.user_id")))`, `.left_join(..)`. A model query with a join still returns only the model's own columns | V 11.5, V 11.7, S: db/model/query.rs:507 |
| `orderBy('a')`, `orderBy('a', 'desc')`, `orderByDesc('a')` | `.order_by(Model::a)`, `.order_by(Model::a.desc())`. Table: `.order_by("a")`, `.order_by(col("a").desc())` | V 11.5, V 11.7 |
| `orderByRaw("CASE WHEN status = 'x' THEN 0 ELSE 1 END")`, `orderByRaw('(lat - ?) * (lat - ?)', [$lat, $lat])` | `.order_by(db::raw!("CASE WHEN status = 'x' THEN 0 ELSE 1 END"))`, on both builders. A value bound twice is captured twice: `db::raw!("(lat - {lat}) * (lat - {lat})")`. The builder adds `asc`: for descending chain `.desc()`, never write `DESC` in the SQL | S: docs/queries.md#raw-expressions, expr.rs:1954 |
| `latest()`, `latest('c')` (25) | Model: `.latest(Model::created_at)`, `.latest(Model::c)`. Table: `.latest("created_at")`. The argument is required | V 11.5, S: expr.rs:1700 to 1727 |
| `inRandomOrder()` | `.order_by(db::random())` | S: compile.rs:694, T: tests/pagination.rs:785 |
| `reorder()` | `.unordered()` | S: db/db/builder.rs:594 |
| `groupBy('a', 'b')` | `.group_by(["a", "b"])`. `.max(..)`, `.sum(..)` and the like fail on a grouped query: select the aggregate | S: db/db/builder.rs:517, execute.rs:433 |
| `limit($n)`, `take($n)`, `offset($n)` | `.limit(n)`, `.offset(n)`, both `u64`. From an `i64`: `u64::try_from(n)?` | V 11.5 |
| `find($id)`, `findOrFail`, `first()`, `firstOrFail()`, `Model::where('a', $b)->first()` | `Model::find(id)`, `Model::find_or_fail(id)`, `.first()`, `.first_or_fail()`, `Model::first_where(Model::a.eq(b))`. The 404 text differs from PHP (V 17) | V 11.5 |
| `firstOrCreate`, `updateOrCreate` (14) | `Model::first_or_create(cond, create!(Model { .. }))`, `Model::update_or_create(..)`: `models.md` | V 11.5, V 11.9 |
| `pluck('v', 'k')` (16) | NO EQUIVALENT. `db::table("t").select(["k", "v"]).get::<(K, V)>().await?` then `.into_iter().collect::<IndexMap<_, _>>()` | S: docs/queries.md#retrieving-rows |
| `->get()->keyBy('k')` | `get`, then `.into_iter().map(\|r\| (r.k.clone(), r)).collect::<IndexMap<_, _>>()` | `php-to-rust.md` (collections) |
| `(int) (Model::max('c') ?? 0) + 1` (35 `max`) | `Model::query().max::<i64>(Model::c).await?.unwrap_or(0) + 1` | V 11.5 |
| `cursor()` (5) | `let mut rows = Model::query().cursor();` or `db::table(..).cursor::<Row>()`, then `while let Some(row) = rows.try_next().await? { .. }` | S: db/model/query.rs:526, T: tests/database_query_builder.rs:1760 |
| `lazyById(200)` (`PlacePhoto`, an integer key) | `.lazy_by_id(200)`, the same loop. The key must be an integer: not for a `HasUuids` model or another string key | S: db/model/query.rs:573 to 596, T: tests/model_relations.rs:1034 |
| `chunkById(500, fn)` in `SearchFold::backfillTable`: run-time columns, and `routes` and `stops` have string keys | NO EQUIVALENT: `chunk_by_id` reads the key as `i64`, and `FromRow` needs fixed fields. Page by hand: `db::table(table).select(columns.clone()).order_by("id").for_page(page, 500).into_query().select().await?` is a `Vec<AnyRow>`. Read `row.try_get::<Option<String>>(name.as_str())?`. Stop after a page with fewer than 500 rows. Write `PORT NOTE: chunkById became offset pages, the loop does not change the row set` | S: execute.rs:620, 1069, db/db/builder.rs:613, db/db/neutral/row.rs:198 |
| `toBase()` (6) | `db::table("t")`, with the model's filters written out, then the table column of section 2 | |
| `DB::table('t')->insert([.., 'created_at' => now(), 'updated_at' => now()])` (6) | `db::table("t").insert(values! { route_id: route_id, stop_id: stop_id, order: order, created_at: now, updated_at: now }).await?` after `let now = laravel::now().timestamp();`. A `Timestamp` is `Copy`. `laravel::now()` itself is not: a second use of it in one `values!` does not compile. Several rows: an array or a `Vec` of `values!` with the same columns. It returns the row count | V 11.7, V 11.8, S: `jiff-1.0.3/src/zoned.rs:321`, `1953` |
| `insertOrIgnore([..])` (4) | `.insert_or_ignore(values! {..}).await?`: one row, an array or a `Vec`. It returns the number of inserted rows | S: execute.rs:705, T: tests/database_query_builder.rs:1061 |
| `DB::table('t')->upsert($rows, ['k1', 'k2'], ['c'])` | `.upsert(rows, ["k1", "k2"], ["c"]).await?`. Computed updates: a `values!` map as the third argument (section 7, `VotingService`). Do not alias the table | S: docs/queries.md#upserts, T: tests/database_writes.rs:83 |
| `Model::insert($rows)` (3), `Model::upsert(..)` (1) | `models.md` section on writes | |
| `Model::where(..)->update([..])`, `DB::table('t')->where(..)->update([..])`, `->delete()`, `value('c')`, `pluck('c')`, `count()`, `exists()` | Section 2: "Update many", "Delete many", "One column", "Aggregates". Each returns a value only after `.await?` | V 11.4, V 11.5, V 11.7 |
| `increment('c')`, `decrement('c', 2)`, `$model->increment('c')` | Section 2 "Counter". The amount is required. On one loaded model: `update!(post { votes += 1 })` | V 11.4 |
| `->lockForUpdate()->first()`, `->find($id)`, `->value('id')` (40) | `.lock_for_update()` before the run method, inside `db::transaction`. The clause is left out on SQLite. With `max`: gotcha 9 | S: db/db/builder.rs:620, compile.rs:318, T: tests/database_writes.rs:44 |
| `DB::connection($name)->table('t')` (1, sessions) | `db::table("t").connection(name)`. When the name can be null: `.when_some(name, \|q, name\| q.connection(name))` | S: db/db/builder.rs:744 |
| `Schema::hasTable('t')`, `Schema::hasColumn('t', 'c')` in app code (17) | `db::default_connection()?.schema().has_table("t").await?`, `.has_column("t", "c").await?` | V 11.1 (on `tx`), S: db/db/schema.rs:62, db/db/schema/inspect.rs:142 |

## 4. `db::query!` and `db::raw!` (raw SQL)

| Topic | Rule | Proof |
|---|---|---|
| Shape | `db::query!("SELECT .. WHERE id = {id}")`, and `db::query!(tx, "..")` on a transaction or a connection. Nothing runs until a run method is awaited | V 11.7, V 11.8 |
| Captures | `{name}`, `{a.b.c}`, `{pair.0}` only. No method call, index or arithmetic: compute into a `let` first. A capture borrows the variable | S: dbm/query.rs:279 to 330 |
| The `?` of PHP | Each `?` becomes a named capture, in the PHP order: `[$routeId, json_encode($line), now(), now()]` is `{route_id}`, `{geojson}`, `{now}`, `{now}` | |
| What binds | Integers, floats, `bool`, `&str`, `String`, `Option<T>` (`None` is NULL), `Date`, `DateTime`, `Timestamp`, `laravel::now()`, `Decimal`, `Uuid`, `serde_json::Value` and `db::Json(x)` (as JSON). A `Vec` or a slice in a plain capture binds ONE JSON value. A bound time is cut to whole seconds (`DB_TIME_PRECISION=0`) | S: db/db/neutral/value.rs:226 to 425, db/db/neutral/json.rs:47 to 126 |
| Lists | `IN ({...ids})` binds one parameter for each item. An empty list fails the query: check first | V 11.7, docs/database.md#captured-bindings |
| Rejected when it compiles | `?` outside quotes, `$1`, a capture inside quotes or a comment, a lone `{` or `}`. A literal brace is `{{` or `}}`, also inside quoted SQL. `--`, `/* */` and `#` start a comment (`#>` and `#-` do not) | S: dbm/query.rs:164 to 221, db/db.rs:191 to 202 |
| Run it | `.select()` is `Vec<AnyRow>`. `.select_one()` is `Option<AnyRow>`. `.select_as::<T>()` is `Vec<T>`. `.select_one_as::<T>()` is `Option<T>`. `.scalar::<T>()` is `Option<T>` and needs one column. `.cursor_as::<T>()` is a stream. `.update()` and `.delete()` return `u64`. `.insert()` and `.statement()` return an `AnyQueryResult`: `.rows_affected()`, `.last_insert_id()?`. There is NO `execute`, NO `select_all`, NO `first` | V 11.7, S: db/db/neutral/query.rs:242 to 590, 647 to 672 |
| Read a row | `row.try_get::<String>("name")?`, by name or by position | docs/database.md#running-a-select-query |
| Map to a struct | `#[derive(db::FromRow)]` on a struct with named fields. A field reads the column of its name. `#[db(rename = "col")]`, `#[db(json)]`. Extra columns are ignored. A missing column is an error, also for an `Option` field | V 11.7, S: dbm/from_row.rs:31 to 95, db/db/neutral/row.rs:19 to 49 |
| `DB::statement($sql, [..])` (6, all spatial) | `db::query!("INSERT INTO route_geometries (route_id, geometry, created_at, updated_at) VALUES ({route_id}, ST_GeomFromGeoJSON({geojson}), {now}, {now})").statement().await?;` after `let geojson = serde_json::to_string(&line)?; let now = laravel::now().timestamp();` | S: db/db/neutral/query.rs:317. MySQL only |
| Raw SQL inside a builder | `db::raw!("..")` gives a `Raw`: a condition, a value in `values!`, a select item (`.alias("x")`), an ordering (`.asc()`, `.desc()`), a table. The same template rules, with `{...ids}` but without row expansion | S: db/db/builder/expr.rs:1423 to 1640, dbm/query.rs:134 |
| SQL text built at run time | `db::raw!(AssertSqlSafe(format!("..")))`. A `&'static str` or a `const` needs no wrapper: `db::raw!(SQL)`. This form takes no captures. App-made text only, never request input | S: docs/queries.md#raw-expressions, dbm/query.rs:106 to 114, T: tests/database_query_builder.rs:436 |
| A value that is SQL on one driver and a bound value on the other (the `spatialValue` test fixture) | Type it as `db::Expr`: `let geometry: db::Expr = if mysql { db::raw!("ST_GeomFromGeoJSON({json})").into() } else { db::expr(json.as_str()) };` then `values! { geometry: geometry }`. `mysql` is the driver check of section 7, or `app::testing::on_mysql()` in a test | S: expr.rs:44, 1179, 1567 |

## 5. Transactions and locks

| PHP | Laravel Rust | Proof |
|---|---|---|
| `DB::transaction(function () use ($x) { ..; return $v; })` (71) | `let v = db::transaction(async \|_\| { ..; Ok(v) }).await?;`. The closure borrows its variables. Model calls, `db::table` and `db::query!` inside it join the transaction without `tx` | V 11.8 |
| `throw` inside the closure | Return `Err(..)`, or use `?`. It rolls back and `db::transaction` returns the error | V 11.8 |
| A nested `DB::transaction` | The same call. It is a savepoint: an inner `Err` rolls back the inner writes only | S: docs/database.md#transactions |
| `DB::beginTransaction(); try { ..; DB::commit(); } catch (\Throwable $e) { DB::rollBack(); throw $e; }` (`TransitImports.php:64`) | `db::transaction(async \|_\| { .. }).await?` and `PORT NOTE: manual transaction folded into db::transaction` | V 11.8 |
| The same with `$dryRun ? DB::rollBack() : DB::commit()`, or with a `catch` that does not rethrow (`ImportPromisesResearch.php:78`, `GovtCvImportService.php:60`) | `let mut tx = db::begin().await?; let result = tx.scope(async \|_\| { ..; Ok(v) }).await;` then `tx.rollback().await?` or `tx.commit().await?` where the PHP branches do. Plain queries join `tx` only inside `scope`. `scope` does not roll back on `Err` | S: docs/database.md#managing-a-transaction-yourself, db/db/neutral/transaction.rs:100 to 140, T: tests/event_transactions.rs:146 |
| `DB::afterCommit(fn)` (1, `PromiseIndexCache::flush`) | `db::after_commit(async move \|\| { ..; Ok(()) }).await?`. It runs at once when no transaction is open, as in PHP. The closure owns what it captures | S: core/db/callbacks.rs:417, T: tests/database.rs:1882 |
| A job or an event dispatched inside a transaction | It waits for the commit in Rust. PHP ran it at once (`after_commit` is false). DECISION: keep the Rust behavior and write one `PORT NOTE`. The nine observers are `#[listener(at_dispatch)]` and run inside the write | DECISIONS.md (Database), docs/database.md#after-commit-work-from-business-logic |
| `task::spawn` inside a transaction | Its queries fail. Await the work inside, or start it after the commit | S: docs/database.md#transactions |

## 6. Pagination

| PHP | Laravel Rust | Proof |
|---|---|---|
| `->paginate(20)` (14) | `.paginate(20).await?` gives a `Paginator<Model>`. Table: `.paginate::<Row>(20)`. The size is required (`u64`). The page comes from `?page=`. A function that returns the page is `async fn .. -> laravel::Result<Paginator<T>>` | V 11.10 |
| `paginate($n, ['*'], 'page', $page)` (2, `$page` may be null) | `.paginate(n).page(page).await?` with `page: Option<u64>`. `None` reads the request. `.page(..)` goes BEFORE `.await` | S: db/pagination/mod.rs:702 |
| `->through(fn)` | `.map(\|m\| presenter.item(m))`, after `.await?` | V 11.10 |
| `->withQueryString()`, `->appends([..])` | `.with_query_string()`, `.appends([("k", v)])`, after `.await?` | V 11.10, S: db/pagination/mod.rs:333 |
| `currentPage()`, `lastPage()`, `perPage()`, `total()`, `items()`, `getCollection()` | `current_page()`, `last_page()`, `per_page()`, `total()` (all `u64`), `items()` (a slice), `into_items()` (a `Vec`) | V 11.10, S: db/pagination/mod.rs:244 to 282 |
| A page past the end, `?page=abc`, `?page=0` | An empty page with status 200, page 1, page 1. The same as PHP | V 11.10, S: db/pagination/mod.rs:85 |

How a page leaves the server:

| PHP output | Sites | Rust |
|---|---|---|
| `Envelope::paginated($page)`: `{data, meta: {pagination: {current_page, last_page, per_page, total}}}` | 10 | `Envelope::paginated(&page)` reads `page.items()` and the four getters (V 11.10 `envelope`, `core.md` for `Envelope`). The framework JSON is not used |
| Hand-built keys: `['data' => $p->items(), 'current_page' => .., 'last_page' => .., 'total' => ..]` | `app/Http/Controllers/PlaceController.php:60`, 2 MCP tools | A `#[derive(Serialize)]` struct with the same keys in the same order, filled from the getters |
| The paginator itself as an Inertia prop or a JSON body | `app/Http/Controllers/Admin/UsersAdminController.php:56` | `crate::support::pagination::length_aware(&page)?`. Do NOT pass the `Paginator`: its two link labels are English |

`LengthAwarePaginator::toArray()` (php/Pagination/LengthAwarePaginator.php:113 to 223) against the JSON of `Paginator<T>` (db/pagination/mod.rs:354 to 401, 549 to 586):

| Part | PHP | Rust | Same? |
|---|---|---|---|
| The 13 keys and their order | `current_page` to `total` | the same | Yes (V 11.10) |
| `links[]` | `{url, label, page, active}`, gap `{url: null, label: "...", active: false}`, 3 pages on each side, every page when `last_page < 14` | the same | Yes (php/Pagination/UrlWindow.php:42) |
| First and last `links[].label` | `&laquo; السابق`, `التالي &raquo;` (`lang/ar/pagination.php`, locale `ar`) | `&laquo; Previous`, `Next &raquo;` | NO. `length_aware` fixes it |
| Query string of the URLs | RFC 3986, `page` last (php/Pagination/AbstractPaginator.php:191, 278) | the same, `page` last | Yes. An array parameter differs: PHP writes `a%5B0%5D=1`, Rust keeps `a%5B%5D=1` |
| `path` | `request()->url()` | request origin and path | `http://localhost/..` in tests. UNVERIFIED behind the production proxy (V 18) |
| Page source | `request()->input('page')`: query or body (php/Pagination/PaginationState.php:20) | the query string only | Differs for a `page` in a POST body: pass it with `.page(..)` |
| `data` | each item's JSON | each item's JSON | `models.md`: a model date needs `eloquent::timestamp` (DECISIONS.md, wire format) |

Contract of `rust/src/support/pagination.rs`. It is a shared file of DECISIONS.md: the foundation unit writes it, every other unit calls it and does not copy it. The app has no `simplePaginate`, so `length_aware` is its only caller-facing function.

```rust
use laravel::pagination::Paginator;
use serde::Serialize;
use serde_json::Value;

/// LengthAwarePaginator::toArray() with the labels of lang/ar/pagination.php.
pub fn length_aware<T: Serialize>(page: &Paginator<T>) -> laravel::Result<Value> {
  let mut json = serde_json::to_value(page)?;
  if let Some(links) = json.get_mut("links").and_then(Value::as_array_mut) {
    if let Some(previous) = links.first_mut() {
      previous["label"] = Value::from("&laquo; السابق");
    }
    if let Some(next) = links.last_mut() {
      next["label"] = Value::from("التالي &raquo;");
    }
  }
  Ok(json)
}
```

## 7. MySQL (production) and SQLite (tests)

| Need | Rule | Proof |
|---|---|---|
| The driver check (3 sites) | DECISION: keep each PHP branch. `=== 'sqlite'` is `db::default_connection()?.driver() == Driver::Sqlite`. `in_array(.., ['mysql', 'mariadb'], true)` is `matches!(db::default_connection()?.driver(), Driver::MySql \| Driver::MariaDb)`. The function now returns a `laravel::Result`: `fn spatial() -> laravel::Result<bool>` for `TransitLines.php:101` | DECISIONS.md (Database), S: db/db/neutral.rs:78 to 87, 203, T: tests/database_options.rs:196 |
| `VotingService.php:282`: `VALUES(col)` or `excluded.col` in an upsert | Keep the branch and both texts: `let mysql = matches!(..);`, `let incoming = \|column: &str\| if mysql { format!("VALUES({column})") } else { format!("excluded.{column}") };`, and as the third `upsert` argument `values! { votes: db::raw!(AssertSqlSafe(format!("daily_scores.votes + {}", incoming("votes")))), score: .., updated_at: now }`. MySQL: UNVERIFIED. The builder names the new row `excluded` on MySQL too, so if CI rejects `VALUES()` the fix is `col("daily_scores.votes") + db::excluded("votes")` | DECISIONS.md, S: compile.rs:627, 1326, T: tests/database_writes.rs:89 |
| `CompassAdminStats.php:100`: `strftime(..)` or `date(..)` | Keep the branch: `let day = if db::default_connection()?.driver() == Driver::Sqlite { db::raw!("strftime('%Y-%m-%d', created_at)") } else { db::raw!("date(created_at)") };` then, on `db::table` (a model query has no `select`), `.select((day.alias("d"), col("*").count().alias("c"))).group_by(["d"]).get::<(Date, i64)>()`. Decode `d` as `Date` on both drivers | DECISIONS.md, S: db/db/neutral/row.rs:613, db/db/neutral/temporal.rs:229 |
| Decode types that differ on MySQL | `count(*)`: `i64`. `sum(..)` of integers is DECIMAL: decode as `i64` or `laravel::numeric::Decimal`, never `f64`. A raw `avg(..)` is DECIMAL or DOUBLE by the column type: write the builder's `.avg()`, which is `f64` on both drivers. A JSON column and `ST_AsGeoJSON(..)`: `serde_json::Value` or `#[db(json)]`, never `String`. `date(..)`: `Date`, never `String`. An unsigned column: `i64`. `(a > b) as flag`: `bool`. SQLite stores JSON and a `strftime` date as text and takes a `String` for them, so only the MySQL job shows those two errors | V 11.7, S: db/db/neutral/row.rs:348 to 395, 494, `sqlx-mysql-0.9.1/src/types/` `str.rs:25`, `float.rs:10`, `json.rs:18`, `bool.rs:22` |
| Spatial reads (22) | MySQL only. `.select([db::raw!("ST_AsGeoJSON(geometry)").alias("geojson")]).filter(..).value::<serde_json::Value>("geojson").await?`. The value is decoded already: drop the PHP `json_decode`, with a `PORT NOTE` | S: execute.rs:225, 289, db/db/neutral/row.rs:494. MySQL: UNVERIFIED |
| Spatial writes (12) | `ST_GeomFromGeoJSON({geojson})` in `db::query!`, or as a `db::raw!` value in `values!`. Never put a geometry field in a `#[model]` or a `FromRow` struct: nothing decodes it | section 4, `models.md` |
| Spatial code on SQLite | DECISION: keep the PHP branches and nothing more. `TransitLines::spatial()` stays. A `try { ST_AsGeoJSON .. } catch (\Throwable)` fallback (`TransitImports.php:160`) is a `match` on the query result. There is no shim for `ST_AsGeoJSON`: `sqlx-sqlite-0.9.1` cannot register a function (`options/mod.rs:421`, `558` offer a collation and an extension only). The 13 PHP test sites that call `sqliteCreateFunction` (`tests/Feature/TransitApiTest.php:47`) are a matter for `testing.md`: without a shim such a test can pass on MySQL only | DECISIONS.md (Database) |
| Random order | `db::random()`: `rand()` on MySQL, `random()` on SQLite | S: compile.rs:694 |
| Timestamps on SQLite | A bound time is the text `2026-12-01T10:00:00+00:00`, not PHP's `2026-12-01 10:00:00`. Compare with bound `Timestamp` values, never with a string literal. A test fixture binds values too | V 11.3, S: db/db/neutral/temporal.rs:190 |
| `like` and case | Keep the PHP SQL. MySQL `utf8mb4_unicode_ci` ignores case and accents in `=` and `like`. SQLite `like` ignores ASCII case only, and `=` is exact. The `*_fold` columns cover Arabic | V 11.5 (SQLite), S: compile.rs:544 to 563 |
| `whereRaw("name LIKE ? ESCAPE '!'", [$like])` (`HotelDirectory.php:77`, `PlaceDirectory.php:115`) | The same SQL: `db::raw!("name LIKE {like} ESCAPE '!'")`. Build `like` with the PHP `str_replace` | section 4 |
| String length | MySQL `LENGTH` counts bytes, SQLite counts characters. The app counts in PHP (`mb_strlen`, `app/Services/GuideLevelService.php:27`): keep it in code | |
| Upsert key | MySQL matches on any unique index. SQLite matches on the `unique_by` columns only and needs a unique index on exactly those | S: execute.rs:733 |

## 8. N+1

| Rule | Proof |
|---|---|
| A relation never loads lazily. Reading one that is not loaded panics. Every PHP `$model->relation` read needs `.with(..)` on the query, or `.load(..)` before the read | V 11.6, docs/model-relationships.md#eager-loading |
| `withCount('rel')` is `.with_count(M::rel)`. Read it with `model.rel.count()` | V 11.6 |
| A query inside a loop in PHP stays a query inside a loop. Add `PERF(port): query in loop` | PORTING.md rule 3 |
| `cursor()` cannot load relations. `chunk_by_id` and `lazy_by_id` can | S: db/model/query.rs:526, docs/models.md#chunking-and-streaming |

## 9. Gotchas that break silently

1. A builder and a write do nothing until `.await`. A missing `.await?` is only a `must_use` warning (db/db/builder.rs:159): the lint job stops it, `cargo check` and the tests do not. Check that every write ends in `.await?`.
2. A `db::table` `update` or `delete` fails at run time with `order_by`, `limit`, `offset`, a join or `having` (compile.rs:1590). Filter with `col("id").is_in(subquery)`. A model query wraps the subquery for you.
3. `.value("geojson")` and `.pluck("geojson")` after `select([db::raw!(".. as geojson")])` do not find the alias: the builder selects a column named `geojson` and the query fails. Use `.alias("geojson")` on the raw (execute.rs:256 to 297).
4. A model query returns only the model's fields, also with a join (db/model/query.rs:507). For a joined or computed column (`Place::where(..)->join(..)->selectRaw(..)->get()`, `GuideLeaderboard.php:65`), use `db::table`, a row struct and the soft-delete filter by hand.
5. A `FromRow` field with no selected column of that name is a run-time error, also for an `Option` field. Select every field. When the struct is serialized, declare the fields in the PHP key order.
6. A PHP `DB::table` row holds a date as the string `2026-12-01 10:20:30`, a DECIMAL as a string and a boolean as `1` or `0`. A Rust row holds typed values, and a `Timestamp` prints as `2026-12-01T10:20:30Z`. Where PHP printed or compared the raw value, convert by hand and write a `PORT NOTE`.
7. `filter(None)` adds nothing. That is right for an optional filter and wrong when PHP used `0` or `""` as a value.
8. `count()` is `u64`, `limit` and `offset` take `u64`, a model key is `i64`. Convert with `try_from`, not `as`, where a PHP value can be negative.
9. `count`, `max`, `min`, `sum` and `avg` drop `lock_for_update()` from the SQL (execute.rs:1153, 1161). PHP `Promise::withTrashed()->lockForUpdate()->max('number')` (`PromiseModerationService.php:82`) locked the rows. `first`, `get`, `value` and `exists` keep the lock. At that site write `TODO(port): the aggregate drops the lock`. A form that keeps it: `.lock_for_update().order_by(Promise::number.desc()).value(Promise::number)`.
10. On MySQL `upsert` counts an updated row twice (execute.rs:714), as PHP does. Do not use the result as a row count.
11. Every row of one `insert` needs the same columns. A big batch hits the parameter limit (65,535 on MySQL, 32,766 on SQLite): insert in `.chunks(1_000)`.

## 10. Worked example

`app/Services/FakeNews/FakeNewsStats.php` (115 lines): transactions, `insertOrIgnore`, `increment` with a run-time column, `get` with a column list, `keyBy`. Target `rust/src/services/fake_news/fake_news_stats.rs`. The class has no constructor parameter and no property, so it is a module of free functions (DECISIONS.md, structure). It passes `rustfmt --check`.

```rust
//! The fake news game's anonymous counters: how often each claim was answered
//! true or false, and how many rounds ended on each score.

use indexmap::IndexMap;
use laravel::db::{self, col, values};
use serde::Serialize;
use serde_json::{Map, Value, json};

use crate::support::php;

pub const ROUND_SIZE: i64 = 12;

#[derive(db::FromRow)]
struct ClaimRow {
  claim_id: String,
  true_count: i64,
  false_count: i64,
}

#[derive(db::FromRow)]
struct ScoreRow {
  score: i64,
  runs_count: i64,
}

/// `claims` is keyed by claim id and `scores` by score (`"0"` to `"12"`); both are JSON objects.
#[derive(Serialize)]
pub struct Snapshot {
  pub claims: Map<String, Value>,
  pub scores: Map<String, Value>,
  pub total_runs: i64,
  pub average_score: Option<f64>,
}

pub fn claim_ids() -> laravel::Result<Vec<String>> {
  // TODO(port): read the real signature of facts::json once the support unit has landed (PORTING.md rule 1).
  let claims: Value = crate::support::facts::json("fake-news-claims")?;

  Ok(
    claims
      .as_array()
      .into_iter()
      .flatten()
      .map(|claim| match &claim["id"] {
        Value::String(id) => id.clone(),
        id => id.to_string(),
      })
      .collect(),
  )
}

/// Counts one answer to a claim; `column` is `true_count` or `false_count`.
pub async fn record_answer(claim_id: &str, column: &str) -> laravel::Result<()> {
  db::transaction(async |_| {
    db::table("fake_news_claim_stats")
      .insert_or_ignore(values! { claim_id: claim_id, true_count: 0, false_count: 0 })
      .await?;

    db::table("fake_news_claim_stats")
      .filter(col("claim_id").eq(claim_id))
      .increment(column, 1)
      .await?;

    Ok(())
  })
  .await
}

/// Counts one finished round with this score.
pub async fn record_result(score: i64) -> laravel::Result<()> {
  db::transaction(async |_| {
    db::table("fake_news_score_stats")
      .insert_or_ignore(values! { score: score, runs_count: 0 })
      .await?;

    db::table("fake_news_score_stats")
      .filter(col("score").eq(score))
      .increment("runs_count", 1)
      .await?;

    Ok(())
  })
  .await
}

pub async fn snapshot() -> laravel::Result<Snapshot> {
  let claim_ids = claim_ids()?;
  let max_score = ROUND_SIZE;

  // get(['claim_id', ..]) that is only read: a table row struct (DECISIONS.md). keyBy: an IndexMap (php-to-rust.md).
  let claim_rows: IndexMap<String, ClaimRow> = db::table("fake_news_claim_stats")
    .select(["claim_id", "true_count", "false_count"])
    .get::<ClaimRow>()
    .await?
    .into_iter()
    .map(|row| (row.claim_id.clone(), row))
    .collect();

  let mut claims = Map::new();
  for claim_id in claim_ids {
    let row = claim_rows.get(&claim_id);
    claims.insert(
      claim_id,
      json!({
        "true": row.map_or(0, |row| row.true_count),
        "false": row.map_or(0, |row| row.false_count),
      }),
    );
  }

  let score_rows: IndexMap<i64, ScoreRow> = db::table("fake_news_score_stats")
    .select(["score", "runs_count"])
    .get::<ScoreRow>()
    .await?
    .into_iter()
    .map(|row| (row.score, row))
    .collect();

  let mut scores = Map::new();
  let mut total_runs = 0;
  let mut weighted_sum = 0;

  for score in 0..=max_score {
    let runs = score_rows.get(&score).map_or(0, |row| row.runs_count);
    scores.insert(score.to_string(), json!(runs));
    total_runs += runs;
    weighted_sum += score * runs;
  }

  // PORT NOTE: JsonMap::of only forces `{}` for an empty or list-shaped PHP array. A Map always
  // serializes as an object, so the wrapper goes away.
  Ok(Snapshot {
    claims,
    scores,
    total_runs,
    // TODO(port): DECISIONS.md (wire format) prints a computed float through php::num, so 6.0 goes out as 6. No file
    // gives its signature yet.
    average_score: (total_runs > 0).then(|| php::round(weighted_sum as f64 / total_runs as f64, 2)),
  })
}

// PORT STATUS
//   source:     app/Services/FakeNews/FakeNewsStats.php (115 lines)
//   confidence: high
//   todos:      2
//   notes:      stateless class ported as module functions; facts::json and php::num signatures are assumed
```

Row check for the example: `db::transaction(async |_| ..)` (V 11.8), `insert_or_ignore` with one `values!` row (execute.rs:705, 1289), `increment(column, 1)` with a `&str` column on the table builder (execute.rs:1372), `select([..]).get::<Row>()` (V 11.7), unsigned columns decode into `i64` on MySQL (db/db/neutral/row.rs:361), `php::round(x, 2)` (`php-to-rust.md`), `serde_json::Map` keeps insertion order because `preserve_order` is on (`rust/Cargo.toml`).
