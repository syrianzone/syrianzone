# Appendix: migrations and the schema builder

Read `PORTING.md`, `DECISIONS.md` and `verified.md` 11.1 first. This appendix covers the 111 files in `database/migrations`. Each becomes one file in `rust/database/migrations` with the same stamp and name.

Citation keys: `V` is `verified.md` (code that compiled and passed in CI). `docs/` is the `docs` folder of `laravel-rust-0.1.3`. `db/` is `laravel-rust-database-0.1.3/src/db`. `dbm/` is `laravel-rust-database-macros-0.1.3/src`. `T/` is `laravel-rust-0.1.3/tests`. A row marked UNVERIFIED has no compiler proof: write it as shown and add `TODO(port): unverified <what>` at the use site.

Counts are for `up()` and the private helpers it calls, comments stripped. A number in brackets includes `down()`.

## 1. What the app has

| Fact | Count |
|---|---|
| Migration files, each with `up` and `down` | 111 |
| Pure schema files | 85 (`2026_11_10_000000` also reads `stops` in a MySQL-only branch, section 15) |
| Class A: insert seed rows on a fresh database | 5: `2026_09_05_161133_create_site_settings_table`, `2026_10_04_020000_create_compass_figures_table`, `2026_10_04_040000_create_compass_personas_table`, `2026_11_08_100000_create_promises_tables`, `2026_11_27_120100_import_wildlife_species` |
| Class B: call an Artisan importer, skipped under test | 2: `2026_11_09_130000_seed_promises_research_and_speakers`, `2026_11_19_110000_seed_govt_cvs_research` |
| Class C: backfill or sync rows of a live database | 19, one row each in section 8.3 |
| `Schema::create` / `Schema::table` / `Schema::dropIfExists` | 89 / 57 / 14 |
| `Schema::hasTable` / `Schema::hasColumn` | 17 / 24 |
| Driver checks (`getDriverName`) | 3 in 3 files: `2026_05_26_000000_add_transit_performance_indexes`, `2026_09_06_000001_add_unique_to_ballots`, `2026_11_10_000000_add_query_performance_indexes` [6] |
| `DB::statement` | 4 in `up()`, in 2 files |
| Not used in `up()`: `renameColumn`, `fullText`, `comment`, `charset`, `collation`, `dateTime`, `ulid`, `binary`, `dropIndex`, `double`, `increments`, `foreignIdFor`, `onUpdate`, `DB::raw` in a column | 0 |

## 2. File shape

| Question | Answer | Cite |
|---|---|---|
| Where | `rust/database/migrations/<stamp>_<name>.rs`, the PHP stem. The macro reads every `.rs` file directly in that folder, sorted by stem. Subfolders and dotfiles are skipped. No `mod` line, no `mod.rs`. | `dbm/migrations.rs:71-95`, V 11.1 |
| Registered by | `laravel::db::migrations!("database/migrations")` in `rust/src/app.rs`. `rust/build.rs` already reruns on a change in the folder. | `rust/src/app.rs:10`, `rust/build.rs` |
| Signature | `pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()>` with `use laravel::db::AnyTransaction;`. One top-level function named `migrate`. | V 11.1 |
| Unused `tx` | A migration that does nothing on a fresh database (section 8.3) names it `_tx`. The macro reads the parameter type only. | `dbm/migrations.rs:137-145` |
| The type is matched by name | The macro checks the last path segment (`AnyTransaction`). A type alias fails to compile. Never use `&AnyConnection`: the app needs no migration outside a transaction. | `dbm/migrations.rs:137-152` |
| `up` or `down` in the file | Compile error, also for a private helper named `up` or `down`. | `dbm/migrations.rs:101-115` |
| `Send` | The future is boxed as `Send`. Do not hold an `Rc`, a `RefCell` borrow or a `std::sync::MutexGuard` across an `.await`. | `db/migrations.rs:148` |
| Framework table file | A file that holds only `laravel::cache::tables!();` or `laravel::queue::tables!();` is valid. The macro defines `migrate`. | `dbm/migrations.rs:118-126`, docs/migrations.md#framework-tables |
| Other items in the file | Private `fn`, `const`, `use` are fine. The file is compiled as `mod source` in the app crate, so `crate::...` paths resolve. | `dbm/migrations.rs:36-44` |
| Unused items | CI runs `clippy -D warnings`. A PHP constant that only a dropped loop read is not ported: an unused `const` is a `dead_code` error. | `.github/workflows/rust.yml:123` |
| Order | Name order, as PHP. Equal stamps order by the rest of the name. | `db/migrations.rs:268-275` |
| Tracking | By stem in the `migrations` table (`id`, `migration`, `batch`), the same shape as PHP's. Never rename a ported file. | `db/migrations.rs:182-195` |
| Production runs none of them | The production `migrations` table already lists every PHP stem, and the migrator runs only stems it lacks. A ported file builds test and fresh databases only. A fix for production needs a new forward migration. | `db/migrations.rs:232-241` |
| Where tests run | CI runs every test twice: SQLite in memory, then MySQL 8.4 (`utf8mb4`, `utf8mb4_unicode_ci`). Each test migrates its own database, so every MySQL branch below runs in CI. | `rust/src/testing.rs:8-21`, `.github/workflows/rust.yml:68-87` |
| Probe files | `9999_01_01_00000{1..7}_probe_*.rs`. Do not edit them. `000005` adds `users.role` and `000006` creates `personal_access_tokens`, each only when missing. | `rust/database/migrations/`, V 1 |
| Errors | `?` works on any `std::error::Error` (`serde_json` included). A message error is `laravel::Error::msg(..)`, which takes `impl Into<String>`. | V 11.3, V 11.8, `laravel-rust-core-0.1.3/src/error.rs:114` |
| MySQL | Every DDL statement commits implicitly. A failed migration can leave earlier statements applied. | docs/migrations.md#migration-structure |
| SQLite | Migrations run with foreign key enforcement off. References are checked before commit (`pragma foreign_key_check`). | `db/schema.rs:406-410, 500` |

