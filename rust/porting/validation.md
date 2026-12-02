# Appendix: request input and validation

Read `PORTING.md`, `DECISIONS.md` and `verified.md` sections 0, 10, 16, 17 and 18 first. This appendix covers `$request->validate()`, the `*Rules` classes, `ValidationException`, request accessors, uploads, and validation inside services and MCP tools. Where `verified.md` has the complete form, a row names the section and does not repeat the code.

Citations. `V 10.6` is `verified.md` section 10.6: compiled and tested in CI. Every other prefix is read from the 0.1.3 source or docs and is not compiled by us: `docs/` is the `laravel-rust` docs folder, `http/` is `laravel-rust-http-0.1.3/src/`, `macros/` is `laravel-rust-validation-macros-0.1.3/src/`, `laravel/` is `laravel-rust-0.1.3/src/`, `core/` is `laravel-rust-core-0.1.3/src/`, `fwt/` is `laravel-rust-0.1.3/tests/`. A cell marked UNVERIFIED needs `TODO(port): <what to check>` at the use site.

## 1. What the app uses

Measured on the checkout (grep over `app/`; rule counts are string tokens, so they are approximate).

| PHP idiom | Count | Evidence |
|---|---|---|
| `$request->validate($rules, $messages)` | 161 calls in 62 files: 159 in controllers, 2 in the MCP trait. Every call passes a Rules method. No controller has an inline rule array | `app/Http/Controllers/PromisesAdminController.php:95` |
| `*Rules` classes (shared by HTTP and MCP) | 28 files, 5,726 lines, about 290 rule methods and 20 message methods. No class has a constructor or a property | `app/Services/Promises/PromiseRules.php` |
| Rules methods with parameters (an id to ignore, a model, a flag) | 40 | `app/Services/Civic/CivicRules.php:27` |
| Rules methods that a GET route validates | 34 methods, 36 calls. No method serves both a GET and a body route | `app/Services/Hotels/HotelRules.php:16`, section 9.1 |
| Rules methods that merge or reshape other rule arrays (`[...self::a(), ...self::b()]`, `Arr::except`, `array_map`) | about 20 | `app/Services/Civic/CivicRules.php:136` |
| `PartialRules::of()` (MCP partial updates) | 1 helper, 7 calls | `app/Support/Validation/PartialRules.php` |
| MCP `ValidatesToolInput::validated()` | 1 trait, every tool | `app/Mcp/Tools/Concerns/ValidatesToolInput.php` |
| `ValidationException::withMessages` | 22 (20 in services), caught in 3 places | `app/Support/Agents/ApiTokenIssuer.php:61` |
| `Rule::in` / `Rule::unique` / `Rule::notIn` / `Rule::requiredIf` / `Rule::exists` | 79 / 7 / 6 / 5 / 3 | `app/Services/Civic/CivicRules.php:37` |
| Closure rules `function ($attribute, $value, $fail)` | 7 | `app/Services/Account/AccountRules.php:56` |
| A constant or a computed number inside a rule string (`'max:'.self::ORDERS_MAX`) | 35 | `app/Services/GovApps/GovAppRules.php:41` |
| Custom message keys `field.rule` | about 280 | `AccountRules::profileMessages()` |
| Global Arabic catalogue and 250 attribute names | 1 file | `lang/ar/validation.php` (locale `ar`, `config/app.php:16`) |
| FormRequest classes, `Validator::make`, after hooks, `validated()`, `safe()`, `bail`, `confirmed`, `Password::`, `Rule::when` | 0 | not ported, not documented here |

## 2. The port shape (read this before any row)

| PHP | Rust | Source |
|---|---|---|
| A Rules class `App\Services\X\XRules` | The module `rust/src/services/x/x_rules.rs`. No struct for the class: it has no state (DECISIONS.md). Other units name its items by the full path, `crate::services::x::x_rules::FooBarInput` | PORTING.md |
| A Rules method `fooBar(..)` that returns a rule array | `pub struct FooBarInput` in that module, marked `#[laravel::input]`. The name is the method name in PascalCase plus `Input` (DECISIONS.md). One `pub` field for each top-level key, in the PHP key order. One `PORT NOTE` on the struct | V 10.1 |
| The same, when a GET route validates it (grep the callers) | The same name, marked `#[laravel::query]` in place of `#[laravel::input]` (section 9.1) | V 10.7 |
| `fooBarMessages()` / `messages()` | No function. Each message becomes `.message("..")` on the rule it names (section 6) | V 10.6 |
| A parameter that changes rules but not the key set (`$id` to ignore, `$user`, `Rule::requiredIf(fn)`) | `pub fn foo_bar_rules(rules: Rules, id: Option<i64>) -> Rules`: plain, sync, no database. Plus `impl ValidatesRequest for FooBarInput` whose `rules` hook calls it (2.1). The MCP tools call the same function (section 11) | V 10.3 |
| A flag that changes presence or the key set (`$partial`, `$isUpdate`, `$imageRequired`, `$creating`, `$required`) | One struct for each value that a caller passes (a call without the argument passes the PHP default). Flag false: `FooBarInput`. Flag true: the parameter name in PascalCase before `Input` (`CrossingIsUpdateInput`, `OfficialPartialInput`, `CharacterImageRequiredInput`). A string parameter (`store($module)`): its value (`StorePhonebookInput`), and a handler that gets the value from the route matches on it and calls `request.validate::<StorePhonebookInput>()` in each arm. A hook adds rules. It cannot change a field type | http/validation/mod.rs:640 |
| A method that merges or reshapes others (`[...self::a(), ...self::b()]`, `Arr::except`, `unset`, `array_map` that drops `unique:`) | A new struct that repeats the fields, in the merged key order. `#[serde(flatten)]` does not compile under the derive. `PORT NOTE` names the source methods | macros/validation/names.rs:41 |
| A helper that returns the rules of one field (`version()`, `httpUrl()`, `photoFile()`, `PlaceRules::lat($partial)`, `TransitRules::statusRule($withAll)`) | No item. Write its rules on each field that uses it, with a `PORT NOTE` that names the helper | |
| A method that returns no rules (`PollRules::normalizeStatus`, `TransitRules::geoJsonProblem`, `WildlifeRules::errors`) | A plain function with the name in snake_case | PORTING.md |
| `$request->validate(XRules::fooBar())` as the first statement | Last argument `Valid(validated): Valid<FooBarInput>` | V 10.1, V 0.2 |
| The same, when the handler also needs the request (`Actor::fromRequest`, a header, the ip) | Last argument `input: ValidRequest<FooBarInput>`. Read fields through it (`input.title`). `input.request()` is the `&Request`. For owned values: `let (validated, request) = input.into_parts();` | V 10.4, http/validation/mod.rs:3146 |
| The same, when PHP code runs before `validate()` and can return (a null-user 401, a `findOrFail`, a size guard) | Last argument `request: Request`, then `let validated: FooBarInput = request.validate().await?;` at the PHP line | V 10.4 |
| `$validated['k']` | `validated.k` | |
| The validated array goes whole into `create`, `update` or `fill` of one model | `#[laravel::input(fills = Model)]`, `#[fill(skip)]` on each field that is not a column, then `create!(Model { ..validated })` or `update!(model { ..validated })`. See `models.md` | V 10.5, V 10.6 |
| One service function takes the array of two methods (HTTP `crossing($id, isUpdate: true)`, MCP `crossingChanges` without its `id`) | Rust needs one type. The function takes the struct of the HTTP caller. The other caller builds that struct field by field. Write `TODO(port): two input structs for one service` there | |

