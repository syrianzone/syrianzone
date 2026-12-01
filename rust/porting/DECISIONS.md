# Port decisions

The appendices list open choices. This file settles them. Where an appendix says something else, this file is right.
Each line is one decision. `PORT NOTE` and `TODO(port)` are the markers of `PORTING.md`.

## The rule behind most decisions

The ported Pest suite is the contract. Where a PHP test asserts a behavior, the port has that behavior. Where no test
asserts it and Laravel Rust does something else by default, the port keeps the framework behavior and the unit writes
one `PORT NOTE`. Do not rebuild Laravel PHP inside Laravel Rust.

## Shared files that have no PHP source

The coordinator's foundation units write these files first. Every other unit calls them and does not copy them.

| File | Holds |
|---|---|
| `src/support/php.rs` | PHP-compatible helpers: `trim`, `truthy_str`, `blank_str`, `to_int`, `to_float`, `is_numeric`, `round`, `number_format`, `substr`, `mb_substr`, `mb_strimwidth`, `json_encode` with flags, `hash_equals`, `ascii`, `str_slug`, `parse_date`, `strip_tags`. Golden values come from PHP 8.4. |
| `src/support/eloquent.rs` | `serialize_with` helpers for the JSON of a model: timestamps as `2026-12-01T10:20:30.000000Z`, plain dates, floats that print `36` for 36.0. `uuid_key` for the creating hook of a UUID model. |
| `src/support/pagination.rs` | The JSON of `LengthAwarePaginator` and `Paginator`, key for key. |
| `src/support/validation/strict_query.rs` | `strict_query::<T>(&Request)`: a query string that fails its rules answers 422, as PHP did. |
| `src/support/errors.rs` | `DomainActionException` as one struct with a `kind`. The status comes from the kind. One renderer. |
| `src/support/auth/sanctum.rs`, `src/support/auth/users.rs`, `src/models/personal_access_token.rs` | API tokens in the Sanctum format, and a user provider that does not find a soft-deleted user. |
| `src/http/middleware/when_stateful.rs` | Session, cookie decryption and CSRF on `/api` only for a request from our own pages. See Auth. |
| `src/http/middleware/throttle.rs`, `constrain.rs`, `default_cache_control.rs` | Named limits, `->where()` patterns, and `Cache-Control: no-cache, private` on a response that has none. |
| `src/routes/names.rs` | The table (method, uri, name) of the 315 PHP route names. A script writes it from `php artisan route:list --json`. |
| `tests/<binary>/support.rs` | Shared test helpers. See `testing.md`. |

## Structure and names

- A class with a constructor parameter or a non-static property is a `#[singleton]` struct. Every other class is a module of free functions.
- Exception: a class that a test swaps or mocks is a `#[singleton]` struct, also without state. These are `SquareWebpImageService`, `SafeRemoteImageFetcher`, `TransitRouteComposer`, `TransitCities`, `PromisePreview`, `CardRenderer`, `AgentContext`.
- A middleware is `<file>::handle`, for example `end_banned_session::handle`.
- `routes/console.php` goes to `src/console/schedule.rs`. `modgen.py` writes every `mod.rs`, so nobody edits one.
- A model scope `scopeX` is `scope_x`. An ordered relation has `<relation>_order` on the parent. The other names of `models.md` section "naming contract" stand.
- An input struct is `<Method>Input` (`StoreInput`, `UpdateInput`). It is in the handler file when the PHP rules are in the controller, and in the rules file when PHP has a `*Rules` class. A list item is `<Input><Field>Item`.
- A view keeps its hyphens: `components/project-icon.html`. A ported view ends with a `{# PORT STATUS ... #}` comment.
- The route `name` of PHP stays as a comment at the end of the route line: `// name: places.show`.

## Wire format