## 3. Schema calls

| PHP (up count) | Rust | Cite |
|---|---|---|
| `Schema::create('t', function (Blueprint $table) {..})` | `tx.schema().create("t", \|table\| {..}).await?;` | V 11.1 |
| `Schema::table('t', fn..)` | `tx.schema().alter("t", \|table\| {..}).await?;` | V 11.1 |
| `Schema::dropIfExists('t')` (14) | `tx.schema().drop_if_exists("t").await?;` | `db/schema.rs:188` |
| `Schema::drop('t')` (0) | `tx.schema().drop("t").await?;` fails when the table is missing | `db/schema.rs:179` |
| `Schema::hasTable('t')` (17) | `tx.schema().has_table("t").await?` gives `bool` | V 11.1 |
| `Schema::hasColumn('t','c')` (24) | `tx.schema().has_column("t", "c").await?` gives `bool` | V 11.1 |
| `collect(Schema::getIndexes('t'))->contains('name', $n)` (1) | `tx.schema().has_index("t", "name").await?`. A `&str` is the index name, an array is its columns. UNVERIFIED | `db/schema/inspect.rs:198`, `blueprint.rs:1646` |
| `Schema::disableForeignKeyConstraints()` / `enable..` (1 pair, `2025_12_17_183437_create_poll_tables`) | NO EQUIVALENT in a migration: `without_foreign_key_constraints` returns an error on a transaction's schema. Drop both calls and keep the `drop_if_exists` order. Add `PORT NOTE`. | `db/schema.rs:242-252` |

Rules:

1. Every call ends in `.await`. `Change` is `#[must_use]`: without `.await` it is a warning (an error under clippy) and the DDL never runs. `db/schema.rs:309`.
2. Each call consumes the `Schema`. Call `tx.schema()` again for the next one. `db/schema.rs:80, 137`.
3. The closure is a plain `FnOnce(&mut Blueprint)`. It cannot `.await` and cannot use `?`. Compute every guard before the call (section 6).
4. One Rust call per PHP `Schema::` call, in PHP order. Do not merge blocks.
5. The last call is the tail expression without `?` (`.await`), or ends with `.await?;` and then `Ok(())`. V 11.1 shows both.
6. A modifier that does not fit the type (`.use_current()` on a string) fails when the change runs, not at compile time. `blueprint.rs:784-794, 826-828`.
7. An `alter` whose closure adds nothing (a guarded block on the other driver) is probably a no-op. UNVERIFIED.

## 4. Column types

