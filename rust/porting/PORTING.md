# Laravel PHP to Laravel Rust porting guide

You translate one unit of the Syrian Zone PHP app (Laravel 13, PHP 8.4) to Laravel Rust 0.1.3. Read this file in full before you write code. Then read the appendices that your unit names.

A port is a translation. It is not a rewrite. Keep the same structure, the same names, the same control flow, and the same order of fields. Reviewers read the PHP file and the Rust file side by side.

## Ground rules

1. **Never guess a Laravel Rust API.** Laravel Rust is not Laravel PHP with Rust syntax, and it is not Axum. Take each API from a source in the list below. If you cannot find it, write `TODO(port): <reason>` and continue.

   The sources, in order of authority. A source higher in the list wins:

   1. `verified.md`: code that compiled and passed in CI on 0.1.3, with the observed bodies and statuses.
   2. Ported code under `rust/src` of an earlier wave. It compiles. Read the real signature of each function you call.
   3. `DECISIONS.md`: the choices of this port.
   4. The appendices. They are research. A row can be wrong.
   5. The framework docs and the 0.1.3 source.
2. **Flag over guess.** A flag is a work item. Wrong code that looks right is the worst result.
   - `TODO(port): <reason>` marks code you could not translate with confidence.
   - `PERF(port): <source idiom>` marks a performance idiom that you ported to the plain form.
   - `PORT NOTE: <why>` marks a deliberate change of structure.
