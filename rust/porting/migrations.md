# Appendix: migrations and the schema builder

Read `PORTING.md` first. This appendix covers the 111 files in `database/migrations`. Each becomes one file in `rust/database/migrations` with the same stamp and name.

Citation keys: `docs/` is the `docs` folder of `laravel-rust-0.1.3`. `fw/` is `laravel-rust-0.1.3/src`. `db/` is `laravel-rust-database-0.1.3/src/db`. `dbm/` is `laravel-rust-database-macros-0.1.3/src`. `T/` is `laravel-rust-0.1.3/tests`. A row marked UNVERIFIED has no proof in the docs or the source.

Counts are for `up()` only, comments stripped. A number in brackets includes `down()`.

## 1. What the app has

| Fact | Count |
|---|---|
| Migration files, each with `up` and `down` | 111 |
| Pure schema files | 85 |
| Files that insert seed rows on a fresh database (class A) | 5: `2026_09_05_161133_create_site_settings_table`, `2026_10_04_020000_create_compass_figures_table`, `2026_10_04_040000_create_compass_personas_table`, `2026_11_08_100000_create_promises_tables`, `2026_11_27_120100_import_wildlife_species` |
| Files that call an Artisan importer, skipped under test (class B) | 2: `2026_11_09_130000_seed_promises_research_and_speakers`, `2026_11_19_110000_seed_govt_cvs_research` |
| Files that backfill or sync rows that exist only in a live database (class C) | 19: `2025_12_18_093904`, `2026_07_17_000001`, `2026_07_21_130000`, `2026_08_31_120100`, `2026_08_31_130000`, `2026_08_31_150000`, `2026_09_06_000001`, `2026_09_26_230000`, `2026_09_27_090000`, `2026_09_27_100000`, `2026_10_04_030000`, `2026_11_13_120000`, `2026_11_26_120000`, `2026_11_27_120000_populate`, `2026_11_28_180500`, `2026_11_28_191500`, `2026_11_28_200500`, `2026_11_28_212000`, `2026_11_28_225000` |
| `Schema::create` / `Schema::table` / `Schema::dropIfExists` | 89 / 57 / 14 |
| `Schema::hasTable` / `Schema::hasColumn` | 17 / 24 |
| Driver checks (`getDriverName`) | 3 in 3 files: `2026_05_26_000000_add_transit_performance_indexes`, `2026_09_06_000001_add_unique_to_ballots`, `2026_11_10_000000_add_query_performance_indexes` [6 in 3 files] |
| `DB::statement` | 4 in `up()`, in 2 files |
| `DB::table`, Eloquent, `Artisan::call`, seeders called from `up()` | 26 files (classes A, B, C) |
| Not used: `renameColumn`, `fullText`, `comment`, `charset`, `collation`, `dateTime`, `ulid`, `binary`, `dropIndex` in `up()` | 0 |

## 2. File shape

| Question | Answer | Cite |
|---|---|---|
| Where | `rust/database/migrations/<stamp>_<name>.rs`, same name as the PHP file. The macro embeds every `.rs` file directly in that folder, sorted by file stem. Subfolders and dotfiles are skipped. | `dbm/migrations.rs:71-95`, docs/migrations.md#registering-migrations |
| Registered by | `.with_migrations(laravel::db::migrations!("database/migrations"))` and `.with_schema(laravel::db::schema!("database/schema"))`. Both already exist in `rust/src/app.rs`. `rust/build.rs` already prints `rerun-if-changed` for both folders. Adding a file needs no `mod` line. | `rust/src/app.rs:10-11`, docs/migrations.md#rebuilding-after-adding-a-migration |
| Signature | `pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()>` with `use laravel::db::AnyTransaction;`. One function, top level, named `migrate`. | `dbm/migrations.rs:117-169` |
| Transaction | `&mut AnyTransaction<'_>` runs the migration and its `migrations` row in one transaction. `&AnyConnection` runs with no transaction and records the row after `Ok`. The app needs no `&AnyConnection` migration. | `dbm/migrations.rs:140-169`, `db/migrations.rs:277-299` |
| The type is matched by name | The macro checks the last path segment (`AnyTransaction`, `AnyConnection`). A type alias fails to compile. | `laravel-rust-macro-support-0.1.3/src/lib.rs:161-173` |
| `up` or `down` in the file | Compile error: `rename up to migrate and delete down`. | `dbm/migrations.rs:105-115` |
| Framework table file | A file that holds only `laravel::cache::tables!();` is valid. The macro defines `migrate`. | `dbm/migrations.rs:97-126`, `dbm/tables.rs:198-204` |
| Other items in the file | Private helper `fn`, `const`, `use` are fine. The file is compiled as `mod source` inside the app crate, so `crate::...` paths resolve. Do not import models or services (section 8). | `dbm/migrations.rs:36-46` |
| `include_str!` | The path is relative to the migration file. Use `include_str!("../seeders/data/x.json")`. UNVERIFIED for `#[path]` modules, but this is the documented rule of `include_str!`. | Rust reference |
| Order | Name order, as PHP. Equal stamps order by the rest of the name (`create_wildlife...` before `populate_gov_apps...`). | `db/migrations.rs:268-275` |
| Tracking | By file stem in the `migrations` table, columns `id`, `migration`, `batch`. Same shape as PHP's table. Never rename a ported file. | `db/migrations.rs:182-195` |
| Production runs none of them | The production `migrations` table already lists every PHP stem, and the migrator runs only stems it lacks. A ported file builds test and fresh databases only. A difference from PHP never reaches production through it, and a fix for production needs a new forward migration. | `db/migrations.rs:232-241, 268-275` |
| Probe files | `9999_01_01_00000{1..6}_probe_*.rs` are skeleton probes. Do not edit or port over them. They sort last and two of them guard on `has_table`/`has_column`. They create `probe_*` tables wherever they run, production included, so the coordinator deletes them before cutover. | `rust/database/migrations/` |
| Errors | `?` works on any `std::error::Error`. A message error is `laravel::Error::msg("...")`. | docs/errors.md |
| MySQL | Every DDL statement commits implicitly. A failed migration can leave earlier statements applied. | docs/migrations.md#migration-structure |
| SQLite | Migrations run with foreign key enforcement off. Every reference is checked before commit (`pragma foreign_key_check`). | `db/schema.rs:406-423, 497-509` |