- JSON bodies must be equal after parsing, not byte for byte. `/` and Arabic letters are not escaped.
- An integral float prints without `.0`, as PHP did. A model field uses `eloquent::float`. A computed value uses `php::num`.
- A model timestamp prints with six zero digits. Use `eloquent::timestamp`. Never return `Json(model)` for a model with a date unless its date fields carry the helper.
- The user leaves the server only as `AuthPayload` (`auth.md` section 3).
- `Cache-Control: no-cache, private` goes on a response that sets no `Cache-Control`. A handler that set one in PHP writes the same directives, sorted.
- Accepted differences, each with one `PORT NOTE` at most: a relative `Location` from `Redirect::to`, `{"message":"Not Found"}` on a web JSON 404, a JSON 422 in place of a redirect for an Inertia visit to an `/api` path, a typed route parameter that accepts `+5`, the token bucket of the rate limit, the extra `head` prop of an Inertia page, the Inertia asset version (a different hash of the same manifest).

## Validation

- Arabic messages are literals: `.message("..")` on each rule, `label = ".."` on each field, `invalid = ".."` for a wrong type. Copy each text from the catalogue of `validation.md`. Do not build a message helper.
- `Rule::in(Model::CONST)` is `Rule::one_of(CONST)` with the constant of the ported model (`verified.md` 10.6).
- A GET handler whose PHP code validated the query uses `strict_query`. A handler that only read optional values uses `Query<T>`.
- An MCP tool validates with `T::declared_rules().validate(&args)`, then `serde_json::from_value`. The MCP layer maps a decode error to the tool's validation error.
- Bodies and uploads allow 64 MB, and a request has 60 seconds. This matches the production PHP limits.
- Accepted: `Option<T>` takes an explicit `null`, a bool takes `on` and `yes`, the `date` rule takes ISO dates only.

## Database

- MySQL 8.4 only. The URL scheme is `mysql://`. The production database is `utf8mb4` with `utf8mb4_unicode_ci`, so a migration sets no charset.
- `DB_TIME_PRECISION=0` everywhere.
- Framework tables use the framework's own shape: `cache::tables!()`, `queue::tables!()`, and the `sessions` table of the skeleton. `password_reset_tokens` is ported column for column. No squashed schema.
- A MySQL geometry subtype is a raw `ALTER` in a MySQL-only branch after the create.
- PHP code that branches on the SQLite driver keeps the same branch. The PHP tests pass on SQLite, so the branches are enough.
- A migration that calls app code calls the ported function by its mechanical name.
- A test that calls a migration's `up()` checks the migrated test database. If it needs the state before the migration, do not port it. Write `// NOT PORTED: <reason>` in the test file.
- The 16 `HasUuids` models have a `String` key and a creating hook that calls `eloquent::uuid_key`. A route parameter that PHP limited with `whereUuid` is a `Uuid`, and the handler passes `id.to_string()`.
- Soft deletes are hand-written on `User`, `Promise` and `GovApp`: `not_trashed()`, `trashed()`, `trash()`, `restore()`. Every read adds `not_trashed()`. `trash()` dispatches the `Deleted` event.
- A keyless model (`PromiseTag`, `PromiseGovernorate`, `DailyScore`) is a `#[model]` with `#[key]` on one column, used for reads, inserts and query writes.
- All nine observers are `#[listener(at_dispatch)]`: PHP ran them inside the write.
- `Route` and `Stop` lose the Scout trait. Nothing calls `search()`.
- `Question` is ported as it is. Its table is gone, and one command reads it behind a table check.
- `DatabaseSeeder` is `#[seeder(default)]`. A seeder function has the snake_case name of its class.
- A job or an event that PHP dispatched inside a transaction now waits for the commit. Write one `PORT NOTE`.
- A row that PHP read with `get(['a', 'b'])` and only printed is a `db::table` row struct. Code that calls model methods loads the model and writes `PERF(port)`.
- The PHP data files `compass_figures.php` and `compass_personas.php` become JSON files next to them. A script writes them once.

## Auth