`Valid<T>` runs authorization and validation in the extractor, before the first line of the handler. A guest with a bad body then gets 422 where PHP gave 401. Use `request.validate()` whenever PHP returns before `validate()`.

Imports. `#[laravel::input]`, `#[laravel::query]` and the built-in rule names need no `use` line: the macros write full paths (laravel-rust-http-macros-0.1.3/src/input.rs:56, macros/validation/builtins.rs:206). `laravel::prelude::*` brings `Valid`, `Query`, `Json`, `Request` and the trait `DatabaseRules`, which `Rule::unique_in` needs (laravel/prelude.rs). By name: `use laravel::validation::{Field, InputValue, InvalidInput, Message, Rule, RuleError, Rules, Sometimes, ValidRequest, Validate, ValidatesRequest, ValidationRule, invalid};` and `use laravel::http::UploadedFile;`. `Validate` must be in scope to call `FooBarInput::declared_rules()`. Import only what the file uses: an unused import fails clippy (V 0.17).

### 2.1 Authorization and the `rules` hook

| Case | Rust | Source |
|---|---|---|
| Every top-level `#[laravel::input]` struct (the app has no FormRequest, so no PHP `authorize()`) | `#[validate(anyone)]` under `#[laravel::input]`. Route middleware still does auth, see `auth.md` | V 10.1, V 16 |
| The struct also needs a `rules` hook | No `anyone`: the derive would write a second `impl` (macros/validation/settings.rs:88). Write `impl ValidatesRequest` with an `authorize` that returns `Ok(true)`, as below | V 10.3 |
| Nested struct or list item struct | `#[laravel::input]` only | V 10.1 |
| `#[laravel::query]` struct | No authorization attribute: it does not compile | macros/validation/mod.rs:456 |
| `authenticated`, `authorize(Policy::m, ..)` | Do not use. PHP has no such check here, and a guest would get a 401 or 403 from the extractor | V 10.3 |

A struct without a declaration does not compile in a handler (V 16). `authorize` returning false answers `403 {"message":"This action is unauthorized."}` before validation (V 10.3).

```rust
/// The rules of `CivicRules::crossing($id, ..)` that need `$id`. The MCP tools call it too (section 11).
pub fn crossing_rules(rules: Rules, id: Option<i64>) -> Rules {
  rules.field(
    "slug",
    [Rule::unique_in::<String>("crossings", "slug")
      .ignore(id)
      .message("حقل :attribute مستخدم من قبل.")],
  )
}

impl ValidatesRequest for CrossingIsUpdateInput {
  async fn authorize(_request: &Request) -> laravel::Result<bool> {
    Ok(true)
  }

  async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules> {
    Ok(crossing_rules(rules, request.route_as::<Option<i64>>("id")?))
  }
}
```

Every struct of the method (`CrossingInput`, `CrossingIsUpdateInput`) has this `impl`. The hook gets `&self` (the decoded input) and the request, and nothing else. Its rules run after the declared rules of the field, and only when every field decoded (http/validation/request.rs:109). The trait shape is V 10.3. `Rule::unique_in(..).ignore(..)` in a hook is from laravel/validation/database.rs:24 and 142.

| PHP value | In the hook | Source |
|---|---|---|
| A route parameter (`$id`) | `request.route_as::<i64>("id")?`, or `::<Option<i64>>` when a caller's route has no such parameter (the create route). Text: `request.route("id")` gives `Option<&str>` | V 4, http/routing/request.rs:89 |
| A model that PHP passed only for its key (`$user?->id`, `$figure?->id`) | The route parameter, as above | |
| A model whose columns the rules read (`PromiseRules::status` and `reschedule`, 2 methods) | Find the row again in the hook with the finder that the handler calls, keyed by the route parameter. Pass the column to `foo_bar_rules`. Write `PERF(port)`: the row is read twice. Do not use `request.model::<M>("id")`: it answers 404 by itself and adds no `not_trashed()` | http/routing/request.rs:137, DECISIONS.md |
| `$user`, `request()->user()` | Web route: `request.user::<User>().await?` gives `Option<User>`. Route under `/api`: `sanctum::optional_user(request).await?` (`auth.md` 3 and 5.1). `request.user` on an API route without a session and without a guard is a 500 | V 10.3, V 0.4 |
| `request()->input('kind')` | `self.kind` | docs/validation.md#adding-rules-from-the-request |
| A rule added under a condition | `async fn rules(&self, request: &Request, mut rules: Rules)`, then `if cond { rules = rules.field("k", [Rule::required().message("..")]); }` and `Ok(rules)`. A nested key is a dotted name: `"payload.number"` | V 10.3, http/validation/mod.rs:1107 |
| A rule for each item of a list (`'ids.*' => [.., Rule::notIn([$id])]`) | `rules.each_value("ids", [Rule::not_one_of(id).message("..")])`, where `id` is an `Option<String>` | http/validation/mod.rs:1301 |

## 3. Field types and presence

`TrimStrings` and `ConvertEmptyStringsToNull` run by default, so `""` arrives as null (V 10.1).

Presence. Take the presence rules of the PHP rule list, then the type from the second table.