## 3. Schema calls

| PHP | Rust | Cite |
|---|---|---|
| `Schema::create('t', function (Blueprint $table) {..})` | `tx.schema().create("t", \|table\| {..}).await?;` | `db/schema.rs:137` |
| `Schema::table('t', fn..)` | `tx.schema().alter("t", \|table\| {..}).await?;` | `db/schema.rs:171` |
| `Schema::dropIfExists('t')` (14) | `tx.schema().drop_if_exists("t").await?;` | `db/schema.rs:188` |
| `Schema::drop('t')` (0 in `up`) | `tx.schema().drop("t").await?;` errors if the table is missing | `db/schema.rs:179` |
| `Schema::rename('a','b')` (0) | `tx.schema().rename("a", "b").await?;` | `db/schema.rs:199` |
| `Schema::hasTable('t')` (17) | `tx.schema().has_table("t").await?` returns `bool` | `db/schema/inspect.rs:142` |
| `Schema::hasColumn('t','c')` (24) | `tx.schema().has_column("t", "c").await?` | `db/schema/inspect.rs:179` |
| `collect(Schema::getIndexes('t'))->contains('name', $n)` (1) | `tx.schema().has_index("t", "name").await?` | `db/schema/inspect.rs:198` |
| `Schema::disableForeignKeyConstraints()` (1) | NO EQUIVALENT inside a migration. `without_foreign_key_constraints` returns an error when called on a transaction's schema. Drop the toggle and keep the `drop_if_exists` order (children first, as PHP). | `db/schema.rs:242-252` |
| Inspect SQL without running | `change.to_sql()` instead of `.await` | `db/schema.rs:358` |

Rules:

1. Every call ends in `.await`. `Change` is `#[must_use]`, so a missing `.await` is a warning, and the DDL never runs. `db/schema.rs:309`.
2. Each call consumes the `Schema`. Call `tx.schema()` again for the next one. `db/schema.rs:89-93`.
3. The `Blueprint` closure is a plain `FnOnce(&mut Blueprint)`. It cannot `.await` and cannot use `?`. Compute every guard before the call (section 6).
4. Keep PHP's call order and one Rust call per PHP `Schema::` call. Do not merge blocks.
5. The last call is the tail expression with no `?`, or end with `Ok(())`.
6. A modifier that does not fit the type (`.unsigned()` on a string, `.length()` on text) fails when the change runs, not at compile time. `db/schema/blueprint.rs:785-794`.

## 4. Column types