3. **No new behavior.** Do not fix bugs, rename things, add validation, or remove code that looks unused. If the PHP code looks wrong, port it as it is and add `PORT NOTE: source looks wrong, <what>`.
4. **Same wire format.** A JSON response has the same keys, in the same order, with the same types and the same `null` handling as the PHP response. Status codes, headers, redirects, and error bodies are the same. Use a struct with `#[derive(Serialize)]` and declare the fields in the PHP array's key order. `serde_json` has `preserve_order` on, so a `json!` map also keeps insertion order.
5. **Same database.** The Rust migrations create the same tables, columns, indexes, and defaults as the PHP migrations. Production runs MySQL 8.4. The tests run SQLite. Timestamps have a precision of 0 (`DB_TIME_PRECISION=0`), the same as the PHP app.
6. **Do not compile on the worker.** Do not run `cargo build`, `cargo check`, `cargo test`, or `cargo clippy`. The worker has a defective cooler. GitHub Actions is the compiler. Format and syntax-check your files with the command in [Tools](#tools).
7. **Stay in your unit.** Write only the target files of your unit. If you need a change in another file (a `mod` line, a route, a dependency in `Cargo.toml`), record it in your report. Do not make it.
8. **Git.** Do not commit, branch, stash, or push. The coordinator commits.
9. **Style.** `rustfmt` sets the layout (2 spaces, 150 columns). Comments say why, not what. Do not use em dashes or en dashes anywhere. Arabic strings stay byte for byte as they are in the PHP source.

## Where things are

| Thing | Path |
|---|---|
| PHP source (the checkout root) | `app/`, `routes/`, `config/`, `database/`, `resources/views/`, `tests/`, `bootstrap/app.php` |
| Rust target | `rust/` |
| Framework docs for 0.1.3 | the `docs/` folder of the `laravel-rust` crate. Start at `documentation.md`. |
| Framework source for 0.1.3 | the `laravel-rust*` crates in the cargo registry. `laravel-rust/src/` re-exports the others. |
| Framework agent skills | `rust/.agents/skills/*/SKILL.md` |
| Framework's own tests (the best usage examples) | `laravel-rust/tests/` in the crate |

The coordinator gives you the absolute paths. `rust/.agents/skills/writing-laravel-rust-apps/scripts/docs-path.sh` prints the docs path on a machine with the toolchain.

## File placement

The rule is mechanical. Convert each path segment and file name from `CamelCase` to `snake_case`. Keep acronyms as one word (`XApiClient` becomes `x_api_client`, `SyOfficial` becomes `sy_official`).

| PHP source | Rust target |
|---|---|
| `app/Models/X.php` and `database/factories/XFactory.php` | `rust/src/models/x.rs` (the factory goes in the model file) |
| `app/Models/<Dir>/X.php` | `rust/src/models/<dir>/x.rs` |
| `app/Http/Controllers/<Dirs>/XController.php` | `rust/src/http/handlers/<dirs>/x.rs` (drop the `Controller` suffix) |
| `app/Http/Middleware/X.php` | `rust/src/http/middleware/x.rs` |
| `app/Console/Commands/X.php` | `rust/src/console/x.rs` |
| `app/<Dir>/<Dirs>/X.php` for every other directory (`Services`, `Support`, `Mcp`, `Observers`, `Jobs`, `Events`, `Exceptions`, `Http/Responses`) | `rust/src/<dir>/<dirs>/x.rs` |
| `app/Providers/*.php`, `bootstrap/app.php` | `rust/src/app.rs` and the framework attributes. See appendix `core`. |
| `routes/<name>.php` | `rust/src/routes/<name>.rs` (`api-public-civic.php` becomes `api_public_civic.rs`). `routes/console.php` goes to `rust/src/console/schedule.rs`. |
| `config/<name>.php` (app settings only) | `rust/src/config/<name>.rs` |
| `database/migrations/<stamp>_<name>.php` | `rust/database/migrations/<stamp>_<name>.rs` |
| `database/seeders/X.php` | `rust/database/seeders/x.rs` |
| `resources/views/<name>.blade.php` | `rust/resources/views/<name>.html` |
| `tests/**/XTest.php` | `rust/tests/`. See appendix `testing` for the layout. |

Each directory has a `mod.rs` that declares its files. `modgen.py` writes every `mod.rs` and `src/lib.rs` from the files on disk, so never write or edit one. A generated `mod.rs` has only `pub mod` lines and no re-exports: name each item by its full path, for example `crate::services::places::place_urls::canonical`. Rust skips a file that no `mod` line declares, without a warning.

## Names

- A class becomes a module, or a struct when it holds state. `PromiseController` becomes the module `handlers::promise`, so `PromiseController::index` becomes `handlers::promise::index`.
- A method keeps its name in `snake_case`. `storeVote` becomes `store_vote`. PORT NOTE: the framework skeleton prefers a sub-resource module for each custom verb. The port keeps the PHP names, so a reviewer can match each function.
- A constant keeps its name. A private method stays private (`fn`, not `pub fn`).
- Keep the order of the methods in the file.

## Appendices

Read `verified.md` section 0 and `DECISIONS.md` in full for every unit. Read the other files when your unit touches their topic.

| File | Topic |
|---|---|
| `verified.md` | The cookbook of code that compiled and passed on 0.1.3. It has a line index at the top. Read the sections for your topic. |
| `DECISIONS.md` | The choices of this port, and the shared files that have no PHP source |
| `php-to-rust.md` | PHP language and standard library idioms: arrays, null handling, strings, Arabic text, dates, collections, regex, hashing, JSON |
| `core.md` | Routing, handlers, middleware, requests, responses, errors, URLs, rate limits, service container, config |
| `validation.md` | `$request->validate`, rules, file uploads, error responses |
| `models.md` | Models, casts, relationships, scopes, observers, factories, seeders |
| `queries.md` | Query builder, raw SQL, pagination, transactions, MySQL and SQLite differences, spatial columns |
| `migrations.md` | Schema builder and the migration port rule |
| `auth.md` | Sessions, API tokens, Google login, roles and permissions, gates |
| `inertia.md` | Inertia responses, shared props, the root view, SSR, SEO head tags, Blade to MiniJinja |
| `services.md` | Cache, files and R2, HTTP client, events, broadcasting, jobs, schedule, console commands, logging |
| `testing.md` | Pest to `#[laravel::test]`: layout, helpers, assertions, fakes |
| `mcp.md` | The MCP server, its tools and resources, and the API docs generator |
| `crates.md` | The third-party crates the port may use, and what each one replaces |

## Tools

Format and syntax-check a file. This parses the file and fails on a syntax error. It does not type-check.

```sh
docker run --rm --network=none -u "$(id -u):$(id -g)" -v "$PWD/rust":/w -w /w sz-rust-tools \
  rustfmt --edition 2024 --config-path /w/rustfmt.toml src/models/promise.rs
```

Run it on every file you write. A file that `rustfmt` cannot parse is not done.

## Output format

End every ported file with this trailer comment:

```rust
// PORT STATUS
//   source:     app/Models/Promise.php (212 lines)
//   confidence: high | medium | low
//   todos:      <count of TODO(port) markers>
//   notes:      <one line: what the compile phase must know>
//   review:     <F> fixed, <R> rejected
```

The fixer adds the `review:` line after the two blind reviews. A file without it is not reviewed yet. A view carries the same lines in a `{# ... #}` comment.

- `high`: the file should compile with only mechanical fixes.
- `medium`: the logic is right, but types or imports need work.
- `low`: the logic is probably wrong. The compile phase reads the PHP source again.

Write the target file once, complete. A file that exists counts as done, so a half-written file hides work.