| PHP (up count) | Rust | Notes |
|---|---|---|
| `id()` 52 [56] | `table.id();` | V 11.1 |
| `string('c')` 152, `string('c', N)` 173 | `table.string("c");`, `table.string("c").length(N);` | default 255. Keep `.length(255)` when PHP writes it. V 11.1 |
| `char('c', N)` 6 | `table.char("c").length(N);` | `blueprint.rs:191`. UNVERIFIED |
| `text` 58 [59] | `table.text("c");` | V 11.1 |
| `mediumText` 2, `longText` 6 | `table.medium_text("c");`, `table.long_text("c");` | `blueprint.rs:215, 221`. `long_text` is in the skeleton users file |
| `integer` 37 [40] | `table.integer("c");` | V 11.1 |
| `tinyInteger` 1, `smallInteger` 3, `bigInteger` 1 | `tiny_integer`, `small_integer`, `big_integer` | V 11.1 (`small_integer`), `blueprint.rs:144-161` |
| `unsignedInteger` 23 | `table.integer("c").unsigned();` | no `unsigned_integer`. `unsigned` acts on MySQL only. `blueprint.rs:858` |
| `unsignedBigInteger` 11 | `table.big_integer("c").unsigned();` | V 11.1 |
| `unsignedSmallInteger` 8, `unsignedTinyInteger` 6 | `table.small_integer("c").unsigned();`, `table.tiny_integer("c").unsigned();` | |
| `foreignId('c')` 50 [58] | `table.foreign_id("c");` | V 11.1 |
| `foreignUuid('c')` 19 | `table.foreign_uuid("c");` | `blueprint.rs:376` |
| `uuid('c')` 34 [36] | `table.uuid("c");`, key: `table.uuid("id").primary();` | V 11.1. `char(36)` on MySQL, `varchar` on SQLite |
| `decimal('c', p, s)` 15 | `table.decimal("c", 10, 7);` | `u8` arguments. V 11.1 |
| `float('c')` 4 | `table.float("c");` | both write `float(53)` on MySQL. `blueprint.rs:169`, PHP `Blueprint.php:1122` |
| `year('c')` 1 | `table.year("c");` | `blueprint.rs:338` |
| `boolean` 38 [39] | `table.boolean("c");` | V 11.1 |
| `json` 48 | `table.json("c");` | V 11.1. `text` on SQLite |
| `enum('c', [..])` 6 [8] | `table.enumeration("c", ["a", "b"]);` | V 11.1. Native ENUM on MySQL: UNVERIFIED (V 18) |
| `date` 21 | `table.date("c");` | V 11.1 |
| `timestamp('c')` 32 [34] | `table.timestamp("c");` | V 11.1. `datetime` on MySQL (section 11) |
| `timestamps()` 69 [73] | `table.timestamps();` | V 11.1. Nullable `created_at`, `updated_at` |
| `softDeletes()` 3 | `table.soft_deletes();` | V 11.1. The column only (V 0 trap 10) |
| `rememberToken()` 1 | `table.remember_token();` | skeleton users file |
| `morphs('tokenable')` 1 | `table.morphs("tokenable");` | V 11.1 |
| `geometry('c')` 1, `geometry('c', 'point')` 2, `geometry('c', 'polygon')` 1 | `table.geometry("c");` | no subtype argument. Section 7. `blueprint.rs:397` |

## 5. Column modifiers, indexes, foreign keys

| PHP (up count) | Rust | Notes |
|---|---|---|
| `->nullable()` 329 | `.nullable()` | before `.references(..)` (V 11.1) |
| `->default(v)` 117 (all literals: 41 string, 39 int, 19 true, 18 false) | `.default("s")`, `.default(0)`, `.default(true)` | V 11.1. `default('')` is `.default("")` |
| `->useCurrent()` 3 | `.use_current()` | `blueprint.rs:825`. UNVERIFIED |
| `->after('c')` 49 | `.after("c")` | MySQL only. SQLite ignores it. `blueprint.rs:941`, `compile.rs:696-702`. Do not confuse with `table.after(col, closure)` |
| `->change()` 5 | `.change()` | repeat every modifier the column keeps. SQLite rebuilds the table. `blueprint.rs:1029`. UNVERIFIED |
| `->index()` 78 | `.index()` | name `{table}_{col}_index`. V 11.1 |
| `->unique()` 38 | `.unique()` | V 11.1. `foreign_id("user_id").unique().references("users")` is fine: `unique` returns the column |
| `->primary()` 32 | `.primary()` | V 11.1 |
| `$table->index('c')` / `index([..])` 39 | `table.index("c");` / `table.index(["a", "b"]);` | V 11.1 |
| `$table->unique([..])` 11 | `table.unique(["a", "b"]);` | V 11.1 |
| `$table->primary([..])` 5 | `table.primary(["a", "b"]);` | V 11.1 |
| Named: `index(c, 'name')` 18, `unique([..], 'name')` 1 | `table.index(["a", "b"]).name("name");`. A single PHP string stays a string: `table.index("created_at").name("..");` | `blueprint.rs:1231`. UNVERIFIED |
| `->constrained()` 23, `->constrained('t')` 39 | `.references("t")`, with the table always written out | V 11.1. Inferred tables here: `contributor_id` `contributors`, `candidate_group_id` `candidate_groups`, `poll_id` `polls`, `user_id` `users`, `place_id` `places`, `playlist_id` `playlists`, `song_id` `songs` |
| `->cascadeOnDelete()` 40, `->onDelete('cascade')` 16 | `.cascade_on_delete()` | V 11.1 |
| `->nullOnDelete()` 37, `->onDelete('set null')` 1 | `.null_on_delete()` | V 11.1 |
| `->restrictOnDelete()` 1 | `.restrict_on_delete()` | `blueprint.rs:1495` |
| `$table->foreign('c')->references('id')->on('t')->onDelete('cascade')` 35 (`references('id')` in all 39) | `table.foreign("c").references("t", ["id"]).cascade_on_delete();` | table first, then columns. `blueprint.rs:512, 1309`. UNVERIFIED |
| `->spatialIndex('c')` 2 | `table.spatial_index("c");` inside the PHP driver guard | fails on SQLite. `compile.rs:572` |
| `->dropForeign(['c'])` 2, `->dropUnique('name')` 1, `->dropColumn([..])` 1 | `table.drop_foreign(["c"]);`, `table.drop_unique("name");`, `table.drop_column(["a", "b"]);` | drop index forms: a string is the name, an array is the columns. `drop_column` always takes columns. `blueprint.rs:555, 633, 660`. UNVERIFIED |
| `dropIndex`, `dropSpatialIndex`, `dropConstrainedForeignId`, `renameColumn` | only in `down()`. Not ported | section 9 |