| PHP (up count) | Rust | Notes |
|---|---|---|
| `id()` 52 [56] | `table.id();` | unsigned big integer, auto increment, primary. `blueprint.rs:109` |
| `string('c')` 152, `string('c', N)` 173 | `table.string("c");`, `table.string("c").length(N);` | default 255. Lengths used: 255 (35), 32 (31), 64 (19), 16 (17), 2048 (13), 24 (11), 500 (7), 200, 160, 100 (6 each), 128 (5), 8, 50, 45 (3 each), 96, 80, 5, 40, 20, 2. Keep `.length(255)` when PHP writes it. `blueprint.rs:197, 882` |
| `char('c', N)` 6 | `table.char("c").length(N);` | `char` defaults to 255. `blueprint.rs:191` |
| `text` 58 [59] | `table.text("c");` | `blueprint.rs:209` |
| `mediumText` 2, `longText` 6 | `table.medium_text("c");`, `table.long_text("c");` | `blueprint.rs:215, 221` |
| `integer` 37 [40] | `table.integer("c");` | |
| `tinyInteger` 1, `smallInteger` 3, `bigInteger` 1 | `tiny_integer`, `small_integer`, `big_integer` | `blueprint.rs:144-161` |
| `unsignedInteger` 23 | `table.integer("c").unsigned();` | unsigned affects MySQL only. `blueprint.rs:858` |
| `unsignedBigInteger` 11 | `table.big_integer("c").unsigned();` | |
| `unsignedSmallInteger` 8 | `table.small_integer("c").unsigned();` | |
| `unsignedTinyInteger` 6 | `table.tiny_integer("c").unsigned();` | |
| `foreignId('c')` 50 [58] | `table.foreign_id("c");` | unsigned big integer. `blueprint.rs:371` |
| `foreignUuid('c')` 19 | `table.foreign_uuid("c");` | `blueprint.rs:376` |
| `uuid('c')` 34 [36] | `table.uuid("c");` | `char(36)` on MySQL, `varchar` on SQLite. `compile.rs:875, 886` |
| `decimal('c', p, s)` 15 | `table.decimal("c", 10, 7);` | `u8` arguments. `blueprint.rs:180` |
| `float('c')` 4 | `table.float("c");` | both write `float(53)` on MySQL. `blueprint.rs:169`, PHP `vendor/laravel/framework/src/Illuminate/Database/Schema/Blueprint.php:1122` |
| `year('c')` 1 | `table.year("c");` | `blueprint.rs:338` |
| `boolean` 38 [39] | `table.boolean("c");` | `tinyint(1)` |
| `json` 48 | `table.json("c");` | `text` on SQLite. No JSON default is used. `blueprint.rs:238` |
| `enum('c', [..])` 6 [8] | `table.enumeration("c", ["a", "b"]);` | method name differs. SQLite is `varchar check (..)`. `blueprint.rs:227`, `compile.rs:895` |
| `date` 21 | `table.date("c");` | |
| `timestamp('c')` 32 [34] | `table.timestamp("c");` | precision comes from the connection (section 11). `blueprint.rs:298` |
| `timestamps()` 69 [73] | `table.timestamps();` | nullable `created_at`, `updated_at`. `blueprint.rs:318` |
| `softDeletes()` 3 | `table.soft_deletes();` | `blueprint.rs:333` |
| `rememberToken()` 1 | `table.remember_token();` | `blueprint.rs:453` |
| `morphs('tokenable')` 1 | `table.morphs("tokenable");` | adds `tokenable_type`, `tokenable_id`, and an index on both. `blueprint.rs:417` |
| `geometry('c')` 1, `geometry('c', 'point')` 2, `geometry('c', 'polygon')` 1 | `table.geometry("c");` | NO EQUIVALENT for the subtype. Rust makes a plain `geometry` column. See section 7. `blueprint.rs:397` |

## 5. Column modifiers, indexes, foreign keys

| PHP (up count) | Rust | Notes |
|---|---|---|
| `->nullable()` 329 | `.nullable()` | `nullable(false)` appears 0 times in `up()` |
| `->default(v)` 117 (41 string, 39 int, 19 true, 18 false) | `.default("s")`, `.default(0)`, `.default(true)` | literals only. `blueprint.rs:819` |
| `->useCurrent()` 3 | `.use_current()` | `blueprint.rs:825` |
| `->after('c')` 49 | `.after("c")` | MySQL only. SQLite and others ignore it. `compile.rs:696-702` |
| `->change()` 5 | `.change()` | repeat every modifier the column keeps. SQLite rebuilds the table. `blueprint.rs:1029`, `docs/schema.md#changing-columns` |
| `->index()` 78 | `.index()` | name `{table}_{col}_index`. `blueprint.rs:996` |
| `->unique()` 38 | `.unique()` | name `{table}_{col}_unique`. `blueprint.rs:990` |
| `->primary()` 32 | `.primary()` | `blueprint.rs:984` |
| `$table->index('c')` / `index([..])` 39 | `table.index("c");` / `table.index(["a", "b"]);` | `blueprint.rs:477` |
| `$table->unique([..])` 11 | `table.unique(["a", "b"]);` | `blueprint.rs:472` |
| `$table->primary([..])` 5 | `table.primary(["a", "b"]);` | `blueprint.rs:466` |
| Named index: `index(c, 'name')` 18, `unique([..], 'name')` 1 (`add_unique_to_ballots`) | `table.index([..]).name("name");`, `table.unique([..]).name("name");` | `IndexDefinition::name`, `blueprint.rs:1231`. The name is the second PHP argument. A single string column stays a string: `table.index("created_at").name(..)`. |
| `->constrained()` 23, `->constrained('t')` 39 | `.references("t")` always, with the table written out | do not use Rust `.constrained()`. It guesses the table with `plural()` (`blueprint.rs:1043`). Inferred tables in this app: `contributor_id` to `contributors`, `candidate_group_id` to `candidate_groups`, `poll_id` to `polls`, `user_id` to `users`, `place_id` to `places`, `playlist_id` to `playlists`, `song_id` to `songs`. |
| `->cascadeOnDelete()` 40, `->onDelete('cascade')` 16 | `.cascade_on_delete()` | `blueprint.rs:1490` |
| `->nullOnDelete()` 37, `->onDelete('set null')` 1 | `.null_on_delete()` | `blueprint.rs:1500` |
| `->restrictOnDelete()` 1 | `.restrict_on_delete()` | `blueprint.rs:1495` |
| `$table->foreign('c')->references('id')->on('t')->onDelete('cascade')` 35 | `table.foreign("c").references("t", ["id"]).cascade_on_delete();` | the argument order flips: table first, then columns. `blueprint.rs:1309` |
| `->spatialIndex('c')` 2 | `table.spatial_index("c");` | errors on SQLite. Keep PHP's driver guard. `compile.rs:572` |
| `->dropForeign(['c'])` 2, `->dropUnique('name')` 1, `->dropColumn([..])` 1, `->dropColumn('c')` 0 | `table.drop_foreign(["c"]);`, `table.drop_unique("name");`, `table.drop_column(["a", "b"]);` | `drop_foreign`, `drop_unique`, `drop_index`: a string is the index name, an array is its columns (conventional name). `drop_column`: a string or an array is always columns. Keep PHP's form. `blueprint.rs:555, 633, 660, 1616-1623` |
| `dropIndex`, `dropSpatialIndex`, `dropSoftDeletes`, `dropConstrainedForeignId`, `renameColumn` | only in `down()` or unused. Shapes if needed: `drop_index`, `drop_spatial_index`, `drop_soft_deletes`, `drop_constrained_foreign_id`, `rename_column(from, to)` | `blueprint.rs:568-682` |
| `->fullText()`, `->comment()`, `->charset()`, `->collation()` | unused. Rust has `.full_text()`, `.comment(..)`, `.charset(..)`, `.collation(..)` | `blueprint.rs:923-1006` |

