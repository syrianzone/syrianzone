# Appendix: queries

Query builder, raw SQL, pagination, transactions, MySQL and SQLite differences, spatial columns. Read `PORTING.md` first. Model declarations, relationships, scopes and `create`/`update` of one model are in `models.md`. This file covers the queries.

Citations: `docs/` is the docs folder of the `laravel-rust-0.1.3` crate. `db/` is `laravel-rust-database-0.1.3/src/`. `dbm/` is `laravel-rust-database-macros-0.1.3/src/`. `fw/` is `laravel-rust-0.1.3/src/`. PHP paginator facts come from `laravel/framework` 12.64 (the only vendor copy on the machine; the app pins 13.29, re-check before you rely on a byte). In a table cell, `\|` stands for `|`.

Imports for every row below: `use laravel::db::{self, col, values};` (fw/db/mod.rs:48 to 57). Streams also need `use laravel::stream::TryStreamExt;` (docs/queries.md#chunking-and-streaming).

## 1. What the app uses (measured in `app/`)

| PHP idiom | Count | Evidence |
|---|---|---|
| `where` (all forms) / `orWhere` | 546 / 49 | `app/Services/Users/UserAdminService.php:55` |
| `get` / `first` / `find` / `findOrFail` / `firstOrFail` | 305 / 95 / 101 / 55 / 8 | |
| `orderBy` / `orderByDesc` / `latest` / `orderByRaw` / `reorder` / `inRandomOrder` | 166 / 30 / 25 / 6 / 1 / 1 | `app/Services/GuessWho/GuessWhoRooms.php:57` |
| `count` / `exists` / `pluck` (keyed form) / `value` / `sum` / `max` | 130 / 67 / 74 (16) / 18 / 1 / few | `app/Services/Compass/CompassAdminStats.php:108` |
| `DB::transaction` / `lockForUpdate` / `DB::beginTransaction` / `DB::afterCommit` | 71 / 40 / 3 / 1 | `app/Services/Transit/TransitImports.php:64` |
| `whereIn` / `whereNotNull` / `whereNull` / `whereNotIn` / `whereKey` / `whereKeyNot` | 53 / 21 / 18 / 8 / 38 / 11 | |
| `when` / `whereHas` / `orWhereHas` / `has` / `withCount` / `with` | 51 / 32 / 10 / 24 / 20 / 83 | `models.md` owns `with` and the relation rows |
| `select` / `selectRaw` / `DB::raw` / `whereRaw` / `selectSub` | 38 / 25 / 15 / 8 / 1 | `app/Services/Transit/TransitNetwork.php:136` |
| `join` / `groupBy` / `limit`+`take` / `offset` | 15 / 14 / 53 / 1 | `app/Services/Places/GuideLeaderboard.php:65` |
| `DB::table(...)` | 57 in 13 tables, 3 with a variable table | `app/Services/VotingService.php:286` |
| `update` / `delete` / `insert` / `insertOrIgnore` / `upsert` / `increment` / `decrement` | 120 / 97 / 6 / 4 / 2 / 8 / 1 | `app/Services/FakeNews/FakeNewsStats.php:35` |
| `paginate` (always `LengthAwarePaginator`) | 17 | `app/Services/Hotels/HotelDirectory.php:88` |
| `cursor` / `chunkById` / `lazyById` / `toBase` | 5 / 1 / 1 / 6 | `app/Support/SearchFold.php:101` |
| `DB::statement` (all spatial inserts and updates) | 6 | `app/Services/Transit/TransitRouteComposer.php:261` |
| `getDriverName()` branches | 3 | `app/Services/VotingService.php:282` |
| `whereColumn` / `whereExists` / `whereBetween` / `whereDate` / `orWhereJsonLength` | 4 / 2 / 2 / 2 / 1 | |
| `simplePaginate`, `cursorPaginate`, `union`, `distinct`, `having`, `GROUP_CONCAT`, `RAND()`, `MATCH AGAINST`, Redis | 0 | Do not port what the app does not use |

## 2. Typed columns and dynamic columns

| Case | Write | Source |
|---|---|---|
| Model query, column is a field of the model | `Post::query().filter(Post::votes.ge(10))`. The type of the value is checked when it compiles | docs/models.md#filtering-with-typed-columns |
| Column is not a field (joined table, alias, raw select) | `col("users.deleted_at").is_null()`. Works on model queries too, `filter` takes any `Condition` | db/db/builder.rs:511 |
| `db::table` query | Always `col("name")`. Nothing is checked when it compiles. A wrong name fails when the query runs | docs/database.md#raw-queries |
| User-chosen sort column (`Rule::in(...)`, `SORTS`) | Keep the PHP allow-list check, then `match` to an `Order`: `let order = match sort { "name" => User::name.asc(), "newest" => User::created_at.desc(), _ => User::id.asc() };` or, on `db::table`, `order_by(col(sort).desc())` after the check | docs/queries.md#select-statements (warning) |
| Dynamic column for a write (`increment($column)`) | `increment(column, 1)` takes `&str`. Names are always quoted, so no injection, but keep the PHP check | db/db/builder/execute.rs:1372 |
| Dynamic table (`DB::table($table)`) | `db::table(table)` takes `&str` or `String` | db/db/builder.rs:54 |

## 3. Builder rows

`q` is a `db::Builder` (`db::table("t")`) or a `db::Builder<Model>` (`Model::query()`). Each `filter` call is wrapped in its own parentheses (docs/queries.md#combining-conditions). Operators: `&` is `and`, `|` is `or`, `!` is `not`. Rust gives `&` a higher precedence than `|`, the same as SQL.

| PHP | Laravel Rust | Source |
|---|---|---|
| `where('a', $v)`, `where('a', '>=', $v)` | `filter(col("a").eq(v))`, `.ge(v)`. Ops: `eq ne lt le gt ge` | docs/queries.md#comparing-columns-and-values |
| `where('a', null)` | `filter(col("a").eq(None::<i64>))` writes `is null`, or `is_null()` | same |
| `where('a', 'like', $p)` | `filter(col("a").like(p))` | same |
| `where('a', false)` on a boolean | `filter(col("a").eq(false))` | |
| `where(x)->where(a)->orWhere(b)` at top level | ONE filter with SQL precedence: `.filter(x & a \| b)`. Never put the `orWhere` in its own `filter`, that changes the meaning | docs/queries.md#combining-conditions |
| `where(fn ($w) => $w->where(a)->orWhere(b))` | `.filter(a \| b)` | same |
| `orWhere` with closures, nested | Parenthesize in Rust exactly as the PHP closures nest | |
| `whereIn('a', $ids)` / `whereNotIn` / `orWhereIn` | `col("a").is_in(&ids)` / `is_not_in` / `\| col("a").is_in(..)`. Empty `is_in` matches nothing, empty `is_not_in` matches all, as in PHP | docs/queries.md#lists-and-ranges |
| `whereIn('a', $subquery)` | `col("a").is_in(db::table("x").select(["id"]).filter(..))` | docs/queries.md#subqueries-and-exists |
| `whereNull` / `whereNotNull` / `orWhereNull` | `is_null()` / `is_not_null()` / `\| col("a").is_null()` | |
| `whereBetween('lat', [$a, $b])` | `col("lat").between(a, b)` | docs/queries.md#lists-and-ranges |
| `whereColumn('a', 'b')` | `col("a").eq(col("b"))` | |
| `whereDate('c', $d)` | `col("c").date().eq(d)`, `d: laravel::time::civil::Date` | docs/queries.md#dates |
| `whereKey($id)` / `whereKeyNot` | `Model::id.eq(id)` / `.ne(id)`; `whereKey($ids)` is `is_in` | |
| `whereExists(fn)` / `orWhereNotExists(fn)` | `db::exists(db::table("route_stop").filter(col("route_stop.stop_id").eq(col("stops.id"))))` / `\| !db::exists(..)`. Drop `select(DB::raw(1))`, the result is the same | db/db/builder/expr.rs:290 |
| `whereHas('rel', fn)` / `whereDoesntHave` / `orWhereHas` / `has('rel')` | `has_where(M::rel, cond)` / `doesnt_have_where` / `\| M::rel.exists_where(cond)` / `has(M::rel)` | docs/model-relationships.md#filtering-by-related-rows |
| `whereRaw('x = ?', [$v])` | `filter(db::raw!("x = {v}"))`. See section 4 for the template rules | docs/queries.md#raw-expressions |
| `orWhereJsonLength('permissions', '>', 0)` | `\| col("permissions").json_length().gt(0)` (on a column with no `->` path: UNVERIFIED) | docs/queries.md#json-columns |
| `when($cond, fn ($q) => ...)` | `.when(cond, \|q\| q.filter(..))`. PHP truthiness: `0`, `""`, `"0"`, `[]` are false. Write `!s.is_empty()`, `n != 0` | db/db/builder.rs:717 |
| `when($value, fn ($q, $value) => ...)` | `.when_some(opt, \|q, v\| ..)` only when PHP `null` was the only false case | db/db/builder.rs:729 |
| `select('a', 'b')` / `get(['a', 'b'])` | `db::table("t").select(["a", "b"])`. Model queries have NO `select` (docs/models.md#retrieving-models, note): use `db::table` with a `FromRow` struct | docs/queries.md#select-statements |
| `select('id', DB::raw('ST_AsGeoJSON(g) as geojson'))` | `.select(("id", db::raw!("ST_AsGeoJSON(g)").alias("geojson")))`. A tuple mixes names and expressions (1 to 12 items) | db/db/builder/expr.rs:1877 |
| `selectRaw('place_id, count(*) as c')` | `.select(("place_id", col("*").count().alias("c")))`, or `db::raw!("...")` with `.alias` | docs/queries.md#aggregates |
| `selectRaw('..., sum(case when x >= ? ...)', [$since])` | `let since = ...;` then `db::raw!("... >= {since} ...")` | |
| `selectSub($q, 'n')` / `addSelect` | `.add_select([sub.alias("n")])` | db/db/builder.rs:430 |
| `join('u', 'u.id', '=', 'p.user_id')` / `leftJoin` | `.join("u", col("u.id").eq(col("p.user_id")))` / `.left_join(..)` | db/db/builder.rs:471 |
| `orderBy('a')` / `orderBy('a', 'desc')` / `orderByDesc('a')` | `.order_by("a")` / `.order_by(col("a").desc())` | db/db/builder.rs:532 |
| `orderByRaw("CASE WHEN status = 'x' THEN 0 ELSE 1 END")` | `.order_by(db::raw!("CASE WHEN status = 'x' THEN 0 ELSE 1 END"))`. For DESC chain `.desc()`, never write it in the SQL | docs/queries.md#raw-expressions |
| `latest()` / `latest('c')` / `oldest()` | `.latest("created_at")` (the argument is required) / `.latest(Model::created_at)` / `.oldest(..)` | db/db/builder.rs:551 |
| `inRandomOrder()` | `.order_by(db::random())`: `rand()` on MySQL, `random()` on SQLite | db/db/builder/compile.rs:694 |
| `reorder()` | `.unordered()` | db/db/builder.rs:594 |
| `groupBy('a', 'b')` / `having` | `.group_by(["a", "b"])` / `.having(col("*").count().gt(1))` | db/db/builder.rs:517 |
| `limit($n)`, `take($n)` / `offset($n)` | `.limit(n)` / `.offset(n)`. Both take `u64`; cast with `u64::try_from` | db/db/builder.rs:600 |
| `get()` | `.get().await?` on a model; `.get::<Row>().await?` on `db::table` with `#[derive(db::FromRow)] struct Row` | db/db/builder/execute.rs:145 |
| `first()` / `firstOrFail()` | `.first().await?` gives `Option` / `.first_or_fail().await?` (model, 404). On `db::table`: `.first::<Row>().await?.or_abort(404)?` | db/model/query.rs:341 |
| `find($id)` / `findOrFail` | `Model::find(id)` / `Model::find_or_fail(id)`. `db::table(..).find::<Row>(id)` uses the `id` column | db/db/builder/execute.rs:176 |
| `value('c')` | `.value::<T>("c").await?` gives `Option<T>`; `None` for no row and for NULL | db/db/builder/execute.rs:225 |
| `pluck('c')` | `.pluck::<T>("c").await?`; use `Option<T>` for a nullable column | db/db/builder/execute.rs:256 |
| `pluck('v', 'k')` | NO EQUIVALENT. `.select(["k", "v"]).get::<(K, V)>().await?` then collect: `HashMap` for lookups, `serde_json::Map` or `Vec<(K, V)>` when the order reaches the output | docs/queries.md#retrieving-rows |
| `->get()->keyBy('k')` | `get` then `.into_iter().map(\|r\| (r.k.clone(), r)).collect::<HashMap<_, _>>()` | |
| `count()` / `exists()` / `doesntExist()` | `.count().await?` is `u64` (cast before `i64` math) / `.exists().await?` / `!q.exists().await?` | db/db/builder/execute.rs:343, 360 |
| `max('c')` / `min` / `sum` / `avg` | `.max::<i64>("c").await?` is `Option`; PHP `(int) null` is `.unwrap_or(0)`. `avg` returns `Option<f64>` | db/db/builder/execute.rs:371 to 421 |
| `cursor()` | model: `Model::query().cursor()`; table: `.cursor::<Row>()`; loop `while let Some(r) = s.try_next().await?` | db/model/query.rs:526 |
| `chunkById(500, fn)` / `lazyById(200)` | `.chunk_by_id::<Row>(500, "id")` / model `.lazy_by_id(200)`. The query must select the key | docs/queries.md#chunking-and-streaming |
| `toBase()` | `db::table("t")` plus the model's global filters written out (soft deletes: `col("deleted_at").is_null()`) | |
| `insert([...])` | `.insert(values! { a: x, b: y }).await?`; many rows: a `Vec<Values>` | docs/queries.md#inserts |
| `insertGetId([...])` | `.insert_get_id(values! {..}, "id").await?` (the key name is required) | db/db/builder/execute.rs:843 |
| `insertOrIgnore` | `.insert_or_ignore(values! {..}).await?` | db/db/builder/execute.rs:705 |
| `upsert($rows, $unique, $update)` | `.upsert(rows, ["k1", "k2"], ["c"])`; computed: `values! { votes: col("daily_scores.votes") + db::excluded("votes") }` | docs/queries.md#upserts |
| `updateOrInsert($attrs, $values)` | `.update_or_insert(values! {..}, values! {..})` | db/db/builder/execute.rs:879 |
| `update([...])` | table: `.update(values! {..})`; model: `.update_values(values! {..})` (sets `updated_at`, as Eloquent does) | db/model/update.rs:582 |
| `increment('c')` / `decrement('c', 2)` | `.increment("c", 1)` (amount required) / `.decrement("c", 2)`. Model: `increment(Model::c, 1)` | db/db/builder/execute.rs:1372 |
| `delete()` | `.delete().await?` returns the row count | db/db/builder/execute.rs:1391 |
| `lockForUpdate()` | `.lock_for_update()`; left out on SQLite | db/db/builder.rs:620 |
| `DB::connection('x')->table(..)` | `db::table("t").connection("x")` | docs/queries.md#connections-and-transactions |
| `union` / `distinct` (unused) | `db::union([a, b])` / `.distinct()` | db/db/builder.rs:93, 455 |

## 4. `db::query!` and `db::raw!` (raw SQL)

| Topic | Rule | Source |
|---|---|---|
| Shape | `db::query!("SELECT ... WHERE id = {id}")`. With a connection or transaction: `db::query!(tx, "...")` | dbm/query.rs:13 to 19 |
| Captures | `{name}` or `{a.b.c}` only. No method calls, indexing or arithmetic: compute into a `let` first | dbm/query.rs:279 to 330 |
| Lists | `{...ids}` binds one parameter per item. An empty list fails the query, so check first | docs/database.md#captured-bindings |
| Row expansion | `INSERT INTO t (a, b) VALUES {...rows(a, b)}`. Fields are field paths or tuple indexes. Only in `query!`, not in `raw!` | dbm/query.rs:134, docs/database.md#bulk-row-expansion |
| Forbidden | `?` anywhere outside quotes (also JSON `?` operators), `$1`, a capture inside quotes or comments. `#` starts a comment unless `#>` or `#-` follows | dbm/query.rs:195 to 221 |
| Literal braces | `{{` and `}}` | dbm/query.rs:164 |
| Run it | `select()` gives `Vec<AnyRow>`, `select_one()` gives `Option<AnyRow>`, `select_as::<T>()`, `select_one_as::<T>()`, `scalar::<T>()`, `cursor_as::<T>()`, `insert()`, `update()` and `delete()` give counts, `statement()` for DDL and `DB::statement`. There is NO `select_all` and NO `execute` | db/db/neutral/query.rs:242 to 576 |
| Read a column | `row.try_get::<String>("name")?` | docs/database.md#running-a-select-query |
| Map to a struct | `#[derive(db::FromRow)]`; fields map by name, extra columns are ignored, `#[db(rename = "..")]`, `#[db(json)]` | docs/database.md#mapping-rows-to-structs |
| New id | Prefer `db::table(t).insert_get_id(values! {..}, "id")`, it works on both drivers. Raw `insert_returning_id()` needs `RETURNING id` on SQLite and must NOT have it on MySQL | db/db/query.rs:597 to 627 |
| RETURNING | MySQL has none. Do not use `*_returning*` in code that runs on MySQL | docs/database.md#typed-and-bulk-returning-writes |
| `DB::statement($sql, [$a, $b])` | `db::query!("INSERT ... VALUES ({route_id}, ST_GeomFromGeoJSON({geojson}), {now}, {now})").statement().await?` with `let geojson = serde_json::to_string(&line)?; let now = laravel::now();` | |
| Raw value in a builder write | `values! { geometry: db::raw!("ST_GeomFromGeoJSON({geojson})") }`. `Raw` is an `IntoExpr` | db/db/builder/expr.rs:1573 |
| SQL built at run time | `db::raw!(AssertSqlSafe(format!(..)))` only with app-made text, never request input | docs/queries.md#raw-expressions |

## 5. Transactions and locks

| PHP | Laravel Rust | Source |
|---|---|---|
| `DB::transaction(function () use ($x) { ...; return $v; })` | `let v = db::transaction(async \|_\| { ...; Ok(v) }).await?;`. The closure borrows; every query on the default connection joins, with or without `tx` | docs/database.md#transactions |
| Exception inside the closure | Return `Err`; it rolls back. A panic is not a rollback path | db/db.rs:964 |
| `DB::transaction(fn, 3)` (unused) | `db::transaction_with_attempts(3, async \|_\| ..)`, closure must be `Clone` | db/db.rs:1014 |
| Nested `DB::transaction` | Same call; it becomes a savepoint | docs/database.md#transactions |
| `DB::beginTransaction(); try { ... DB::commit(); } catch { DB::rollBack(); throw; }` | Rewrite as `db::transaction(async \|_\| { ... })` with `PORT NOTE: manual transaction folded into db::transaction`. With `db::begin()`, plain queries join only inside `tx.scope(async \|tx\| ..)` | docs/database.md#managing-a-transaction-yourself |
| `->lockForUpdate()->findOrFail($id)` in a transaction | `Model::query().lock_for_update().find_or_fail(id).await?` | db/db/builder.rs:620 |
| `DB::afterCommit(fn)` | `db::after_commit(async move \|\| { ...; Ok(()) }).await?`; runs at once outside a transaction, as in PHP | docs/database.md#after-commit-work-from-business-logic |
| `task::spawn` in a transaction | Fails. Await the work inside, or start it after the commit | docs/database.md#transactions |

## 6. Pagination

| PHP | Laravel Rust | Source |
|---|---|---|
| `Model::query()->...->paginate(20)` | `Model::query()...paginate(20).await?` gives `Paginator<Model>`. The per-page argument is required (PHP default 15) | db/model/query.rs:223 |
| `DB::table()->paginate(20)` | `.paginate::<Row>(20).await?` | db/pagination/query.rs:43 |
| `paginate($n, ['*'], 'page', $page)` | `.paginate(n).page(Some(page)).await?`; `.page(..)` goes BEFORE `.await` | db/pagination/mod.rs:702 |
| `->through(fn)` | `.map(\|m\| presenter.item(m))` | db/pagination/mod.rs:255 |
| `->withQueryString()` / `->appends([..])` | `.with_query_string()` / `.appends([("k", v)])` | db/pagination/mod.rs:311, 333 |
| `currentPage() lastPage() perPage() total() items()` | `current_page() last_page() per_page() total() items()`, all `u64` | db/pagination/mod.rs:265 to 281 |
| `simplePaginate`, `cursorPaginate` (unused) | `simple_paginate`, `cursor_paginate` | docs/pagination.md#cursor-pagination |

How the app sends a page out, and what to write:

| PHP output | Count | Rust |
|---|---|---|
| `Envelope::paginated($page)`: `{data, meta: {pagination: {current_page, last_page, per_page, total}}}` | most API lists | Port `Envelope::paginated` to take `&Paginator<T>`; read the four getters. The framework JSON is not used |
| Hand-built Inertia props `['data' => items, 'current_page', 'last_page', 'total']` | `app/Http/Controllers/PlaceController.php:58` | A `#[derive(Serialize)]` struct with those fields, in that order |
| Paginator passed raw (`Inertia::render(.., ['users' => $users])`) | `app/Http/Controllers/Admin/UsersAdminController.php:52` | `crate::support::pagination::length_aware(&page)?` below. Do NOT pass the `Paginator` itself |

`LengthAwarePaginator::toArray()` against `Paginator<T>` JSON (db/pagination/mod.rs:549 to 586, `links` at 354 to 381):

| Key (same order in both) | PHP | Rust | Same? |
|---|---|---|---|
| `current_page, data, first_page_url, from, last_page, last_page_url, links, next_page_url, path, per_page, prev_page_url, to, total` | yes | yes | Yes, order and types. `from` and `to` are null on an empty page in both |
| `links[]` entry | `{url, label, page, active}`, gap `{url: null, label: "...", active: false}` | same | Yes. Window: 3 on each side, all pages when `last < 14` (mod.rs:385 to 401 matches `UrlWindow`) |
| First and last `links[].label` | `__('pagination.previous')`, `__('pagination.next')`: `&laquo; السابق`, `التالي &raquo;` (`lang/ar/pagination.php`, locale `ar`) | hard-coded `&laquo; Previous`, `Next &raquo;` (mod.rs:358, 375) | NO |
| URL query encoding | `Arr::query`, RFC 3986 | `percent_encoding`, unreserved kept | Yes |
| `page` position with `withQueryString` | `array_merge` keeps `page` where the request had it | `page` always last | Differs only when the request put `page` first |
| `path` | `request()->url()` | request origin + path | UNVERIFIED behind the proxy |
| Page source | `request()->input('page')` (query or body) | query string only | Differs for a POST body `page` |

`SimplePaginator` adds `current_page_url` and drops `last_page`, `last_page_url`, `links`, `total`, the same as PHP `Paginator::toArray()`.

Hand-written serializer for the `NO` row. Proposed file `rust/src/support/pagination.rs` (DECISION NEEDED: location):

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

| Need | Rule | Source |
|---|---|---|
| Detect the driver | `match db::default_connection()?.driver() { Driver::MySql \| Driver::MariaDb => .., Driver::Sqlite => .., Driver::Postgres => unreachable!() }`; in a transaction `tx.driver()`. `use laravel::db::Driver;` | docs/database.md#driver-neutral-connections |
| Upsert increment (`VALUES(col)` vs `excluded.col`) | `db::excluded("votes")`. The builder writes `as excluded` on MySQL 8.0.19+. Delete the PHP driver branch with a PORT NOTE | db/db/builder/compile.rs:627, 1326 |
| Date of a timestamp (`strftime` vs `date()`) | `col("created_at").date()`. Delete the PHP branch with a PORT NOTE (`CompassAdminStats.php:100`) | db/db/builder/compile.rs:759 to 790 |
| Random order | `db::random()` | compile.rs:694 |
| Timestamps on SQLite | Bound as `2026-12-01T10:00:00...+00:00` text, not PHP's `2026-12-01 10:00:00`. Compare with bound `Timestamp` values only, never with string literals. Test fixtures must bind values too | db/db/neutral/temporal.rs:190 |
| LIKE and case | Keep the PHP SQL. MySQL `utf8mb4_unicode_ci` ignores case and accents in `=` and `like`; SQLite `like` ignores ASCII case only and `=` is exact. The `*_fold` columns cover Arabic. `like_case_sensitive` adds `collate utf8mb4_bin` / `glob` | db/db/builder/compile.rs:544 to 563 |
| `LIKE ? ESCAPE '!'` | `db::raw!("name LIKE {like} ESCAPE '!'")` (same SQL). `col("name").contains(q)` is equivalent but writes other SQL | `HotelDirectory.php:77` |
| String length | MySQL `LENGTH` counts bytes, SQLite characters. The app counts in code (`mb_strlen`); keep it there | `GuideLevelService.php:27` |
| JSON paths | `col("opt->key")` compiles per driver | docs/queries.md#json-columns |
| Full text | `db::search` fails on SQLite. Unused | db/db/builder/expr.rs:131 |
| `GROUP_CONCAT` | NO EQUIVALENT helper. Unused | |
| Spatial reads | MySQL only. `ST_AsGeoJSON` returns the MySQL JSON type: decode it as `serde_json::Value` (or `#[db(json)]`), NOT `String`, which fails on MySQL | sqlx-mysql 0.9.1 types/str.rs:25 to 44, db/db/neutral/row.rs:494 |
| Spatial writes | `ST_GeomFromGeoJSON({geojson})` in `db::query!` or a `values!` raw. Never add a geometry field to a `#[model]` or `FromRow` struct: no `Decode` exists for it | db/db/schema/blueprint.rs:397 |
| Spatial on SQLite tests | PHP tests register `ST_AsGeoJSON` with `sqliteCreateFunction` (`tests/Feature/TransitApiTest.php:47`); code checks `driver !== sqlite` (`TransitLines.php:101`). Port the code branch as is. The test shim is DECISION NEEDED | sqlx-sqlite 0.9.1 has no function API, only `collation` and `extension` (options/mod.rs:421, 558) |
| Raw `avg(..)` and `sum(..)` | MySQL returns DECIMAL. Decode as `i64` (whole numbers only) or `laravel::numeric::Decimal`, never `f64` (sqlx rejects DECIMAL for `f64`) | db/db/neutral/row.rs:365, sqlx-mysql types/float.rs:10 |
| Upsert key | MySQL matches on any unique index, SQLite only on `unique_by`. Give the SQLite migration the same unique index | db/db/builder/execute.rs:733 |

## 8. N+1

| Rule | Source |
|---|---|
| Relationships never load lazily. Reading an unloaded relation panics: `Post::comments isn't loaded`. Every PHP `$model->relation` read in a loop needs `.with(..)` on the query or `.load(..)` / `.load_missing(..)` before the loop | docs/model-relationships.md:86, 851 |
| Counts: `withCount` is `with_count`, read with `.count()` on the field | docs/model-relationships.md#counting-related-rows |
| A query inside a loop in PHP stays a query inside a loop (no new behavior). Add `PERF(port): query in loop` | PORTING.md rule 3 |
| `cursor()` cannot eager-load; `chunk_by_id` and `lazy_by_id` can | docs/models.md#chunking-and-streaming |

## 9. Gotchas that break silently

1. A builder and a write future do nothing until `.await`. A missing `.await?` is only a `must_use` warning (db/db/builder.rs:159), and nobody compiles here. Check that every write line ends in `.await?`.
2. Table-level `update` and `delete` fail at run time with `order_by`, `limit`, `offset`, joins or `having`. Filter by `col("id").is_in(subquery)` instead. Model queries wrap the subquery for you (docs/queries.md#updates).
3. `value("geojson")` after `select(db::raw!("... as geojson"))` does not find the alias: the builder re-selects `geojson` as a column. Use `.alias("geojson")` on the raw (db/db/builder/execute.rs:256 to 297).
4. A model query has no `select` and hydrates only model fields (docs/models.md#retrieving-models). For joined or computed columns (`Place::where(..)->join(..)->selectRaw(..)->get()`), use `db::table` and a row struct, and write the model's soft-delete filter by hand. Which columns a model query with a join selects: UNVERIFIED.
5. `filter(None)` is skipped. `filter(Some(cond))` applies. Good for optional filters, wrong when a PHP filter used `0` or `""` as its value.
6. Jobs and events dispatched inside a transaction wait for the commit in Rust (docs/database.md#after-commit-work-from-business-logic). PHP `config/queue.php` has `after_commit => false`. See `services.md`.
7. `count()` is `u64`, `limit` and `offset` take `u64`, model keys are `i64`. Convert with `try_from`, not `as`, where a negative PHP value is possible.
8. On MySQL, `upsert` counts an updated row twice (db/db/builder/execute.rs:714), the same as PHP. Do not use the count as a row count.
9. `insert` of a `Vec<Values>` needs the same columns in every row, and big batches hit the parameter limit (32,766 on SQLite). Chunk with `.chunks(1_000)`.
10. A `db::query!` capture borrows. `{x.y}` works, `{x.y()}` does not compile.

## 10. Worked example

`app/Services/FakeNews/FakeNewsStats.php` (115 lines): transactions, `insertOrIgnore`, `increment` with a dynamic column, `get` with columns, `keyBy`. Target `rust/src/services/fake_news/fake_news_stats.rs`. The class has no state, so it becomes module functions (PORTING.md#names). Formatted with rustfmt.

```rust
//! The fake news game's anonymous counters: how often each claim was answered
//! true or false, and how many rounds ended on each score.

use std::collections::HashMap;

use laravel::db::{self, col, values};
use serde::Serialize;
use serde_json::{Map, Value, json};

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
  // TODO(port): Facts::json is ported in the support unit; confirm that it returns serde_json::Value.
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

  // PORT NOTE: ->keyBy() becomes a HashMap; a later duplicate key wins, as in PHP.
  let claim_rows: HashMap<String, ClaimRow> = db::table("fake_news_claim_stats")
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

  let score_rows: HashMap<i64, ScoreRow> = db::table("fake_news_score_stats")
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
    // TODO(port): use the PHP round() helper from php-to-rust.md once it exists.
    average_score: (total_runs > 0).then(|| (weighted_sum as f64 / total_runs as f64 * 100.0).round() / 100.0),
  })
}

// PORT STATUS
//   source:     app/Services/FakeNews/FakeNewsStats.php (115 lines)
//   confidence: high
//   todos:      2
//   notes:      stateless class ported as module functions; Facts::json signature is assumed
```

Row check for the example: `insert_or_ignore` takes one `Values` (db/db/builder/execute.rs:1289), unsigned columns decode into `i64` (db/db/neutral/row.rs:361), `serde_json::Map` keeps insertion order because `preserve_order` is on (`rust/Cargo.toml`).