Default index and foreign key names are `{table}_{columns}_{kind}`, lowercase, `-` and `.` become `_`. Kinds: `index`, `unique`, `primary`, `spatialindex`, `foreign`. PHP uses the same rule. `blueprint.rs:697-701, 1203-1213`.

## 6. Guards inside `Schema::table`

PHP calls `Schema::hasColumn` inside the closure (for example `2026_05_10_000000_add_archive_fields_to_candidates_table`, `2026_11_22_100000_add_guide_fields_to_gov_apps_table`). Rust cannot. Read each flag first, then branch inside the closure. The flags are plain `bool`s, so the closure may read them.

```rust
let has_status = tx.schema().has_column("candidates", "status").await?;
let has_started = tx.schema().has_column("candidates", "term_started_at").await?;
tx.schema()
  .alter("candidates", |table| {
    if !has_status {
      table.enumeration("status", ["active", "archived"]).default("active").after("category");
      table.index("status");
    }
    if !has_started {
      table.date("term_started_at").nullable().after("status");
    }
  })
  .await?;
```

`has_*` returns a future that borrows `tx`. Await it in the same expression. Keep every guard, as PHP has it.

| PHP | Rust |
|---|---|
| `if (! Schema::hasTable('t')) { Schema::create(..); }` | `if !tx.schema().has_table("t").await? { tx.schema().create(..).await?; }` (V 11.1) |
| `if (Schema::hasTable('t')) { return; }` | `if tx.schema().has_table("t").await? { return Ok(()); }` (V 11.1) |
| `if (A && ! B) { Schema::table(..) }` with two checks | `if tx.schema().has_table("t").await? && !tx.schema().has_column("t", "c").await? { .. }`. `&&` keeps PHP's short circuit |

## 7. Raw SQL, driver branches, spatial

| PHP | Rust | Cite |
|---|---|---|
| `Schema::getConnection()->getDriverName()` 2, `DB::getDriverName()` 1 | `tx.driver()` gives `Driver` (`Copy`, `PartialEq`). `use laravel::db::{AnyTransaction, Driver};` | V 11.1 |
| `in_array($d, ['mysql', 'mariadb'])` | `matches!(tx.driver(), Driver::MySql \| Driver::MariaDb)` | V 11.1 |
| `$d === 'mysql'`, `!== 'mysql'` | `tx.driver() == Driver::MySql`, `!=` | `db/neutral.rs:77-87` |
| `DB::statement('..')` with literal SQL | `tx.query("..").statement().await?;` | V 11.1. Runs in CI on MySQL (section 2) |
| SQL built at run time | `tx.query(laravel::db::sqlx::AssertSqlSafe(format!(..))).statement().await?;` (`&str` literals only otherwise) | `T/database_neutral.rs:51` |
| A statement with values | `db::query!(tx, "DELETE FROM t WHERE x = {x}").delete().await?;` `{x}` binds a local variable. `use laravel::db;` | V 11.7, V 11.8, `db/migrations.rs:304` |
| `DB::table('t')->whereRaw(..)->exists()` | `tx.query("SELECT 1 FROM t WHERE .. LIMIT 1").select_one().await?.is_some()` | `db/neutral/query.rs:256`. UNVERIFIED |
| `logger()->warning(..)`, `Log::info(..)`, `info(..)` | `tracing::warn!(..)`, `tracing::info!(..)` | V 14.8 |