| PHP presence rules | Rust field type | Notes |
|---|---|---|
| `required` | `T` plus `required` | A missing key, `null`, a blank string and `[]` all fail it, and the later rules of the field do not run (V 10.2) |
| `nullable` alone | `Option<T>` when the code reads the key (`$validated['k'] ?? null`). `Sometimes<Option<T>>` when a caller passes the validated array whole to `create`, `update`, `fill`, a service or `array_merge` | PHP leaves a missing key out of `$validated`, so the column keeps its value. `Option` decodes a missing key as `None` and writes NULL (docs/validation.md#fields-a-request-may-leave-out, V 10.5) |
| `sometimes`, or no presence rule at all (`'boolean'`, `'string\|max:50'`) | `Sometimes<T>` | A missing key skips every rule (V 10.5). An explicit `null` is a 422 in both apps: PHP prints the type message, Rust prints the English `The k field is required.` (http/validation/typed.rs:475). Accepted: no test asserts it (DECISIONS.md). Do not add a rule for it |
| `sometimes`, `nullable` | `Sometimes<Option<T>>` | V 10.5 |
| `sometimes`, `required` | `Sometimes<T>` plus `required` | Means "not empty if sent" (V 10.5) |
| `required_with`, `required_without`, `required_if`, `required_unless`, `Rule::requiredIf` | `Option<T>` plus the rule | `Option<T>` also takes an explicit `null` where PHP had no `nullable`: accepted (DECISIONS.md) |
| `present` | `T` plus `present` (`Option<T>` only when PHP also has `nullable`) | |
| A key of a `#[laravel::query]` struct without `required` | `Option<T>` | In a query string missing, blank and `nullable` are one case (V 10.7). `#[default]` and `#[default = v]` are for the handler's own query struct of section 9 |

Read a `Sometimes` field with `x.present()` (`Option<&T>`), `x.is_missing()`, `x.is_null()`, or `match x { Sometimes::Present(v) => .., Sometimes::Missing => .. }` (core/validation/sometimes.rs:54 to 71).

| PHP type rule | Rust type | Notes |
|---|---|---|
| `string` | `String`, no rule. Add `invalid = "<string message>"` | The derive adds a string check to the rule list, so a number is reported in field order with the `invalid` text (V 10.6, macros/validation/entries.rs:471) |
| `integer` | `i64`, no rule. `invalid = "<integer message>"` | Text `"5"` decodes (http/validation/typed.rs:516). A list of numbers in `in:` also makes the field an `i64` |
| `numeric` | `f64`. `invalid = "<numeric message>"` | When the struct fills a model, the type of the model field |
| `boolean` | `bool`. `invalid = "<boolean message>"` | Takes `1`, `0`, `true`, `false`, `on`, `off`, `yes`, `no` as text too (V 10.1). Accepted (DECISIONS.md) |
| `array` with `x.*` rules | A list is `Vec<T>` (section 5). A keyed map (`tiers`, `positions`, `ranges`) is `indexmap::IndexMap<String, T>`, which keeps the submitted key order (never `HashMap`). PHP `x.*` takes both. Rust does not: a `Vec` rejects `{"a": 1}`. Read the React page, the Pest test or the model cast to see which one the client sends. If you cannot tell, write `TODO(port)` | macros/validation/mod.rs:678, http/validation/decoded.rs:1653, http/validation/typed.rs:797 |
| `array` with `x.key` rules (`settings`, `document`) | Nested `#[laravel::input]` struct. A key with no rule is dropped, as PHP drops it from `$validated`. `max:N` on it is `max_items(N)`, which counts the submitted keys. `min_items` on a struct field always fails: write `TODO(port)` | V 10.1, http/validation/collections.rs:16, 165 |
| `array` with no child rule (`payload`, `meta`, widget `c`, `answers`, `record`) | `serde_json::Value` (`Option<serde_json::Value>` with `nullable`): a typed map rejects a JSON list, and PHP takes both. The PHP `array` check is the built-in `min_items(0)`: a value that is not an array or object fails with the `invalid` text. With `max:N` write only `max_items(N)`, which makes the same check | http/validation/decoded.rs:1297, http/validation/rules.rs:1214, http/validation/collections.rs:9 |
| `array:min,max` | `allowed_keys("min", "max")` on the struct or map field. On each item of a list or map: `each(allowed_keys("min", "max"))`. Its message is the `array` text | fwt/validation_shapes.rs:113, http/validation/collections.rs:31 |
| file rules | `UploadedFile` / `Option<UploadedFile>`. A list with `photos.*` rules is `Vec<UploadedFile>` with the file rules inside `each(..)`: the error keys are then `photos.0`, as `tests/Feature/PlacesTest.php:579` asserts | V 10.8, fwt/uploads.rs:114, 916 |

Fields are `pub`. Keep serde names equal to the PHP keys. For a camelCase key (`buttonText`) write `#[serde(rename = "buttonText")] pub button_text: ..`. A key that is a Rust keyword is a raw identifier with no rename: `pub r#type: String`, `pub r#ref: Option<String>` (macros/validation/mod.rs:48). Rule references (`required_with(x)`) name the Rust field, not the input key (docs/validation.md#conditional-rules).

## 4. Rule map

`#[validate(..)]` rule names are fixed (macros/validation/builtins.rs:37 to 147), and their arguments are literals. Any other Rust expression in the attribute is a rule too, also inside `each(..)`, so a `Rule` constructor takes a constant: `Rule::max_length(MAX).message("..")` (V 10.6, macros/validation/entries.rs:136). Add the Arabic `.message(..)` of section 6 to every rule. Keep the PHP order of the rules. The same built-in rule twice on one field does not compile, except the `required_*` family (macros/validation/entries.rs:415).

| PHP rule | Count | Rust `#[validate(..)]` |
|---|---|---|
| `required` | 290 | `required` |
| `max:N` on a string | 520 total `max` | `max_length(N)` (counts characters, like `mb_strlen`) |
| `max:N` with `integer` / `numeric` | | `max_value(N)` |
| `max:N` with `array` | | `max_items(N)` |
| `max:N` on a file / `image` | | `max_kilobytes(N)` |
| `min:N` | 115 | The same split: `min_length`, `min_value`, `min_items`, `min_kilobytes` |
| `'max:'.self::X`, `'between:'.$a.','.$b` (a constant or a computed number) | 35 | A rule expression: `Rule::max_length(DESCRIPTION_MAX).message("..")`, `Rule::max_items(ORDERS_MAX)`, `Rule::max_value(x)`, `Rule::between(lat_min(), lat_max())`. Lengths, counts and kilobytes take `usize` (`X as usize` for another type). Values take any number type (http/validation/rules.rs:303, 434, 1229, http/validation/numeric.rs:47). For a constant of another unit whose Rust path you cannot verify: the literal number, and a `PORT NOTE` that names the constant |
| `between:a,b` numeric | 27 | `between(a, b)`. Both are literals. `-90` and `37.5` are fine |
| `size:N` on a string | 1 | `min_length(N), max_length(N)`, both with the `size.string` message, `:size` written as the number |
| `in:a,b` / `Rule::in(['a', 'b'])` | 21 | `one_of("a", "b")`. String literals only, also for numbers: `one_of("0", "1")` on an `i64` field. `in` is a Rust keyword and does not parse (macros/validation/entries.rs:132) |
| `Rule::in(X)`, `'in:'.implode(',', X)`, where `X` is a constant, a call or a spread (`Model::CONST`, `self::kinds()`, `[...X, 'all']`) | about 80 | A rule expression with the constant of the ported model (DECISIONS.md, V 10.6): `Rule::one_of(Promise::VENUES.iter().copied()).message("..")`. `.iter().copied()` compiles for an array `[&str; N]` and for a slice `&[&str]`. The bare `Rule::one_of(X)` compiles only for an array or a `Vec`: a slice yields `&&str`. A call that returns a `Vec`: `Rule::one_of(governorates::slugs())`. A spread: `Rule::one_of(STATUSES.iter().copied().chain(["all"]))`. Numbers: `Rule::one_of(ids().iter().map(\|id\| id.to_string()))`. The expression runs on every request and is sync, so a list from the database goes in the `rules` hook (http/validation/rules.rs:308) |
| `Rule::notIn([..])` | 6 | `not_one_of("a", "b")`, or `Rule::not_one_of(id)` in the hook when the list holds `$id` |
| `exists:t,c` | 45 | `exists("t", "c")`. Always the table form: it is the PHP rule, and it does not depend on the model file of another unit (V 10.1). Type the field as the column in `database/migrations` (many keys are strings: `cities.id`, `routes.id`, `polls.id`). A field that already has an error is not looked up, where PHP adds the `exists` message too (http/validation/mod.rs:3025) |
| `Rule::exists('t','c')->where('k','v')->whereNull('d')` | 2 | `exists("t", "c", filter = col("k").eq("v") & col("d").is_null())` with `use laravel::db::col;` (docs/validation.md#filtering-rows, macros/validation/builtins.rs:372) |
| `unique:t,c` | 12 | `unique("t", "c")` (V 10.6) |
| `Rule::unique('t','c')->ignore($id)`, `'unique:t,c,'.$id` | 7, 2 | In `foo_bar_rules`: `rules.field("slug", [Rule::unique_in::<String>("t", "c").ignore(id).message("..")])`, as in 2.1. The first argument is the input key. `::<String>` is the Rust type of the field without `Option` or `Sometimes`. `id` is `Option<i64>` or `Option<String>`, and `None` ignores nothing. The ignore column is `id` unless `.ignore_column("c")` names another. Next to other rules in the same call, write a tuple or wrap it: `Rule::from(Rule::unique_in::<String>(..))`. Hook rules run after the declared ones: if PHP lists rules after the unique rule, move them to the hook too (laravel/validation/database.rs:142, 193, 656) |
| `regex:/^p$/`, `regex:#^p#i` | 29 | `regex(r"\Ap\n?\z")`. Drop the delimiters (`/`, `#`, `~`). `^` is `\A`. `$` is `\n?\z`. Flag `i` is a leading `(?i)`. `\d`, `\w` and `\s` are `(?-u:\d)`, `(?-u:\w)` and `(?-u:\s)`: PCRE without the `u` flag is ASCII (DECISIONS.md). Inside `[..]` write `0-9` and `A-Za-z0-9_`. `\/` may stay. The pattern is a literal: the macro compiles it (macros/validation/builtins.rs:236) |
| Look-ahead `(?!` in `SiteSettingsRules::LINK` and `TARGET`, `CompassEditor::IMAGE_PATH_PATTERN`, `GuessWhoEditor::IMAGE_PATH_PATTERN`, `PollRules::IMAGE_URL_PATTERN` | 5 patterns | NO EQUIVALENT: Rust regex has no look-around, and the attribute does not compile. Rewrite by hand, each with a `PORT NOTE` (DECISIONS.md). `/(?!/)` becomes `/(?:[^/]\|\z)`. `(?!.*\.\.)` leaves the pattern and becomes a second rule `not_regex(r"\.\.")` with the same message. `IMAGE_URL_PATTERN`: a custom rule (section 8) that accepts text that starts with `http://` or `https://`, or that neither starts with `//` nor matches `\A[A-Za-z][A-Za-z0-9+.\-]*:` |
| `'regex:'.CONST` without look-around (`LINK_PATTERN`, `X_HANDLE_PATTERN`, `SPECTRUM_PATTERN`) | 5 | A literal copy of the pattern, converted as above, and a `PORT NOTE` that names the constant |
| `not_regex:~[\x00-\x1F\x7F\\\\]~` | 2 | `not_regex(r"[\x00-\x1F\x7F\\]")` |
| `url` / `url:http,https` / `url:https` | 7 / 24 / 1 | `url` / `url("http", "https")` / `url("https")`. `PORT NOTE` on a bare `url`: PHP takes every registered scheme (`ftp://`), Rust takes http and https only (V 10.2) |
| `date` | 13 | `date` on a `String` field. It takes only `YYYY-MM-DD`, where PHP takes any `strtotime` text. Accepted (DECISIONS.md) |
| `date_format:Y-m-d` | 18 | `date_format("%Y-%m-%d")` (PHP `H:i:s` is `%H:%M:%S`) (V 10.1) |
| `after_or_equal:field` | 1 | `after_or_equal(field)`. It works on two `String` fields that hold `YYYY-MM-DD` (http/validation/dates.rs:88, 181). `:date` prints the label of the other field, as PHP does |
| `'after_or_equal:'.$date`, `'before_or_equal:'.Promise::today()` (`PromiseRules` only) | 8 | NO EQUIVALENT: the built-in rules take a field, and `today_or_before` uses the UTC date, where `Promise::today()` is the Syrian date. Custom rule `DateBound`, section 8 |
| `starts_with:http://,https://` | 9 | `starts_with("http://", "https://")` |
| `required_with:f` / `required_without:f` on a sibling | 3 / 11 | `required_with(f)` / `required_without(f)` on an `Option<T>` field |
| `required_with:<parent>` on a child (`'faqs.*.q' => 'required_with:faqs'`, `items.*.subCategories.*.title`, `geojson.features`) | 6 | `required` on the child field: a child exists only when the parent does. Message: the `required_with` text, with `:values` written as the label of the parent. A rule can name only fields of its own struct (macros/validation/builtins.rs:781) |
| `required_if:type,progress` / `required_unless:type,progress` | 1 / 1 | `required_if(r#type, "progress")` / `required_unless(r#type, "progress")` |
| `Rule::requiredIf(fn () => ..)` | 5 | Field `Option<T>`. In the hook (2.1): `if cond { rules = rules.field("k", [Rule::required().message("..")]); }` |
| `alpha_dash` | 9 | `alpha_dash` |
| `image` | 12 | `image` (JPEG, PNG, GIF, BMP, WebP by content. SVG fails, as in PHP) (V 10.8) |
| `mimes:jpg,jpeg,png,webp` | 5 | `mimes("jpg", "jpeg", "png", "webp")` (by content, http/validation/files.rs:23) |
| `'mimes:'.implode(',', AssetRules::ALLOWED_EXTENSIONS)` | 1 | The list holds `txt`, `csv` and `json`. They have no signature, so `mimes` rejects them. `extensions("csv")` checks the name only, and two rules cannot be joined by "or". NO EQUIVALENT: a custom rule (section 8) that accepts `file.extension()` in the list, or, when `file.extension()` is `None`, `file.client_extension()` in `txt`, `csv`, `json`. `PORT NOTE` |
| `file` | 2 | `file` |
| `dimensions:max_width=..` | 10, in 8 Rules files | NO EQUIVALENT. Custom rule `Dimensions`, section 8. `tests/Feature/AvatarTest.php:127` asserts its message |
| `present` | 3 | `present` |
| `timezone` / `uuid` / `email` / `list` | 2 / 2 / 3 / 2 | The same name |
| `distinct` on `x.*` | 3 | `distinct` on the list field, outside `each(..)`. The error key is `x`, where PHP has `x.N`. `PORT NOTE` (V 17) |
| `different:route_a_id` | 4 | `different(route_a_id)` |
| `nullable`, `sometimes`, `string`, `integer`, `numeric`, `boolean`, `array` | | The field type, section 3 |
| closure `function ($attribute, $value, $fail)` | 7 | A custom `ValidationRule`, section 8 |

## 5. Nested arrays and wildcards

A `Rules` field name can be a dotted path to one nested value (`settings.theme`, `items.0.id`). It cannot hold `*` (http/validation/mod.rs:1027, 2941), and the derive rejects a dotted input name (macros/validation/mod.rs:127). Wildcards become types.

| PHP | Rust |
|---|---|
| `'groups' => 'required\|array'`, `'groups.*.sort_order' => 'required\|integer'` (`PollRules::groupOrder`) | `#[validate(required.message(..))] pub groups: Vec<GroupOrderInputGroupsItem>` and `#[laravel::input] pub struct GroupOrderInputGroupsItem { #[validate(required.message(..))] pub sort_order: i64 }`. Item name: the input struct name, the field in PascalCase, then `Item` (DECISIONS.md). A nested object has the same name without `Item`. A deeper level appends to that name (V 10.1 for the shape) |
| `'tags.*' => 'string\|max:64'` | `#[validate(each(max_length(64).message("..")).invalid("<string message>"))] pub tags: Vec<String>` (V 10.6, macros/validation/entries.rs:266) |
| `'ids' => ['required', 'array', 'min:1']`, `'ids.*' => ['required', 'string', 'distinct', 'exists:t,id']` (`GovtCvRules::cvEntryOrder`) | `#[validate(required.message(..), min_items(1).message(..), distinct.message(..), each(required.message(..), exists("t", "id").message("..")))] pub ids: Vec<String>` (one query for each item). `exists` or `unique` on the list itself does not compile (macros/validation/mod.rs:133). Copy the PHP rules only: no `bail` and no `max_items` that PHP does not have |
| `'tiers' => 'required\|array:S,A,B,C,D,F'`, `'tiers.*' => 'array\|list\|max:N'`, `'tiers.*.*.pos' => ..` (`PollRules::ballot`, a keyed map of lists) | `#[validate(required.message(..), allowed_keys("S", "A", "B", "C", "D", "F").message(..), each(list.message(..), max_items(N).message(..)))] pub tiers: IndexMap<String, Vec<BallotInputTiersItem>>`. `each` rules on a list of lists, and child rules two levels down, pass in the framework tests (fwt/validation_membership.rs:181, fwt/validation.rs:1799). `each` inside `each` does not parse (macros/validation/entries.rs:161) |
| `'settings.customLinks.*.url' => ..` | Nested struct `pub settings: SettingsInputSettings` with `#[serde(rename = "customLinks")] pub custom_links: Sometimes<Option<Vec<SettingsInputSettingsCustomLinksItem>>>` (presence as in section 3) |
| Error key `groups.0.id` | The same key, built by the framework (V 10.2) |
| `Arr::except($validated, ['k'])`, `unset($data['k'])` in a handler | A struct has no key to drop: pass the other fields |

## 6. Messages, labels, Arabic parity

The app locale is `ar`. Every PHP message without a custom text comes from `lang/ar/validation.php`, and `tests/Feature/ValidationMessagesTest.php` asserts the Arabic text. Laravel Rust has only English defaults and no translation file (V 0.6). DECISIONS.md: the Arabic texts are literals on each rule and each field. Do not build a message helper.

Rules:
1. Each rule gets `.message("..")`. Text: the PHP custom message for `field.rule` if one exists, else the catalogue row below. String literals only, also after a `Rule::..` expression (macros/validation/entries.rs:251, 317).
2. A PHP custom message for a type rule (`field.string`, `.integer`, `.numeric`, `.boolean`, `.array`) goes in `invalid = ".."`. Else `invalid` gets the catalogue text of that type rule. When PHP has no type rule on the field (`'required\|exists:t,id'`, `['required', Rule::in(..)]`), `invalid` gets the message of the first PHP rule after the presence rules: that rule is the one a wrong type fails in PHP.
3. If the key is in the `attributes` map of `lang/ar/validation.php`, add `label = "<Arabic>"`. A wildcard key like `co_speakers.*.speaker_ref` goes on the item struct field. For the items of a scalar list (`governorates.*`) chain `.label("..")` onto `each(..)`. No entry: no label. Rust then prints the field name with `_` as space, as PHP does (http/validation/messages.rs:136).
4. Placeholders `:attribute :min :max :other :value :values :date` are filled by Rust. A rule fills only its own: `min_length` fills `:min` and not `:max`, `required` fills none, and a placeholder that is not filled stays in the text (http/validation/messages.rs:186). `:size` does not exist: write the number. `:format` would print `%Y-%m-%d`: write `Y-m-d`.
5. A PHP message built with `sprintf`, a constant or `.` (`PlaceRules::messages()`): write the final text as one literal.
6. A `field.uploaded` message (3 keys) has NO EQUIVALENT: an upload over the limit is a 413 from the framework before the handler (section 10). Leave it out with a `PORT NOTE`.

Copy byte for byte:

| Rust rule | Arabic `.message(..)` text |
|---|---|
| `required` | `حقل :attribute مطلوب.` |
| `invalid` for `String` | `حقل :attribute يجب أن يكون نصاً.` |
| `invalid` for integers | `حقل :attribute يجب أن يكون عدداً صحيحاً.` |
| `invalid` for `f64` | `حقل :attribute يجب أن يكون رقماً.` |
| `invalid` for `bool` | `حقل :attribute يجب أن يكون صواباً أو خطأً.` |
| `invalid` for `Vec` / map / struct / `serde_json::Value`, and `allowed_keys` | `حقل :attribute يجب أن يكون مصفوفة.` |
| `max_length` / `min_length` | `حقل :attribute يجب ألا يتجاوز :max حرفاً.` / `حقل :attribute يجب ألا يقل عن :min حرفاً.` |
| `max_value` / `min_value` | `حقل :attribute يجب ألا يزيد على :max.` / `حقل :attribute يجب ألا يقل عن :min.` |
| `max_items` / `min_items` | `حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر.` / `حقل :attribute يجب أن يحتوي على :min من العناصر على الأقل.` |
| `max_kilobytes` / `min_kilobytes` | `حقل :attribute يجب ألا يزيد حجمه على :max كيلوبايت.` / `حقل :attribute يجب ألا يقل حجمه عن :min كيلوبايت.` |
| `between` (numeric) | `حقل :attribute يجب أن يكون بين :min و :max.` |
| `size:N` on a string (on both rules, with the number in place of `:size`) | `حقل :attribute يجب أن يكون طوله :size حرفاً.` |
| `one_of` / `not_one_of` / `exists` | `حقل :attribute المختار غير صالح.` |
| `unique` | `حقل :attribute مستخدم من قبل.` |
| `regex` / `not_regex` | `صيغة حقل :attribute غير صالحة.` |
| `url` | `حقل :attribute يجب أن يكون رابطاً صالحاً.` |
| `date` | `حقل :attribute يجب أن يكون تاريخاً صالحاً.` |
| `date_format("%Y-%m-%d")` | `حقل :attribute يجب أن يطابق الصيغة Y-m-d.` |
| `after_or_equal` | `حقل :attribute يجب أن يكون تاريخاً في :date أو بعده.` |
| `image` / `file` | `حقل :attribute يجب أن يكون صورة.` / `حقل :attribute يجب أن يكون ملفاً.` |
| `mimes` | `حقل :attribute يجب أن يكون ملفاً من النوع: :values.` |
| `starts_with` | `حقل :attribute يجب أن يبدأ بأحد التالي: :values.` |
| `required_with` / `required_without` | `حقل :attribute مطلوب عند وجود :values.` / `حقل :attribute مطلوب عند غياب :values.` (Rust joins labels with ` / `, like PHP: http/validation/presence.rs:150) |
| `required_if` / `required_unless` | `حقل :attribute مطلوب عندما يكون حقل :other هو :value.` / `حقل :attribute مطلوب إلا إذا كان حقل :other من ضمن :values.` |
| `alpha_dash` | `حقل :attribute يجب أن يتكون من حروف وأرقام وشرطات وشرطات سفلية فقط.` |
| `present` / `distinct` | `حقل :attribute يجب أن يكون موجوداً.` / `حقل :attribute مكرر.` |
| `timezone` / `uuid` / `list` | `حقل :attribute يجب أن يكون منطقة زمنية صالحة.` / `حقل :attribute يجب أن يكون UUID صالحاً.` / `حقل :attribute يجب أن يكون قائمة.` |
| `email` / `different` | `حقل :attribute يجب أن يكون بريداً إلكترونياً صالحاً.` / `حقل :attribute يجب أن يختلف عن حقل :other.` |
| `Dimensions` (custom) | `أبعاد :attribute غير صالحة.` |
| any other rule | copy the key's line from `lang/ar/validation.php` |

Example: `'id' => 'required|string|max:64'` with attribute `'id' => 'المعرّف'` gives `#[validate(required.message("حقل :attribute مطلوب."), max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), label = "المعرّف", invalid = "حقل :attribute يجب أن يكون نصاً.")] pub id: String`, which renders `حقل المعرّف مطلوب.` (V 10.6).

## 7. The 422 response

| Aspect | Laravel PHP | Laravel Rust | Parity |
|---|---|---|---|
| Body | `{"message", "errors": {field: [msgs]}}`. On `/api` the middleware `ApiErrorShape` adds `"code":"validation_failed"` after `message` (`tests/Feature/ApiErrorShapeTest.php:45`) | `{"message", "errors"}` (V 10.2). The ported `api_error_shape::handle` adds `code` (`core.md` section 8) | Same. A handler writes nothing for `code` |
| `message` | First message, plus ` (and 1 more error)` / ` (and N more errors)`. The suffix is English because the app has no `lang/ar.json` | The same text (V 10.2) | Same |
| Nested keys | `items.0.id` | `items.0.id` (V 10.2) | Same |
| `errors` order | Rule array key order | Struct field order. A value that does not fit a field of a type other than `String` is appended after all rule errors, and so is a missing field that has no `required` rule (V 10.2, http/validation/mod.rs:2862) | Declare fields in PHP key order. If a Pest test asserts a `message` whose first error is such a type error: `TODO(port)` |
| Messages of one field | One for each failing rule | The same, with two exceptions: a wrong type gives only the `invalid` message, and a database rule is skipped after another failure (http/validation/mod.rs:1510, 3025) | A count in `(and N more errors)` can differ. Assert the field messages, not the count |
| JSON or redirect | JSON when `expectsJson()`, or the path is `api/*` without `X-Inertia` (`bootstrap/app.php:135`) | JSON for every route of the api group, or `wants_json`, or ajax that is not Inertia (http/routing/request.rs:13) | An Inertia visit to an `/api` path gets a JSON 422 in Rust. Accepted (DECISIONS.md): one `PORT NOTE` at most |
| Web or Inertia form | Redirect back, errors in the session | Redirect back, Inertia `errors` prop (V 13.4) | See `inertia.md` |
| A body that is not valid JSON | Read as empty input, then 422 | `400 {"message":"Invalid JSON body: .."}` (V 10.4) | Differs (V 17) |
| More than 1,000 failed fields | All listed | Validation stops at 1,000 (http/validation/invalid_input.rs:18) | No test reaches it |
| `throw ValidationException::withMessages(['f' => 'm'])` | 422 | `invalid!(f => "m");`. A computed name or text: `invalid!(format!("items.{idx}.text") => "m")`, `invalid!(to => format!(".."))`. The macro returns from the function (V 10.4, http/validation/invalid_input.rs:252) | Same body |
| Several messages collected | `withMessages([..])` | `let mut errors = InvalidInput::new(); errors.add("f", "m"); return Err(errors.into());` (http/validation/invalid_input.rs:71) | Same |

## 8. Custom rules

The trait shape, the error type and the use by name are V 10.9: `impl ValidationRule for X { async fn validate(&self, field: &Field<'_>) -> Result<(), RuleError> { .. } }`. `field.value` is an `Option<&InputValue>`. `InputValue` has the variants `Null`, `Bool`, `Number`, `String`, `File`, `Array`, `Object` and the readers `as_str()`, `as_number()`, `as_array()`, `as_object()`, `as_file()` (http/http/input.rs:38 to 160). It has no public conversion to `serde_json::Value`: a rule that needs the JSON text of the value (`json_encode($value)` in `AccountRules`) matches the variants by hand.

| PHP | Rust | Source |
|---|---|---|
| Closure `function ($attribute, $value, $fail) use ($user)` | A struct that owns what the closure captured, with `impl ValidationRule`, in the Rules module file. Return `Err(RuleError::invalid("<PHP $fail text>"))` for a literal message. `field.reject("..")` fills `:attribute` and takes a `.message(..)` override. Add it in `foo_bar_rules`: `Rule::custom(EmailUnchanged { email })` | V 10.9, http/validation/rule_error.rs:33, http/validation/rules.rs:1345 |
| A closure that captures nothing, a static method used as a rule (`GuessWhoRules::keyedMap`) | A unit struct, used by name in the attribute: `#[validate(CustomLinksSize)]` | V 10.9 |
| `dimensions:min_width=64,max_width=6000,..` | `Dimensions { min_width: Some(64), max_width: Some(6000), ..Dimensions::default() }.message("..")` in the attribute. Contract: `#[derive(Default)] pub struct Dimensions { pub min_width: Option<u32>, pub min_height: Option<u32>, pub max_width: Option<u32>, pub max_height: Option<u32> }` in `rust/src/support/validation/dimensions.rs`. It reads `field.value.and_then(InputValue::as_file)`, then `file.bytes().await?`, then the image header (`header()` of `crates.md` 3.1), and rejects a file that is not an image or is out of bounds with `field.reject("أبعاد :attribute غير صالحة.")`. UNVERIFIED, and DECISIONS.md does not list the file yet: write `TODO(port): shared rule Dimensions` at each use | fwt/uploads.rs:875, http/http/upload.rs:171 |
| `'after_or_equal:'.$date`, `'before_or_equal:'.Promise::today()` | `DateBound` in `promise_rules.rs`: a struct with the bound (`laravel::time::civil::Date`) and the direction. It parses `field.value` as `YYYY-MM-DD` and rejects with `field.reject(Message::new("<catalogue text>").with("date", bound.to_string()))`. A bound that is a constant or today's date is an attribute expression: `DateBound::not_after(Promise::today()).message("..")`. A bound from the promise goes in the hook. UNVERIFIED | http/validation/messages.rs:40, 71 |

A custom rule does not run on a missing key, a blank string, or `null` on an `Option` field, unless `fn implicit(&self) -> bool { true }` (http/validation/mod.rs:3021, 3043; V 10.9 marks it UNVERIFIED by a test). A PHP closure rule is skipped for the same values. Rules are `async`: `?` works on a database or I/O error inside one (http/validation/rule_error.rs:39).

## 9. Request accessors

The body and the query string are separate in Laravel Rust. `Valid<T>`, `request.parse()` and `request.validate()` read the body only. `Query<T>` and `request.query()` read the query string only (http/http/request.rs:758, 786, docs/requests.md#query-string-input). PHP `input()` merges both. There is no accessor by key (V 16).

| PHP | Count | Rust |
|---|---|---|
| `$request->query('k')`, `->query('k', $d)`, and `$request->k` on a GET | 39 | A `#[laravel::query]` struct in the handler file, field `pub k: Option<String>` or `#[default = d] pub k: T`, handler argument `Query(q): Query<IndexQuery>` at any position. In a helper that has a `&Request`: `request.query::<IndexQuery>().await?` (V 10.7). A key that the Rules struct of the handler already has is read there |
| `$request->filled('k')` (all on GET filters) | 10 | `q.k.is_some()` on the query struct: a blank value is already `None` (V 10.7) |
| `$request->only([..])` (both on GET) | 2 | A `#[laravel::query]` struct with those keys as `Option<T>` |
| `$request->boolean('k')` | 8 | Query: `#[default] pub k: bool`, where a bad value falls back to `false` like PHP. Body: `#[serde(default)] pub k: bool` (V 10.1), where a bad value is a 422 in Rust and `false` in PHP: `PORT NOTE` |
| `$request->has('k')` | 13 | Body: a `Sometimes<T>` field and `!k.is_missing()`. PHP `has` is true for null, and `Sometimes<Option<T>>` keeps that. Query: `Option<T>` and `.is_some()` |
| `$request->file('k')`, `->hasFile('k')` | 16, 2 | Field `pub k: Option<UploadedFile>` on the input struct, and `.is_some()` |
| `$request->input('k')`, `$request->k` on a body, for a key that has a rule | 15 | The field of the validated struct |
| The same for a key without a rule, or for a raw array that is stored whole (`$request->input('document')`: keys without rules included) | | `let all: serde_json::Map<String, serde_json::Value> = request.parse()?;` and `all.get("k")`. Body only, no files. The handler takes `request: Request` and calls `request.validate()` for the rules (http/validation/request.rs:174, http/validation/decoded.rs:1303). UNVERIFIED by a compiler |
| `$request->all()` (1 middleware, 1 MCP class) | 2 | The same `request.parse()` map. NO EQUIVALENT for its uploaded files and its query keys: `TODO(port)`. For MCP see `mcp.md` |
| `$request->except('place')` (on a GET, to rebuild the query) | 1 | `serde_urlencoded::from_str::<Vec<(String, String)>>(request.uri().query().unwrap_or_default())?`, then drop the key (V 10.7 for the parse) |
| `strlen($request->getContent())` | 1 | `request.content().map_or(0, \|bytes\| bytes.len())`. `None` for a multipart body (http/http/request.rs:725) |
| `$request->integer()`, `->string()`, `->validated()`, `->safe()`, `->merge()` | 0 | |

### 9.1 GET endpoints that validate the query string

PHP validates query filters with `$request->validate()` and answers 422 (`tests/Feature/PublicApiQueryValidationTest.php:32`, `WeatherTest.php:57`, `PlacesAdminTest.php:122`). `Query<T>` drops a bad optional value and answers 400 for a bad required one (V 10.7). DECISIONS.md: a GET handler whose PHP code validated the query calls `strict_query`. A handler that only read optional values takes `Query<T>`.

```rust
use crate::services::hotels::hotel_rules::FiltersInput;
use crate::support::validation::strict_query::strict_query;

pub async fn index(request: Request) -> laravel::Result<Response> {
  let validated: FiltersInput = strict_query(&request).await?;
  // ..
}
```

The helper is the code of V 10.7, in `rust/src/support/validation/strict_query.rs` (a foundation unit writes it). The struct is `#[laravel::query]` with the PHP rules and the Arabic messages. What the helper does:

1. It runs the declared rules of the struct over the raw query string, then decodes as `Query<T>` does. A failed rule is a 422 with the struct's messages.
2. It reads `k=v` and `k[]=v`. It does not read `k[a]=v`.
3. A `String` field answers 422 for a list (`?q[]=x`): the string check is a declared rule. `PublicApiQueryValidationTest.php:32` asserts it for 24 filters of 8 endpoints.
4. A value of the wrong type that no declared rule sees is not a 422: the field falls back. This is text for an `Option<i64>` without `min_value` or `max_value`, a bad `bool`, and a bad value of an enum field (so keep `in:` lists as `String` with `one_of`). With a numeric rule the answer is a 422 with the `invalid` text (V 10.7 `?limit=abc`). If a Pest test asserts such a 422: `TODO(port)`.
5. The raw values are not trimmed, and a blank value (`?q=`) skips the ordinary rules, where PHP made it null first. `required` still fails it.
6. A `rules` hook does not run. A GET method with a parameter: `TODO(port)`.

## 10. Uploads and body limits

| PHP | Rust | Source |
|---|---|---|
| `'avatar' => 'required\|image\|mimes:..\|max:4096'` | `#[validate(required.message(..), image.message(..), mimes("jpg", ..).message(..), max_kilobytes(4096).message(..))] pub avatar: UploadedFile` | V 10.8 |
| `nullable\|image` | `Option<UploadedFile>` | docs/validation.md#files |
| A service argument `UploadedFile $file` | `file: &UploadedFile` | |
| `$file->store('dir', 'r2')`, `->storeAs('dir', $name, 'r2')` | `file.store("dir").disk("r2").await?`, `file.store_as("dir", name).disk("r2").await?`. The result is the path | V 10.8, http/http/upload.rs:108 |
| `getClientOriginalName()`, `getClientOriginalExtension()`, `getClientMimeType()`, `getSize()` | `client_name()` (`&str`), `client_extension()` (`Option<&str>`), `client_content_type()` (`Option<&str>`), `size()` (`u64`) | V 10.8, http/http/upload.rs:119 to 157 |
| `getMimeType()`, `extension()` (by content) | `content_type()`, `extension()`. Both `Option<&str>`, and `None` for text formats | V 10.8 |
| `getRealPath()`, `path()` | `file.path()` (`&Path`) | http/http/upload.rs:162 |
| `file_get_contents($file->getRealPath())` | `file.bytes().await?` | http/http/upload.rs:171 |
| PHP `upload_max_filesize`, `post_max_size`, `max_execution_time` | The app allows 64 MB for bodies and uploads and 60 seconds for a request (DECISIONS.md). `rust/src/app.rs` sets this once with `LimitBody`, `LimitUploads` and `Timeout`. A handler and a route add no limit. Over the limit: 413 before the handler. A form has 1,000 fields and 20 files at most | docs/middleware.md#limits |

## 11. Partial updates and validation outside HTTP

| PHP | Rust | Source |
|---|---|---|
| `PartialRules::of(XRules::foo())` (top-level fields become `sometimes`, `required` removed, nested rules kept) | A second struct, named after the method that calls `PartialRules::of`: every top-level field `Sometimes<T>` (or `Sometimes<Option<T>>` when PHP had `nullable`), no `required`, other rules and nested item structs unchanged. A `fills` struct skips `Missing` fields | V 10.5 |
| A service throws `ValidationException::withMessages` | The service returns `laravel::Result<T>` and uses `invalid!(..)`. The handler propagates with `?` | V 10.4 |
| A caller catches it (`ApiTokenAdminController.php:106`, MCP) | `if let Some(invalid) = error.downcast_ref::<InvalidInput>() { .. }`. `invalid.errors()` is an `IndexMap<String, Vec<String>>` in insertion order | docs/errors.md#inspecting-errors, http/validation/invalid_input.rs:78 |
| MCP `$this->validated($request)` (tool arguments, no HTTP request) | DECISIONS.md: `T::declared_rules().validate(&args)`, then `serde_json::from_value`. Call the helpers of `mcp.md` A.5: `validated::<FooInput>(&args).await?`, or `validated_with(foo_rules(FooInput::declared_rules(), id), &args).await?` when the method has a parameter. `args` is the `serde_json::Map` of the tool call. The MCP layer maps a decode error to the tool's validation error | V 10.7 (`declared_rules().validate`), http/validation/mod.rs:1362 |
| What that path checks | Only the declared rules, on raw values. A `String` field and a field with a numeric or list rule reject a wrong type with a field message. A wrong type on any other field fails in `serde_json::from_value`, which also does not turn `"5"` into a number or `1` into `true`. Nothing trims the values | http/validation/mod.rs:1344 |
| MCP `sharedRules()`, `validatedWithout($request, 'f')` | `mcp.md`. `Rules` cannot drop a field: a tool that validates without `f` has its own struct without `f` | http/validation/mod.rs:1042 |
| `McpToolContractTest` (schema equals rules) | NO EQUIVALENT: `Rules` has no public field listing. See `mcp.md` and `testing.md` | http/validation/mod.rs:1042 |
| A rule that reads the request (`unique(.., ignore = user)`, `ignore = route(..)`, `current_password`, a `route::<M>()` filter) under `Rules::validate` | Fails with a 500. Pass the id as a value: `Rule::unique_in(..).ignore(id)` in `foo_bar_rules` | laravel/validation/mod.rs:124 to 134 |

## 12. Gotchas that break silently

1. `Valid<T>`, `ValidRequest<T>`, `Request` and `Json<T>` read the body: one per handler, as the last argument. `Query<T>`, `Auth<User>`, `Authenticated<User>` and `Inject<T>` come first (V 0.2).
2. Never use Axum's `Form`, `Json` or `Query`. `laravel::prelude::*` brings Laravel's `Query` and `Json` (rust/.agents/skills/validation-and-input/SKILL.md).
3. Messages, labels and `invalid` are string literals. A `const` does not compile in the attribute. In `foo_bar_rules`, `Rule::..().message(text)` takes any `String` (http/validation/rules.rs:277).
4. Hook rules are added after the declared rules of that field, never in place of them (docs/validation.md#request-hooks). Do not declare a rule in the attribute that the hook also adds.
5. The hook runs only when every field decoded. With a decode error, only the declared rules run (http/validation/request.rs:109). A hook-only `required` on a field that is not an `Option` then shows the English decode message. Make hook-required fields `Option<T>`.
6. Rule references use Rust field names (`r#type` for `type`). `Rules` built by hand use input names (laravel/validation/mod.rs:105).
7. `regex` matches anywhere unless anchored with `\A` and `\z` (V 10.2).
8. `exists` and `unique` with `Model::column` do not compile when the field type differs from the column type (docs/validation.md#database-records). Use the table form.
9. `Valid<T>` ignores input keys that the struct does not declare (V 10.1). Code that later reads such a key needs it as a field, or the `request.parse()` map of section 9.
10. `required` on a `Vec` rejects an empty list, as PHP `required|array` does (V 10.2).
11. `current_password`, `ignore = user` and `route::<M>()` filters need a session or a guard user. MCP routes have neither (`auth.md` section 4).
12. A field of a type that is not `Option` or `Sometimes` carries `required` or `present` with a message. Without one, a missing key answers the English `The k field is required.` (V 10.2).

## 13. Worked example

`app/Http/Controllers/RadioUsageController.php` (57 lines) with `AccountRules::radioUsage()` (`'seconds' => 'required|integer|min:0|max:86400'`, `'bytes' => 'required|integer|min:0|max:2147483647'`). The route is `routes/api.php:117`, inside the `auth:sanctum` group of line 92, so `Auth<User>` has a guard user (V 12.5). PHP still checks for a null user and answers 401 before `validate()`, so the handler takes `request: Request` and calls `request.validate()` (section 2). The labels come from `lang/ar/validation.php` (`seconds`, `bytes`). `RadioUsage` has no state, so it is the module `radio_usage` (DECISIONS.md). Both files pass the `rustfmt` check of `PORTING.md`.

```rust
// rust/src/services/account/account_rules.rs (only the part this example needs: it has no `use` line)

/// A Quran listening delta: seconds listened and the bytes they implied.
// PORT NOTE: `AccountRules::radioUsage()` returns a rule array. The port declares the same rules on the input struct.
#[laravel::input]
#[validate(anyone)]
pub struct RadioUsageInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(86400).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "الثواني",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub seconds: i64,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(2147483647).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "حجم البيانات",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub bytes: i64,
}
```

```rust
// rust/src/http/handlers/radio_usage.rs

use laravel::auth::Auth;
use laravel::http::NoContent;
use laravel::prelude::*;
use serde_json::json;

use crate::http::responses::envelope::Envelope;
use crate::models::user::User;
use crate::services::account::account_rules::RadioUsageInput;
use crate::services::account::radio_usage;

// Quran listening data-usage accounting.
//
// The client cannot read how many bytes a media element pulled, so it sends a
// *delta* of listening time and the byte count that time implies. Deltas
// rather than totals, because the counter is per user across devices: two
// phones listening at once must both count, which last-write-wins on a total
// cannot do.

pub async fn add(auth: Auth<User>, request: Request) -> laravel::Result<Response> {
  let Some(user) = auth.user().await? else {
    return Ok(Json(json!({ "message": "Unauthenticated." })).with_status(401));
  };

  // PORT NOTE: `request.validate()` and not `Valid<T>`: PHP answers the 401 before it validates.
  let validated: RadioUsageInput = request.validate().await?;

  let delta_seconds = validated.seconds;
  let delta_bytes = validated.bytes;

  // PORT NOTE: `RadioUsage` holds no state, so it is the module `radio_usage` and not an injected argument.
  // TODO(port): take the signature of `radio_usage::add` from the ported file.
  let totals = radio_usage::add(&user, delta_seconds, delta_bytes).await?;

  Ok(Envelope::make(totals).into_response())
}

/// Zero the user's totals. The client clears its own counters alongside.
// PORT NOTE: the PHP `Request` argument is gone: nothing reads the body.
pub async fn clear(auth: Auth<User>) -> laravel::Result<Response> {
  let Some(user) = auth.user().await? else {
    return Ok(Json(json!({ "message": "Unauthenticated." })).with_status(401));
  };

  // TODO(port): set `radio_usage::BYTES_KEY` and `radio_usage::SECONDS_KEY` to 0 in `user.settings` and save (`models.md`).
  let _ = user;

  // No release of the web app reads a body here.
  Ok(NoContent.into_response())
}

// PORT STATUS
//   source:     app/Http/Controllers/RadioUsageController.php (57 lines)
//   confidence: medium
//   todos:      2
//   notes:      the validation part follows verified.md 10.4 and 10.6; radio_usage::add and the settings write follow other units
```

Checks for the test unit, expected from sections 6 and 7 and not run yet: the body `{}` answers `422 {"message":"حقل الثواني مطلوب. (and 1 more error)","code":"validation_failed","errors":{"seconds":["حقل الثواني مطلوب."],"bytes":["حقل حجم البيانات مطلوب."]}}`, and `{"seconds":"x","bytes":1}` answers `حقل الثواني يجب أن يكون عدداً صحيحاً.` for `seconds`.