Index, unique, and foreign key names use `{table}_{columns}_{kind}`, lowercase, `-` and `.` become `_`. PHP uses the same rule, so default names match. `blueprint.rs:697-701`.

## 6. Guards inside `Schema::table`

PHP calls `Schema::hasColumn` inside the closure (24 sites, for example `2026_05_10_000000_add_archive_fields_to_candidates_table`, `2026_11_22_100000_add_guide_fields_to_gov_apps_table`). Rust cannot, because the closure is sync. Read each flag first, then branch inside the closure.

```rust
let has_status = tx.schema().has_column("candidates", "status").await?;
let has_started = tx.schema().has_column("candidates", "term_started_at").await?;
// ... one flag per guarded column, in PHP order
tx.schema()
  .alter("candidates", |table| {
    if !has_status {
      table.enumeration("status", ["active", "archived"]).default("active").after("category");
      table.index("status");
    }
    if !has_started {
      table.date("term_started_at").nullable().after("status");
    }
    // ... the other guarded columns
  })
  .await?;
```

`has_*` returns a `BoxFuture` that borrows `tx`. Await it on the same line. Keep the guard even when the table is new, because production may hold hotfixed schema.

`if (! Schema::hasTable('t')) { Schema::create(..) }` stays as `if !tx.schema().has_table("t").await? { tx.schema().create(..).await?; }`. `if (Schema::hasTable('t')) return;` becomes `return Ok(());`.

## 7. Raw SQL, driver branches, spatial

| PHP | Rust | Cite |
|---|---|---|
| `Schema::getConnection()->getDriverName()` 2, `DB::getDriverName()` 1 | `tx.driver()` returns `Driver` (`Copy`, `PartialEq`). `use laravel::db::{AnyTransaction, Driver};` | `db/neutral/transaction.rs:69`, docs/migrations.md#supporting-several-databases |
| `in_array($d, ['mysql', 'mariadb'])` | `matches!(tx.driver(), Driver::MySql \| Driver::MariaDb)` | `db/neutral.rs:77-87` |
| `$d === 'mysql'` (MySQL only) | `tx.driver() == Driver::MySql` | |
| `else` branch for every other driver | `_ =>` or `!=` | |
| `DB::statement('..')` with literal SQL | `tx.query("..").statement().await?;` | `db/neutral/transaction.rs:63`, `T/fixtures/migrations/audits/..create_audits_table.rs` |
| SQL built at run time | `tx.query(laravel::db::sqlx::AssertSqlSafe(format!(..))).statement().await?;` | `T/fixtures/migrations/users/2026_01_01_000000_create_users_table.rs` |
| `DB::statement` with values | `db::query!(tx, "DELETE .. WHERE x = {x}").delete().await?;` (`{name}` binds a variable) | docs/database.md#captured-bindings |
| Several statements in one string | `.unprepared()` | docs/database.md#running-insert-update-and-delete-statements |
| `DB::table('t')->whereRaw(..)->exists()` | `tx.query("SELECT 1 FROM t WHERE .. LIMIT 1").select_one().await?.is_some()` | `db/neutral/query.rs:256` |
| `logger()->warning(..)`, `Log::info(..)`, `info(..)` | `tracing::warn!(..)`, `tracing::info!(..)` (`tracing` is a dependency) | `rust/Cargo.toml` |

Spatial columns. PHP `geometry('c', 'point')` makes a `point` on MySQL. Rust makes `geometry` and has no subtype or SRID argument. Apply the PHP subtype with a MySQL-only raw statement right after the `create`:

```rust
if tx.driver() == Driver::MySql {
  tx.query("ALTER TABLE cities MODIFY center POINT NOT NULL").statement().await?;
  tx.query("ALTER TABLE cities MODIFY bounds POLYGON NOT NULL").statement().await?;
}
```

Apply it to `cities.center` (POINT), `cities.bounds` (POLYGON), and `stops.geometry` (POINT). `route_geometries.geometry` stays a plain `geometry`, as in PHP. DECISION NEEDED D2.

`spatial_index` on SQLite returns an error (`compile.rs:572`). Keep the `$isMysql` guards of `2026_05_26_000000_add_transit_performance_indexes` and compute the flag before the closure:

```rust
let is_mysql = matches!(tx.driver(), Driver::MySql | Driver::MariaDb);
tx.schema().alter("stops", |table| { if is_mysql { table.spatial_index("geometry"); } table.index("city_id"); }).await?;
```

## 8. Data in migrations

Rules for all classes:

1. A migration never imports `crate::models`, `crate::services`, or `crate::support`. A later change to the model must not change an old migration. Use `db::table`, `values!`, or `db::query!`. Exceptions: class B calls a console function, and the test-driven files below call the Rust port of the app class that their PHP `up()` calls.
2. Raw SQL: `db::query!(tx, "..")` (the macro takes the connection or transaction first, `dbm/query.rs:11-29`). Builder: `db::table("t")` has no transaction argument (`db/builder.rs:54`). It runs on the default connection and joins the migration transaction (docs/migrations.md#migration-structure, `db/connection.rs:223-240`). Do not hold a borrow of `tx`, such as an unawaited `has_*` future, across a `db::table` call.
3. Write JSON columns as a `String` made by `serde_json::to_string(&v)?` or `json!(..).to_string()`. PHP `json_encode` escapes `/` and non-ASCII by default, `serde_json` does not. The decoded values match. A test that compares the stored text of a JSON column must decode it first.
4. `now()` becomes `laravel::now().timestamp()` (docs/database.md#dates-and-timestamps).
5. Skip rows you cannot have. The Rust app owns a fresh database, so class C row loops see zero rows.

| Class | Rule | Shape |
|---|---|---|
| A: seed rows (5) | Port the insert. The rows must exist after `migrate`, because PHP tests read them. | `db::table("promise_sectors").insert(rows).await?;` with `rows: Vec<_>` of `values! { id: .., label: .., created_at: now, updated_at: now }`. `docs/queries.md#inserts` |
| A with a PHP data file (`compass_figures.php`, `compass_personas.php`) | Convert the PHP array to JSON once, in `database/seeders/data/`. Read it with `include_str!` and `serde_json::from_str::<Vec<serde_json::Value>>(..)?`. DECISION NEEDED D3. | `include_str!("../seeders/data/compass_figures.json")` |
| A that calls a service (`import_wildlife_species`: `importIfEmpty`) | `TODO(port)`: call the Rust importer when the wildlife unit exists. It runs under test in PHP, so the rows must exist. DECISION NEEDED D4. | |
| B: Artisan importer (2) | Keep the guard. `if matches!(laravel::config().app.env, Environment::Testing) { return Ok(()); }`, then `TODO(port)`: call the console unit's import function. | `use laravel::config::app::Environment;` docs/configuration.md#determining-the-current-environment |
| C: backfill or sync (19) | Port every schema part (column adds, backup tables). Drop the row loop and write `PORT NOTE: no rows on a fresh database`. Keep every `hasTable` guard, early return, and throw as PHP has it. Not for the test-driven files below. | see below |
| C that a PHP test drives (4): `2026_09_27_100000_reduce_roles_to_superadmin_and_user` (`CapabilitiesTest`), `2026_11_27_120000_populate_gov_apps_rich_guides`, `2026_11_28_180500_sync_istijaba_gov_app_guide`, `2026_11_28_191500_upgrade_gov_apps_verified_guides` (all `GovAppsRichGuidesSeoTest`) | Port the row logic in full, because the tests insert rows and then call `up()`. Model calls become `db::table`/`db::query!`. A PHP call to an app class (`PermissionCatalogue::all()`, `GovAppService`) calls its Rust port. Put the logic in a private `async fn` and add `TODO(port): D5` above `migrate`. | |
| C that creates a backup table (`2026_09_26_230000`, `2026_09_27_090000`, `2026_09_27_100000`) | Create the backup table, because the schema must match. Keep the guards: the `hasTable` early return (`100000`, `090000`) and the `RuntimeException` (`230000`) as `return Err(laravel::Error::msg(..))` with the PHP text. Drop the row loop and the `Log::info`, except in `100000` (row above). | `tx.schema().create("users_role_grants_backup", ..)` |
| `2026_09_26_230000` constants | `RoleGrantsMigrationPinsTest` reads the PHP source text of `catalogue()` and `ROLE_MODULE_PREFIXES`, it does not run `up()`. Keep both lists in the Rust file as `const CATALOGUE: &[&str]` and `const ROLE_MODULE_PREFIXES: &[(&str, &str)]`, same order, even though the dropped loop no longer reads them. Add `#[allow(dead_code)]` and `TODO(port): D5`. | |
| C that deletes (`2026_08_31_150000`: `DB::table(..)->delete()`) | Port it. It is one statement. | `tx.query("DELETE FROM tierlist_social_states").delete().await?;` |
| C with a SQL branch (`2026_09_06_000001_add_unique_to_ballots`) | MySQL: same statement through `tx.query`. Other drivers: one `DELETE .. WHERE EXISTS (SELECT 1 FROM ballots b2 WHERE b2.poll_id = ballots.poll_id AND b2.vote_day = ballots.vote_day AND b2.voter_key = ballots.voter_key AND b2.id < ballots.id)` replaces the PHP group-by loop. Same result: the lowest id stays. Add `PORT NOTE`. | |
| C that reads files (`2026_10_04_030000_backfill_compass_figure_positions`) | Port it. The rows exist after `2026_10_04_020000`. Read with `db::query!`, decode with `serde_json`, write back only when the value changes. | |

Tests that run a migration by hand: `CapabilitiesTest` and `GovAppsRichGuidesSeoTest` call `(require database_path('migrations/..php'))->up()` on the 4 files above. `RoleGrantsMigrationPinsTest` regex-scrapes the PHP source of `2026_09_26_230000`. The `migrate` function lives in a private module inside the `migrations!` expansion (`dbm/migrations.rs:38-44`), so a test cannot call it or read its consts. DECISION NEEDED D5.

## 9. `down()`

The framework is forward-only. There is no `down`, no `migrate:rollback`, and a file with `down` fails to compile. `dbm/migrations.rs:105-115`, docs/migrations.md#changing-a-migration-that-has-run.

Port rule: ignore `down()`. Do not copy it and do not add a comment that lists it. Some `down()` bodies use `dropIndex`, `dropSpatialIndex`, and `dropConstrainedForeignId`, which no `up()` needs.

## 10. Framework tables

The skeleton already holds `0001_01_01_000000_create_users_table.rs` (users and sessions), `..._000001_create_cache_table.rs` (macro), and `..._000002_create_jobs_table.rs` (macro).

| PHP table (file) | Rust | Port rule |
|---|---|---|
| `users` | the skeleton `users` block equals PHP's column for column | keep the skeleton `users` block unchanged. Later `alter` migrations add the app columns |
| `password_reset_tokens` (`0001_01_01_000000`) | NO EQUIVALENT. Rust keeps reset tokens in the cache store (docs/passwords.md#preparing-your-application). `config/auth.php:28` names the table, but a grep of `app/` and `routes/` finds no reset flow. | with D6 (a), add a `create` between the `users` and `sessions` calls, PHP order: `string("email").primary()`, `string("token")`, `timestamp("created_at").nullable()`. DECISION NEEDED D6 |
| `sessions` (`0001_01_01_000000`) | the skeleton block equals `laravel::session::table!()` | keep the skeleton block. `user_id` is signed and `last_activity` is a timestamp, PHP has unsigned and integer. `auth.md` D2 may move Rust sessions to another table. `dbm/tables.rs:84-97` |
| `cache`, `cache_locks` (`0001_01_01_000001`) | `laravel::cache::tables!();` | replace with the macro. It has `timestamp expiration` plus an index. `dbm/tables.rs:8-26` |
| `jobs`, `job_batches`, `failed_jobs` (`0001_01_01_000002`) | `laravel::queue::tables!();` | replace with the macro. It adds `job_batch_jobs`. `dbm/tables.rs:29-81` |
| `personal_access_tokens` (`2025_12_17_165237`) | none. Sanctum has no equivalent (`auth.md` section 4). | port column for column: `id`, `morphs("tokenable")`, `text("name")`, `string("token").length(64).unique()`, `text("abilities").nullable()`, `timestamp("last_used_at").nullable()`, `timestamp("expires_at").nullable().index()`, `timestamps()` |
| `notifications` | no PHP migration creates it. The app uses no database notification channel. No Rust table. | nothing |
| `migrations` | the migrator creates it with `increments("id")`, `string("migration")`, `integer("batch")` | do not port. `db/migrations.rs:182-195` |

Differences the macros bring. Tests see the Rust shape. Production keeps the PHP shape, because the stems `0001_01_01_00000{0,1,2}` are already recorded there (section 2). The Rust cache, queue, and session drivers read the Rust shape, so this needs D8 before cutover (`services.md` D1):

| Table | PHP | Rust macro |
|---|---|---|
| `cache`, `cache_locks` | `expiration` integer | `expiration` timestamp, indexed |
| `jobs` | `attempts` tinyint unsigned, `reserved_at`, `available_at`, `created_at` unsigned integers | `attempts` integer default 0, the three are timestamps |
| `failed_jobs` | `uuid`, `connection` text, `queue` text, `exception`, `failed_at` default now | `job_id` (36), `connection`, `queue` strings, `error`, `failed_at` no default, extra index |
| `job_batches` | `name` not null, `failed_job_ids`, `options` nullable medium text, integer times | `name` nullable, no `failed_job_ids`, `options` long text not null, timestamp times |
| `sessions` | `user_id` unsigned, `last_activity` integer | `user_id` signed, `last_activity` timestamp |

## 11. Time precision

| Rule | Cite |
|---|---|
| `DB_TIME_PRECISION=0` sets the precision of the connection. `timestamp`, `timestamps`, `date_time`, `time` columns take it. It is already in `rust/.env.example` and `rust/src/testing.rs`. | docs/database.md#time-precision, `blueprint.rs:298-322` |
| Without the variable the default is 6, so MySQL gets `datetime(6)`. Production `.env` must set it. | docs/database.md#time-precision |
| `.use_current()` writes `current_timestamp`, and `current_timestamp(p)` only when `p > 0`. | `compile.rs:1038-1051` |
| Do not call `.precision(n)` in a migration. The app uses none. | |
| Rust writes MySQL `timestamp` columns as `datetime`. PHP writes `timestamp`. A cutover note, no action in the port. | `blueprint.rs:292-297` |
| `rust/src/config/database.rs` must keep `.apply_env(env)` so the variable reaches the `sqlite` connection. | `laravel-rust-core-0.1.3/src/config/database.rs:90-105`, docs/database.md#defining-more-connections |

## 12. Squashed schema and test speed

| Question | Answer |
|---|---|
| What it is | `laravel schema:dump` writes `database/schema/<connection>-schema.sql`. A new database loads it, then runs migrations that are not recorded in it. `refresh_database` does the same. `docs/migrations.md#squashing-migrations`, `db/migrations/refresh.rs:157-169` |
| What the dump holds | The `.schema` of the database and the rows of the `migrations` table only. It does not hold rows that migrations inserted. `db/migrations/schema_dump.rs:207-246` |
| Consequence | A dump taken after `2026_10_04_020000` loses the compass figures and personas, the homepage popup, the promise sectors, and the wildlife species. PHP tests read those rows. |
| Client | A file-based SQLite test database needs the `sqlite3` binary on `PATH` to load a dump. In-memory SQLite loads the SQL itself. MySQL needs the `mysql` client. `schema_dump.rs:278-287` |
| When the copies rebuild | Every recompile of the crate changes the fingerprint, so every slot rebuilds. `refresh.rs:171-187` |
| MySQL | A dump from SQLite does not suit MySQL. Production keeps running all migrations. |

Rule: do not squash in the first pass. Migrations are the port target, and a reviewer compares them to PHP. After CI shows the real cost of 111 migrations per slot, decide. DECISION NEEDED D1. Do not use `--prune`.

## 13. Gotchas that break silently

| Trap | What happens | Fix |
|---|---|---|
| Missing `.await` on a schema call | warning only, no DDL | every call ends in `.await?` |
| `Schema::hasColumn` copied into the closure | compile error (async in sync closure) | section 6 |
| `.nullable()` after `.references(..)` | compile error. `ForeignKeyDefinition` has no `nullable` | PHP order already puts `nullable` first |
| `references('id')->on('t')` copied as is | `references` takes `(table, columns)` | `references("t", ["id"])` |
| `unsigned*` helper names | no `unsigned_integer` method exists | `integer(..).unsigned()` |
| `enum` method | no `enum` (keyword clash) | `enumeration` |
| `geometry('c', 'point')` | second argument does not exist | section 7 |
| `spatial_index` on SQLite | error at run time | keep the driver guard |
| `drop_foreign` with a name the table lacks, on SQLite | the rebuild fails with an error | PHP-created and Rust-created names are equal, so use the conventional name |
| `without_foreign_key_constraints` in a migration | error: not callable on a transaction | drop the toggle |
| String SQL with `format!` | `tx.query(String)` does not compile | wrap in `AssertSqlSafe` |
| MySQL `statement()` for `ALTER` | works (fixtures prove `CREATE TABLE`). Values need `db::query!` captures, not string concatenation. | |
| `after` ignored on SQLite | column order differs between test and production. Harmless. | |
| Column order of `create` | follows the call order. Keep PHP's order, including `timestamps()` position. | |
| MySQL table charset | PHP tables carry `utf8mb4` and `utf8mb4_unicode_ci` from `config/database.php`. Rust applies none unless `table.charset(..)` and `table.collation(..)` are set. The database default applies (`utf8mb4_0900_ai_ci` on MySQL 8.4, UNVERIFIED here). `compile.rs:122-135`. DECISION NEEDED D7 |
| Seed text of JSON | stored text differs between PHP and Rust | decode before comparing |

## 14. Port rule for one migration file

1. Create `rust/database/migrations/<same stamp and name>.rs`. Read the PHP `up()`. Ignore `down()`.
2. Classify the file with section 1 (pure schema, A, B, C). Apply section 8 for A, B, C. Check the 4 test-driven files and the `2026_09_26_230000` constants row there first.
3. Start with `use laravel::db::AnyTransaction;`. Add `Driver`, `db`, `values` only if used. No model, service, or support imports.
4. Write `pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()>`.
5. One PHP `Schema::` call becomes one `tx.schema().<op>(..).await?;`. Keep order, column order, and chain order.
6. Translate types and modifiers with sections 4 and 5. Write the table name in every `.references(..)`.
7. Move every `Schema::has*` and every driver check out of the closure into a `let` above it (sections 6 and 7).
8. Replace `DB::statement` with `tx.query(..)`. Keep driver conditions exactly (`mysql` alone is `Driver::MySql`).
9. Keep the PHP doc comments that say why. Drop comments that only restate code.
10. End with the PORT STATUS trailer. Set `todos` to the count of `TODO(port)`.
11. Run `rustfmt` from `PORTING.md`. Do not run cargo.

## 15. Worked example

Source: `database/migrations/2026_11_10_000000_add_query_performance_indexes.php` (139 lines). It has named composite indexes, one MySQL-only raw block, a `has_index` guard, a data probe, and a log line. `down()` is dropped. File: `rust/database/migrations/2026_11_10_000000_add_query_performance_indexes.rs`. Formatted with `rustfmt` through `sz-rust-tools`.

```rust
use laravel::db::{AnyTransaction, Driver};

// Indexes for the read paths that were scanning or filesorting, each named after the query it serves.
// Measured against MySQL 8.4 in the PHP app; see the notes per index there.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  // The places list: approved, newest first, or most saved first.
  tx.schema()
    .alter("places", |table| {
      table.index(["status", "created_at"]).name("places_status_created_index");
      table
        .index(["status", "saves_count", "created_at"])
        .name("places_status_saves_created_index");
    })
    .await?;

  // Cover photo of a place (lowest sort) and the ordered gallery.
  tx.schema()
    .alter("place_photos", |table| {
      table.index(["place_id", "sort"]).name("place_photos_place_sort_index");
    })
    .await?;

  // "My saved places", newest save first.
  tx.schema()
    .alter("place_saves", |table| {
      table.index(["user_id", "created_at"]).name("place_saves_user_created_index");
    })
    .await?;

  // The route history list (newest first) and one route's history. route_id has no foreign key.
  tx.schema()
    .alter("transit_route_logs", |table| {
      table.index("created_at").name("transit_route_logs_created_index");
      table.index(["route_id", "created_at"]).name("transit_route_logs_route_created_index");
    })
    .await?;

  // The moderation queue (newest first) and a contributor's own drafts.
  tx.schema()
    .alter("route_drafts", |table| {
      table.index("created_at").name("route_drafts_created_index");
      table.index(["user_id", "created_at"]).name("route_drafts_user_created_index");
    })
    .await?;

  // The compass statistics count the anonymous, consented runs on every rebuild.
  tx.schema()
    .alter("compass_results", |table| {
      table.index(["user_id", "stats_consent"]).name("compass_results_user_consent_index");
    })
    .await?;

  // guesswho:prune deletes rooms by age every day.
  tx.schema()
    .alter("guess_who_games", |table| {
      table.index("updated_at").name("guess_who_games_updated_index");
    })
    .await?;

  give_stops_a_spatial_reference(tx).await
}

/// MySQL ignores a spatial index on a column that has no SRID attribute, so the index added in
/// 2026_05_26 was never used. MySQL only: MariaDB spells this differently and SQLite has no spatial types.
async fn give_stops_a_spatial_reference(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  if tx.driver() != Driver::MySql {
    return Ok(());
  }

  // Skipped, loudly, if any stored point is not SRID 4326, because the ALTER would fail the deploy.
  let off_srid = tx
    .query("SELECT 1 FROM stops WHERE ST_SRID(geometry) <> 4326 LIMIT 1")
    .select_one()
    .await?;
  if off_srid.is_some() {
    tracing::warn!("stops.geometry holds points that are not SRID 4326; spatial index left unusable.");
    return Ok(());
  }

  if tx.schema().has_index("stops", "stops_geometry_spatialindex").await? {
    tx.query("ALTER TABLE stops DROP INDEX stops_geometry_spatialindex").statement().await?;
  }
  tx.query("ALTER TABLE stops MODIFY geometry POINT NOT NULL SRID 4326").statement().await?;
  tx.query("ALTER TABLE stops ADD SPATIAL INDEX stops_geometry_spatialindex (geometry)")
    .statement()
    .await?;

  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_11_10_000000_add_query_performance_indexes.php (139 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped (forward-only). Schema::getIndexes()->contains('name') became has_index. PHP 'mysql' only, so Driver::MySql only.
```

## 16. Decisions and open items

| Id | Decision | Options |
|---|---|---|
| D1 | Squash the schema for tests | (a) no, recommended until CI shows the cost. (b) yes, after moving class A rows into a `seed_once` seeder or into migrations that sort after the dump |
| D2 | MySQL geometry subtypes | (a) raw `MODIFY .. POINT/POLYGON` after `create`, recommended. (b) accept plain `geometry` |
| D3 | PHP data arrays in `database/seeders/data/*.php` | (a) convert to JSON once with `sz-php-cli`, recommended. (b) hand-write Rust consts |
| D4 | Class A and B rows that PHP code creates (wildlife, promises, govt CVs) | (a) the owning unit exposes one function, the migration calls it. (b) inline the rows in the migration |
| D5 | Tests that call a migration's `up()` or read its constants | (a) move the row logic and the two `2026_09_26_230000` lists to `crate::support::migrations::<stem>`, call it from `migrate` and the test. (b) drop those tests |
| D8 | Framework tables in production (section 10) | The macros never run in production (section 2), so production keeps the PHP `cache`, `jobs`, `sessions` shapes. Pick with `services.md` D1 and `auth.md` D2: (a) a new forward migration that drops and recreates them at cutover. (b) new table names for the Rust drivers |
| D6 | `password_reset_tokens` | (a) port for parity, recommended. (b) omit, as the skeleton does |
| D7 | MySQL table charset and collation | (a) create the database with `utf8mb4` and `utf8mb4_unicode_ci`, recommended, no code. (b) add `table.charset(..)` and `table.collation(..)` to every `create` |

Gaps in Laravel Rust 0.1.3 that this app meets: no geometry subtype or SRID argument; no way to call `migrate` from a test; no test-environment flag beyond `config().app.env`; no Sanctum token table; `schema:dump` omits migration data and needs `sqlite3` for file databases; the framework's queue, cache, and session tables differ from PHP's, and a ported framework-table file never runs in production; no per-connection default charset for `create`.

Crates proposed: none. `serde_json` (already in `Cargo.toml`) decodes the seed files and the compass backfill.