Spatial columns (DECISIONS, Database). PHP `geometry('c', 'point')` is a `point` on MySQL. Rust makes `geometry`. Restore the subtype with a MySQL-only `MODIFY` right after the `create`, with a `PORT NOTE`:

```rust
// PORT NOTE: Laravel Rust has no geometry subtype, so MySQL gets PHP's point and polygon by hand.
if tx.driver() == Driver::MySql {
  tx.query("ALTER TABLE cities MODIFY center POINT NOT NULL").statement().await?;
  tx.query("ALTER TABLE cities MODIFY bounds POLYGON NOT NULL").statement().await?;
}
```

It applies to `cities.center` (POINT), `cities.bounds` (POLYGON) and `stops.geometry` (POINT). All three are NOT NULL in PHP. `route_geometries.geometry` stays plain `geometry`, as in PHP.

`spatial_index` fails on SQLite (`compile.rs:572`). Keep the `$isMysql` flag of `2026_05_26_000000_add_transit_performance_indexes` as a `let` above the closures (section 6).

## 8. Data in migrations

### 8.1 Rules for every class

1. Writes and reads take the transaction: `db::query!(tx, "..")` (V 11.8). The framework's own migrator writes its `migrations` row this way inside the same transaction (`db/migrations.rs:304`). `db::table(..)` without `tx` should join the transaction too (docs/migrations.md#migration-structure), but no migration in CI uses it: UNVERIFIED.
2. Read rows into a struct: `#[derive(db::FromRow)] struct Row { id: i64, positions: String }`, then `db::query!(tx, "SELECT id, positions FROM t ORDER BY id").select_as::<Row>().await?` (V 11.7).
3. No `crate::models` import. A model call becomes `db::query!`. The only app code a migration calls is listed in 8.2 and 8.3 (DECISIONS: a migration that calls app code calls the ported function by its mechanical name).
4. JSON columns: write the text of `serde_json::to_string(&value)?`. PHP's `json_encode` escapes `/` (and non-ASCII without `JSON_UNESCAPED_UNICODE`). The decoded values match. A test compares decoded JSON, never the stored text.
5. `now()` is `let now = laravel::now().timestamp();`, bound as `{now}` (docs/database.md#dates-and-timestamps). Binding a `Timestamp` in `db::query!`: UNVERIFIED.

### 8.2 Classes A and B

| File | Port |
|---|---|
| `2026_09_05_161133_create_site_settings_table` (one row), `2026_11_08_100000_create_promises_tables` (`promise_sectors`) | Port the `create`, then one `db::query!(tx, "INSERT INTO t (a, b, created_at, updated_at) VALUES ({a}, {b}, {now}, {now})").insert().await?;` per PHP row, in PHP order. PHP tests read these rows. |
| `2026_10_04_020000_create_compass_figures_table`, `2026_10_04_040000_create_compass_personas_table` | The PHP data file becomes JSON next to it: `database/seeders/data/compass_figures.json` at the checkout root, written once by a script (DECISIONS). Read it with `serde_json::from_str::<Vec<serde_json::Value>>(include_str!("../../../database/seeders/data/compass_figures.json"))?`. The path is relative to the migration file. Loop with `enumerate()` for `sort_order`, insert with `db::query!(tx, ..)`. `include_str!` in this module: UNVERIFIED. |
| `2026_11_27_120100_import_wildlife_species` | `app(WildlifeImporter::class)->importIfEmpty()`. `WildlifeImporter` has a constructor, so it is a `#[singleton]` (DECISIONS). `laravel::resolve::<crate::services::wildlife::wildlife_importer::WildlifeImporter>().await?.import_if_empty().await?;` Read the real signature in the ported file. `laravel::resolve`: UNVERIFIED (docs/container.md:340-354). |
| B: `2026_11_09_130000`, `2026_11_19_110000` | `app()->runningUnitTests()` is `if matches!(laravel::config().app.env, Environment::Testing) { return Ok(()); }` with `use laravel::config::app::Environment;` (docs/configuration.md#determining-the-current-environment). Keep the `is_file` guard of `110000` as `std::path::Path::new(..).is_file()`. Then `TODO(port): Artisan::call('<command>')`: 0.1.3 has no documented way to run a command from code. |

### 8.3 Class C, one row per file

The Rust app migrates fresh databases only (section 2). A live database's rows never reach a ported migration. Rule: port every schema change and every guard in front of one. Drop code that only reads or writes rows that a fresh database lacks, and write one `PORT NOTE: no rows on a fresh database, <what PHP did>`. A guard that always returns on a fresh database (an empty table) ends the port at that point. A file with nothing left is `pub async fn migrate(_tx: &mut AnyTransaction<'_>) -> laravel::Result<()> { Ok(()) }` plus the `PORT NOTE`.

The PHP tests that call `up()` of `2026_09_27_100000`, `2026_11_27_120000_populate`, `2026_11_28_180500` and `2026_11_28_191500` (`CapabilitiesTest`, `GovAppsRichGuidesSeoTest`) need rows that exist before the migration, so they are not ported (DECISIONS, Database). `RoleGrantsMigrationPinsTest` scans PHP source and is not ported (DECISIONS, Tests). No Rust test calls `migrate`.

| File | Rust |
|---|---|
| `2025_12_18_093904_backfill_candidate_groups_data` | no-op. Loops over `Poll::all()` |
| `2026_07_17_000001_reprocess_place_photos` | no-op. Loops over `PlacePhoto` |
| `2026_07_21_130000_add_permissions_to_users_table` | the `alter` (`json("permissions").nullable().after("role")`). Drop the `User::chunk` loop |
| `2026_08_31_120100_backfill_candidate_x_handles`, `2026_08_31_130000_archive_stale_tierlist_candidates` | no-op. The `best-ministers` poll is missing, so PHP returns. Do not port `HANDLES` or `ARCHIVED` (section 2, unused items) |
| `2026_08_31_150000_add_group_key_to_tierlist_social_tables` | the four `alter` calls, then `tx.query("DELETE FROM tierlist_social_states").delete().await?;` (one statement, ported) |
| `2026_09_06_000001_add_unique_to_ballots` | MySQL: the PHP `DELETE b1 ..` through `tx.query`. Other drivers: `DELETE FROM ballots WHERE EXISTS (SELECT 1 FROM ballots b2 WHERE b2.poll_id = ballots.poll_id AND b2.vote_day = ballots.vote_day AND b2.voter_key = ballots.voter_key AND b2.id < ballots.id)` replaces the group-by loop with the same result (`PORT NOTE`). Then the `alter` with the two named indexes |
| `2026_09_26_230000_materialise_role_grants_into_permissions` | the `has_table` check returns `Err(laravel::Error::msg(format!(..)))` with the PHP text. Then create `users_role_grants_backup`. Drop the user read, the loops and the log line. Do not port `catalogue()` or `ROLE_MODULE_PREFIXES` |
| `2026_09_27_090000_backfill_module_role_holders_before_prefix_removal` | `has_table` early return, then create `users_role_prefix_cleanup_backup` (PHP's `$repaired === []` path). Drop the rest |
| `2026_09_27_100000_reduce_roles_to_superadmin_and_user` | `has_table` early return, then create `users_role_normalisation_backup`. Drop the rows, the loop and the log line |
| `2026_10_04_030000_backfill_compass_figure_positions` | port in full. The rows exist after `2026_10_04_020000`. Read with `select_as`, decode with `serde_json`, write back with `db::query!(tx, "UPDATE ..")` only when the value changed. Keep `AXIS_IDS` |
| `2026_11_13_120000_add_search_fold_columns` | the six `alter` calls, then `SearchFold::backfill()` as `crate::support::search_fold::backfill()`, with the signature of the ported file |
| `2026_11_26_120000_add_ilham_hanan_ahmad_to_house_members_2026` | no-op. The roster is empty, so PHP returns |
| `2026_11_27_120000_populate_gov_apps_rich_guides` | the `has_table` and `has_column` guard, then `GovAppsSeeder::applyGuides()` as `crate::seeders::gov_apps_seeder::apply_guides(None)`, with the signature of the ported file |
| `2026_11_28_180500_sync_istijaba_gov_app_guide`, `2026_11_28_191500_upgrade_gov_apps_verified_guides`, `2026_11_28_212000_refine_verified_phonebook_hotlines` | no-op. Each guard checks that a table is empty and returns |
| `2026_11_28_200500_sync_verified_phonebook_entries` | the table guard, the `has_column` check and its `alter` (`string("source_url").length(500).nullable().change()`). The empty `phonebook_categories` guard ends it |
| `2026_11_28_225000_add_notice_to_gov_apps_table` | the guarded `alter` (`json("notice").nullable().after("faqs")`). Drop the `sham` update: `gov_apps` has no rows |

## 9. `down()`

The framework is forward-only: no `down`, no `migrate:rollback`, and a function named `down` fails to compile (`dbm/migrations.rs:101-115`, docs/migrations.md#changing-a-migration-that-has-run). Ignore `down()`. Do not copy it and do not list it in a comment.

## 10. Framework tables

DECISIONS: framework tables use the framework's shape, and `password_reset_tokens` is ported column for column. The skeleton already holds `0001_01_01_000000_create_users_table.rs` (users, sessions), `..._000001_create_cache_table.rs` and `..._000002_create_jobs_table.rs`.

| PHP table (file) | Rust |
|---|---|
| `users` (`0001_01_01_000000`) | the skeleton block equals PHP's. Keep it |
| `password_reset_tokens` (`0001_01_01_000000`) | add a `create` between the `users` and `sessions` calls: `string("email").primary()`, `string("token")`, `timestamp("created_at").nullable()` |
| `sessions` (`0001_01_01_000000`) | keep the skeleton block (`big_integer("user_id")`, `timestamp("last_activity")`). PHP had `foreignId` and `integer` |
| `cache`, `cache_locks` (`0001_01_01_000001`) | `laravel::cache::tables!();` as the skeleton has it |
| `jobs`, `job_batches`, `failed_jobs` (`0001_01_01_000002`) | `laravel::queue::tables!();` as the skeleton has it. It also makes `job_batch_jobs` |
| `personal_access_tokens` (`2025_12_17_165237`) | port column for column. V 11.1 has the same block |
| `migrations` | made by the migrator. Do not port |

The macro tables differ from PHP's (`expiration` and the job times are timestamps, `failed_jobs` has `job_id` and `error`). Production keeps the PHP shape until cutover, which is outside this port (DECISIONS, Not in this port). `dbm/tables.rs:8-97`.

## 11. Time precision

| Rule | Cite |
|---|---|
| `DB_TIME_PRECISION=0` everywhere (DECISIONS). `timestamp`, `timestamps`, `date_time`, `time` columns take the connection's precision. Do not call `.precision(n)`. | `blueprint.rs:286-322`, `rust/src/testing.rs:33` |
| `.use_current()` writes `current_timestamp`, and `current_timestamp(p)` only when `p > 0`. | `compile.rs:1038-1051` |
| Rust writes a MySQL `timestamp` column as `datetime`. PHP wrote `timestamp`. No action in the port. | `blueprint.rs:292-297` |
| `rust/src/config/database.rs` keeps `.apply_env(env)`, so the variable reaches the `sqlite` connection. | `rust/src/config/database.rs` |

## 12. Squashed schema

No squashed schema (DECISIONS). Do not run `schema:dump`. `database/schema` holds only `.gitkeep` (V 11.1). A dump would also lose the rows of class A (`db/migrations/schema_dump.rs:207-246`).

## 13. Gotchas that break silently

| Trap | What happens | Fix |
|---|---|---|
| Missing `.await` on a schema call | warning (clippy error), no DDL | every call ends in `.await` |
| `Schema::hasColumn` copied into the closure | compile error | section 6 |
| `.nullable()` after `.references(..)` | compile error: `ForeignKeyDefinition` has no `nullable` | `.nullable()` first (V 11.1) |
| `->constrained('t')` copied | compile error: `constrained()` takes no argument | `.references("t")` (V 16) |
| `references('id')->on('t')` copied | `ForeignColumns::references` takes `(table, columns)` | `references("t", ["id"])` |
| `unsigned*` helper names | no such method | `integer(..).unsigned()` |
| `enum` | keyword | `enumeration` |
| `geometry('c', 'point')` | no second argument | section 7 |
| `spatial_index` on SQLite | run-time error | keep the driver guard |
| `without_foreign_key_constraints` in a migration | run-time error on a transaction | drop the toggle |
| `tx.query(format!(..))` | does not compile (`SqlSafeStr`) | `AssertSqlSafe` or `db::query!` with bindings |
| A dropped loop leaves a `const` | `dead_code` error under clippy | do not port the const |
| `after` on SQLite | ignored, column order differs from MySQL. Harmless | |
| Column order of `create` | follows the call order | keep PHP's order, `timestamps()` included |
| MySQL charset | Rust sets none. The database default applies: `utf8mb4_unicode_ci` in production and CI (DECISIONS) | never call `table.charset(..)` or `table.collation(..)` |
| Stored JSON text | differs from PHP's | decode before comparing |

## 14. Port rule for one migration file

1. Create `rust/database/migrations/<same stem>.rs`. Read the PHP `up()` and the private helpers it calls. Ignore `down()`.
2. Classify the file with section 1. For classes A, B and C follow section 8.
3. Start with `use laravel::db::AnyTransaction;`. Add `Driver` and `db` only when used.
4. Write `pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()>`. A PHP private helper becomes a private `async fn` that takes `tx: &mut AnyTransaction<'_>`, called as `helper(tx).await?`.
5. One PHP `Schema::` call becomes one `tx.schema().<op>(..).await`. Keep the call order, column order and chain order.
6. Translate types and modifiers with sections 4 and 5. Write the table name in every `.references(..)`.
7. Move every `Schema::has*` and every driver check out of the closure into a `let` above it.
8. Replace `DB::statement` with `tx.query(..).statement().await?`. Keep driver conditions exactly (`'mysql'` alone is `Driver::MySql`).
9. Keep the PHP comments that say why. Drop comments that only restate the code.
10. End with the PORT STATUS trailer of `PORTING.md`. `todos` is the count of `TODO(port)`. The fixer adds `review:`.
11. Run `rustfmt` from `PORTING.md`. Do not run cargo.

## 15. Worked example

Source: `database/migrations/2026_11_10_000000_add_query_performance_indexes.php` (139 lines): named composite indexes, a private helper, a MySQL-only raw block, a `getIndexes` check, a row probe and a log line. `down()` is dropped. This file runs on MySQL in CI (section 2). Checked with `rustfmt --check`.

```rust
use laravel::db::{AnyTransaction, Driver};

// Indexes for the read paths that were scanning or filesorting, each named after the query it serves. Measured against
// MySQL 8.4; see the notes per index.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  // The places list: approved, newest first, or most saved first. Only (status, category) existed, so both orderings
  // sorted every approved place to return twenty.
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

  // The route history list (newest first) and one route's history. route_id has no foreign key, so it had no index at
  // all.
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

  // The compass statistics count the anonymous, consented runs on every rebuild to check their running tally. This
  // answers it from the index alone instead of reading every anonymous row.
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

/// MySQL ignores a spatial index on a column that has no SRID attribute, so the index added in 2026_05_26 was never
/// used. Stops are always written with ST_GeomFromGeoJSON (SRID 4326); declaring that on the column is what lets "stops
/// near me" use the index.
///
/// MySQL only: MariaDB spells this differently and SQLite has no spatial types. Skipped, loudly, if any stored point
/// is not SRID 4326, because the ALTER would fail and take the deploy with it.
async fn give_stops_a_spatial_reference(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  if tx.driver() != Driver::MySql {
    return Ok(());
  }

  // TODO(port): unverified, select_one() on a raw query inside a migration.
  let off_srid = tx
    .query("SELECT 1 FROM stops WHERE ST_SRID(geometry) <> 4326 LIMIT 1")
    .select_one()
    .await?;
  if off_srid.is_some() {
    tracing::warn!("stops.geometry holds points that are not SRID 4326; spatial index left unusable.");
    return Ok(());
  }

  // TODO(port): unverified, has_index with an index name.
  let has_index = tx.schema().has_index("stops", "stops_geometry_spatialindex").await?;

  if has_index {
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
//   todos:      2
//   notes:      down() dropped. getIndexes()->contains('name') is has_index. PHP checks 'mysql' only, so Driver::MySql only.
```

## 16. Decisions applied and gaps

| Topic | Decision (DECISIONS.md) | What the file does |
|---|---|---|
| Squashed schema | none | section 12 |
| Geometry subtypes | raw `ALTER` in a MySQL-only branch after the create | section 7 |
| Compass data files | JSON next to the PHP files, written once by a script | 8.2 |
| App code in a migration | call the ported function by its mechanical name | 8.2, 8.3 |
| Tests that call `up()` | not ported when they need the state before the migration | 8.3 |
| Framework tables | framework shape, `password_reset_tokens` ported | section 10 |
| Charset | none in a migration; the database is `utf8mb4_unicode_ci` | section 13 |

Gaps in Laravel Rust 0.1.3 that this app meets: no geometry subtype or SRID argument; no foreign key toggle inside a migration; no documented way to run a console command from code (class B); no way for a test to call `migrate`; the framework's cache, queue and session tables differ from PHP's.

Crates: none new. `serde_json` and `tracing` are already in `Cargo.toml`.