- `/api` gets the browser session only for a request from our own pages, as Sanctum did. `WhenStateful<M>` wraps `EncryptCookies`, `StartSession` and `PreventRequestForgery`. It runs the wrapped middleware when `Referer` or `Origin` names a stateful host, and calls `next` when not. A token call writes no session row.
- An API route that reads a user has `Authenticate::via::<SanctumGuard>()`, or the optional-token middleware (`api_user`). `Auth<User>` on a route without a guard answers 500.
- The guard compares token hashes in constant time (`subtle`).
- `Actor::from_request` is async and returns a `Result`.
- The bare module guard (`'transit_admin'` with no capability) is its own middleware type.
- `require_api_token` puts `AgentContext` in the request extensions.
- `GOOGLE_REDIRECT_URI` stays unset: the default equals the PHP route.

## Inertia, views, SEO

- `rust/resources/js`, `rust/resources/data` and `rust/bootstrap/ssr/app.js` are links to the PHP app's files.
- `SeoMeta::remember(record)` keeps the record for the request without a second query. The SEO unit chooses the mechanism and writes it in `inertia.md` before any handler calls it.
- The Sentry meta tags are dropped. The once-prop key is a truncated SHA-256.
- `components/project-icon` is ported: `tests/Feature/SiteModuleCatalogueTest.php` renders it.

## Services

- Features of `laravel-rust`: `database-mysql`, `database-sqlite`, `s3`, `opentelemetry`.
- Errors and traces go out through OTLP. No Sentry crate.
- The R2 asset library lists with `all_files` and slices in memory.
- The Rust app publishes to Reverb. The production WebSocket server is a deployment choice outside this port.
- `backup:run` and `backup:clean` are hand-written and small: `mysqldump` through `process`, gzip, a put to the `r2-backups` disk, the retention loop, the Discord message. `PORT NOTE`: PHP wrote a zip.
- `/api/v1/metrics` prints one info gauge.
- The Hijri label of `/roznama` uses `icu_calendar` and a hand-written table of month names.
- A feed prints `published_at` in UTC.

## Code that needs care

- `regex` has no lookaround and no backreference. The four patterns that use them are rewritten by hand, each with a `PORT NOTE`.
- A PCRE `$` is `\n?\z`. A PCRE class without the `u` flag is ASCII: write `(?-u:\d)`.
- With `preserve_order`, `serde_json::Map::remove` moves the last key into the gap. Use `shift_remove`.
- `config('app.key')` as an HMAC key is the raw text with its `base64:` prefix. Stored hashes depend on it.
- `Str::slug` and `Str::ascii` are `php::str_slug` and `php::ascii`. Stored slugs and URLs depend on the PHP transliteration.

## Tests

- Every Pest file has a Rust port, or a line in `tests-manifest.tsv` with `-` and a reason. The pull request reports the count of both.
- Tests of PHP tooling (Pint, the Scramble export, scans of PHP source, the Dockerfile) are not ported. A test of the OpenAPI contract is ported against the checked-in `docs/reference/openapi.json`, which stays frozen.
- A test that changes `APP_ENV` builds its own application: `app::testing::configure().with_env("APP_ENV", "production").create()`.
- A test that only uses `acting_as` passes on a route that has no guard. Each API route test also sends one guest request and one token request.
- A Mockery mock becomes `app.swap` of the `#[singleton]` named above.
- The MCP wire goldens come from the PHP app: a PHP test writes `rust/tests/fixtures/mcp/*.txt`, and the Rust tests compare byte for byte.
- `rust/tests/api.rs` and `rust/tests/welcome.rs` go away when the first real test binary exists.

## Not in this port

Cutover of the live database and deployment are not part of this pull request. Known facts for that day:
sessions and remember cookies do not carry over (every user signs in once), the `sessions`, `cache` and `jobs`
tables change shape, the MySQL session time zone must be UTC, and `storage/framework/draining` moves under `rust/storage`.
