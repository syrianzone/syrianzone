# Appendix: request input and validation

Read `PORTING.md` first. This appendix covers `$request->validate()`, the `*Rules` classes, `ValidationException`, request accessors, uploads, and validation inside services and MCP tools.

Citation prefixes: `docs/` is the `laravel-rust` docs folder. `http/` is `laravel-rust-http-0.1.3/src/`. `macros/` is `laravel-rust-validation-macros-0.1.3/src/`. `laravel/` is `laravel-rust-0.1.3/src/`. `core/` is `laravel-rust-core-0.1.3/src/`. `fwt/` is `laravel-rust-0.1.3/tests/`. `probe:N` is line N of `rust/src/probe/validation.rs`, which CI compiled and tested at commit `c0a84cab`.

## 1. What the app uses

Measured on the checkout (grep over `app/`; rule counts are string tokens, so they are approximate).

| PHP idiom | Count | Evidence |
|---|---|---|
| `$request->validate($rules, $messages)` | 161 calls, 62 files. 157 pass a Rules method (82 `XRules::m()`, 57 `$this->rules->m()`, 18 `$rules->m()`). By route verb: 83 POST, 36 GET (section 9.1), 29 PUT, 9 PATCH, 2 DELETE | `app/Http/Controllers/PromisesAdminController.php:95` |
| `*Rules` classes that return rule arrays (shared by HTTP and MCP) | 28 files, 5,726 lines | `app/Services/Promises/PromiseRules.php` |
| `PartialRules::of()` (MCP partial updates) | 1 helper, 7 calls | `app/Support/Validation/PartialRules.php` |
| MCP `ValidatesToolInput::validated()` | 1 trait, every tool | `app/Mcp/Tools/Concerns/ValidatesToolInput.php` |
| `ValidationException::withMessages` | 22 | `app/Support/Agents/ApiTokenIssuer.php:61` |
| `Rule::in` / `Rule::unique` / `Rule::notIn` / `Rule::requiredIf` / `Rule::exists` | 79 / 7 / 6 / 5 / 3 | `app/Services/Civic/CivicRules.php:37` |
| Closure rules `function ($attribute, $value, $fail)` | 7 | `app/Services/Account/AccountRules.php:56` |
| Rules methods that merge or reshape other rule arrays (`[...self::a(), ...self::b()]`, `Arr::except`, `array_map`) | about 20 | `app/Services/Transit/TransitRules.php:310` |
| A constant or a computed number inside a rule string (`'max:'.self::ORDERS_MAX`) | 35 | `app/Services/GovApps/GovAppRules.php:41` |
| Custom message keys `field.rule` | about 280 | `AccountRules::profileMessages()` |
| Global Arabic catalogue and 250 attribute names | 1 file | `lang/ar/validation.php` (locale `ar`, `config/app.php:16`) |
| FormRequest classes, `Validator::make`, after hooks, `validated()`, `safe()`, `confirmed`, `Password::` | 0 | not ported, not documented here |

## 2. The port shape (read this before any row)

| PHP | Rust | Source |
|---|---|---|
| A Rules method `XRules::fooBar(...)` returning an array | A struct `FooBarInput` in the Rules module file (`rust/src/services/x/x_rules.rs`), marked `#[laravel::input]`, one `pub` field for each top-level key, in the PHP key order. PORT NOTE on the struct. Grep the callers first: a method that a GET route validates is `#[laravel::query] pub struct FooBarQuery` (section 9.1) | docs/validation.md#typed-input |
| `XRules::fooBarMessages()` / `messages()` | No function. Each message becomes a `.message("...")` on the rule it names (section 6) | macros/validation/entries.rs:237 |
| A parameter that changes rules but not keys or presence (`$id` to ignore, `$user`, `Rule::requiredIf(fn)`) | `impl ValidatesRequest for FooBarInput` with a `rules` hook (shape in 2.1). The hook calls a plain sync `pub fn foo_bar_rules(rules: Rules, id: Option<i64>) -> Rules` that MCP also calls (section 11). Database lookups stay in the caller | docs/validation.md#adding-rules-from-the-request, http/validation/mod.rs:624 |
| A parameter that changes presence or the key set (`$partial`, `$isUpdate`, `$imageRequired`, `$creating`, `store($module)`) | One struct for each shape that a caller asks for: `FooBarInput` and `FooBarPartialInput` (section 11), or `FooBar<Variant>Input`. A hook adds rules. It cannot change a field type | http/validation/mod.rs:640 |
| A method that merges or reshapes others (`[...self::a(), ...self::b()]`, `Arr::except`, `unset`, `array_map` that drops `unique:`) | A new struct that repeats the fields, in the merged key order. Do not use `#[serde(flatten)]`: it needs a manual `Validate`. PORT NOTE names the source methods | laravel/validation/mod.rs:51 |
| `$request->validate(XRules::fooBar())` in a handler | Last argument `Valid(validated): Valid<FooBarInput>` | docs/validation.md#handling-the-request, http/validation/mod.rs:3076 |
| The same, when the handler also needs the `Request` | Last argument `input: ValidRequest<FooBarInput>`, then `let (validated, request) = input.into_parts();` | http/validation/mod.rs:3134, 3146 |
| The same, when PHP code runs before `validate()` and can return early (a null-user 401, a 404 lookup, a size guard) | Last argument `request: Request`, then `let validated: FooBarInput = request.validate().await?;` at the same line as PHP | http/validation/request.rs:83 |
| `$validated['k']` | `validated.k` | |

`Valid<T>` runs authorization and validation in the extractor, before the first line of the handler. A guest with a bad body then gets 422 where PHP gave 401. Use `request.validate()` whenever PHP returns before `validate()`.

Imports. `laravel::prelude::*` brings `Valid`, `Query`, `Json`, `Request` and `DatabaseRules` (laravel/prelude.rs). Import the others by name: `use laravel::validation::{InvalidInput, Rule, Rules, Sometimes, ValidRequest, Validate, ValidatesRequest, invalid};`. `Validate` must be in scope to call `FooBarInput::declared_rules()`.

### 2.1 Authorization on every input struct

| Case | Rust | Source |
|---|---|---|
| Every input struct that a handler validates (the app has no FormRequest, so no PHP `authorize()`) | `#[validate(anyone)]` under `#[laravel::input]`. Route middleware still does auth, see `auth.md` | docs/validation.md#authorizing-the-request |
| Input struct that also needs a `rules` hook | No `anyone` attribute (two impls do not compile). Write `impl ValidatesRequest` as below | docs/validation.md#request-hooks |
| Nested struct or list item struct | `#[laravel::input]` only. No authorization attribute | docs/validation.md#nested-objects |
| `#[laravel::query]` struct | No authorization attribute. `anyone` on a query struct does not compile | macros/validation/mod.rs:456 |
| `authenticated`, `authorize(Policy::m, ...)` | Do not use. It adds behavior PHP did not have (a guest gets 401 or a redirect from the extractor) | http/validation/mod.rs:569 |

A missing declaration does not compile (`ValidatesRequest` is required by `Valid`, `ValidRequest`, `request.validate`). `authorize` returning false gives `403 "This action is unauthorized."` before validation (http/validation/request.rs:90).

The hook. It gets `&self` (the decoded input) and the request, and nothing else. Read what PHP passed to the Rules method from them:

```rust
impl ValidatesRequest for CrossingInput {
  async fn authorize(_request: &Request) -> laravel::Result<bool> {
    Ok(true)
  }

  async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules> {
    Ok(crossing_rules(rules, request.route_as::<Option<i64>>("id")?))
  }
}
```

| PHP value | In the hook | Source |
|---|---|---|
| A route parameter (`$id`) | `request.route_as::<i64>("id")?`, or `::<Option<i64>>` when the route may lack it. Text: `request.route("id")` | http/routing/request.rs:66, 89 |
| A route model (`?Promise $promise`) | `request.model::<Promise>("promise").await?` (404 when missing, found once for each request) | http/routing/request.rs:137 |
| `$user`, `request()->user()` | `request.user::<User>().await?` gives `Option<User>` | http/auth/request.rs:27 |
| `request()->input('kind')` | `self.kind` | docs/validation.md#adding-rules-from-the-request |
| A rule added under a condition | `async fn rules(&self, request: &Request, mut rules: Rules)`, then `if cond { rules = rules.field("k", [Rule::required().message("...")]); }` and `Ok(rules)` | http/validation/mod.rs:1107 |

## 3. Field types and presence

`TrimStrings` and `ConvertEmptyStringsToNull` run by default, so `""` arrives as null (docs/validation.md#optional-fields).

Presence. Take the presence rules of the PHP rule list, then the type from the second table.

| PHP presence rules | Rust field type | Notes |
|---|---|---|
| `required` | `T` plus the `required` rule | `required` stops the field's later rules, as in PHP (docs/validation.md#presence-and-acceptance) |
| `nullable` alone | `Option<T>` when the code reads the key (`$validated['k'] ?? null`). `Sometimes<Option<T>>` when a caller passes the validated array whole to `create`, `update`, `fill`, a service or `array_merge` | PHP leaves a missing key out of `$validated`, so the column keeps its value. `Option` decodes a missing key as `None` and writes NULL (docs/validation.md#fields-a-request-may-leave-out) |
| `sometimes`, or no presence rule at all (`'boolean'`, `'string\|max:50'`) | `Sometimes<T>` (`use laravel::validation::Sometimes`) | A missing field skips every rule (core/validation/sometimes.rs:44). An explicit null fails in both. PHP prints the type message. Rust prints the English `The k field is required.` (http/validation/typed.rs:473, http/validation/mod.rs:2862). For a scalar `T` add `required.message("<type message>")`: it prints the PHP text and accepts the same values. Not on a list or a struct, where `required` also rejects `[]` |
| `sometimes`, `nullable` | `Sometimes<Option<T>>` | |
| `sometimes`, `required` | `Sometimes<T>` plus `required` | means "not empty if sent" |
| `present` | `T` plus `present` (`Option<T>` only when PHP also has `nullable`) | |

Read a `Sometimes` field with `x.present()` (`Option<&T>`), `x.is_missing()`, `x.is_null()`, or `match x { Sometimes::Present(v) => .., Sometimes::Missing => .. }` (core/validation/sometimes.rs:53 to 71).

| PHP type rule | Rust type | Notes |
|---|---|---|
| `string` | `String`, no rule. Add `invalid = "<string message>"` | The derive adds a hidden string check that prints `invalid` (macros/validation/entries.rs:471, probe:229) |
| `integer` | `i64` (or the model column type), no rule. `invalid = "<integer message>"`. Text `"5"` decodes | http/validation/typed.rs:516 |
| `numeric` | `f64`, or `laravel::numeric::Decimal` for a decimal column. `invalid = "<numeric message>"` | docs/validation.md#decimal-places-and-multiples |
| `boolean` | `bool`. `invalid = "<boolean message>"` | http/validation/presence.rs:168 |
| `array` with `x.*` rules | A list is `Vec<T>` (section 5). A keyed map (`tiers`, `attributes`, `ranges`) is `indexmap::IndexMap<String, T>`, which keeps the submitted key order (`php-to-rust.md`, crate C1; never `HashMap`). PHP `x.*` takes both. Rust does not: a `Vec` rejects `{"a": 1}`. Read the React page, the Pest test or the model cast to see which one the client sends. If you cannot tell, write `TODO(port)` | docs/validation.md#nested-objects, macros/validation/mod.rs:678, http/validation/typed.rs:797 |
| `array` with `x.key` rules (`settings`, `document`) | Nested `#[laravel::input]` struct. A key with no rule is dropped, as PHP drops it from `$validated`. `max:N` on it is `max_items(N)`, which counts the submitted keys | docs/validation.md#nested-objects, http/validation/collections.rs:16 |
| `array` with no child rule (`payload`, widget `c`, `answers`) | NO EQUIVALENT type: a typed map rejects a JSON list, and PHP takes both. `serde_json::Value` (`Option<serde_json::Value>` with `nullable`) plus the custom rule `ArrayValue` of section 8. `required`, `min_items` and `max_items` work on it | http/validation/decoded.rs:438, 1297, http/validation/collections.rs:165 |
| `array:min,max` | `allowed_keys("min", "max")` on the struct or map field. On list items: `each(allowed_keys("min", "max"))` | docs/validation.md#nested-objects, fwt/validation_shapes.rs:113 |
| file rules | `UploadedFile` / `Option<UploadedFile>` / `Vec<UploadedFile>` (`use laravel::http::UploadedFile`) | docs/validation.md#files |

Fields are `pub`. Keep serde names equal to the PHP keys; for camelCase keys (`buttonText`) use `#[serde(rename = "buttonText")] pub button_text: ...`. A key that is a Rust keyword is a raw identifier with no rename: `pub r#type: String`, `pub r#ref: Option<String>`. Rule references (`required_with(x)`) name the Rust field, not the input key (docs/validation.md#conditional-rules).

## 4. Rule map

`#[validate(...)]` rule names are fixed (macros/validation/builtins.rs:37 to 147), and their arguments are literals. Any other Rust expression in the attribute is a rule too, so a `Rule` constructor takes a constant: `Rule::max_length(MAX).message("...")` (macros/validation/entries.rs:136, probe:237). Add the Arabic `.message(...)` from section 6 to every rule. Keep the PHP order of the rules.

| PHP rule | Count | Rust `#[validate(...)]` |
|---|---|---|
| `required` | 180 | `required` |
| `max:N` on a string | 380 total `max` | `max_length(N)` (counts characters, like `mb_strlen`) |
| `max:N` with `integer` / `numeric` | | `max_value(N)` |
| `max:N` with `array` | | `max_items(N)` |
| `max:N` on a file / `image` | | `max_kilobytes(N)` |
| `min:N` | 72 | same split: `min_length`, `min_value`, `min_items`, `min_kilobytes` |
| `'max:'.self::X`, `'between:'.$a.','.$b` (a constant or a computed number) | 35 | A rule expression: `Rule::max_length(DESCRIPTION_MAX).message("...")`, `Rule::max_items(ORDERS_MAX)`, `Rule::max_value(x)`, `Rule::between(lat_min(), lat_max())`. Lengths and counts take `usize` (http/validation/rules.rs:303, 1229). For a constant of another unit whose Rust path you cannot verify: the literal number, and a PORT NOTE that names the constant |
| `between:a,b` numeric | 14 | `between(a, b)` (both literals; `-90` is fine). On a string (0 uses): `min_length(a), max_length(b)` with both numbers written in the message |
| `size:N` on a string | 1 | `min_length(N), max_length(N)`, both with the `size.string` message, `:size` written as the number |
| `in:a,b` / `Rule::in(['a', 'b'])` | 13 / 6 | `one_of("a", "b")`. String literals only, also for numbers: `one_of("0", "1")`. `in` is a Rust keyword and does not parse (macros/validation/entries.rs:132) |
| `Rule::in(X)`, `'in:'.implode(',', X)`, where `X` is a constant, a function call or a spread (`Model::CONST`, `self::kinds()`, `[...X, 'all']`) | about 80 | A rule expression in the attribute, with `use laravel::validation::Rule;`: `Rule::one_of(Promise::VENUES).message("...")`, `Rule::one_of(kinds()).message("...")`, `Rule::one_of(STATUSES.into_iter().chain(["all"])).message("...")`. The argument is any `IntoIterator` of `&str` or `String`: `[&str; N]`, `Vec<&str>`, `Vec<String>`. A `&[&str]` slice yields `&&str`, which does not convert: write `X.iter().copied()`. The expression runs on every request and is sync, so a list from the database goes in the `rules` hook (http/validation/rules.rs:308, 1437, probe:237) |
| `Rule::notIn([...])` | 6 | `not_one_of(...)`, or `Rule::not_one_of(vec)` in the hook when the list holds `$id` |
| `exists:t,c` | 45 | `exists("t", "c")`. Always the table form: it is the PHP rule, and it does not depend on the model file of another unit. Type the field as the column in `database/migrations` (many keys are strings: `cities.id`, `routes.id`, `polls.id`) |
| `Rule::exists('t','c')->where('k','v')->whereNull('d')` | 2 | `exists("t", "c", filter = col("k").eq("v") & col("d").is_null())` with `use laravel::db::col;` (docs/validation.md#filtering-rows) |
| `unique:t,c` | 9 | `unique("t", "c")` |
| `Rule::unique('t','c')->ignore($id)`, `'unique:t,c,'.$id` | 7, 2 | In the hook: `rules.field("slug", [Rule::from(Rule::unique_in::<String>("t", "c").ignore(id).message("..."))])`. The first argument is the input key. `::<String>` is the Rust type of the field. `id` is `Option<i64>` or `Option<String>`, and `None` ignores nothing. The ignore column is `id` unless `.ignore_column("c")` names another. Hook rules run after the declared ones: if PHP lists rules after the unique rule, move them to the hook too (laravel/validation/database.rs:142, 193, 242) |
| `regex:/^p$/`, `regex:#^p#i` | 21 | `regex(r"\Ap\z")`. Drop the delimiters (`/`, `#`, `~`), `^` to `\A`, `$` to `\z`, flag `i` to a leading `(?i)`, `\d` to `[0-9]` (Rust `\d` also matches Arabic-Indic digits, PCRE without `/u` does not). `\/` may stay |
| Look-ahead `(?!` in `SiteSettingsRules::LINK` and `TARGET`, `CompassEditor::IMAGE_PATH_PATTERN`, `GuessWhoEditor::IMAGE_PATH_PATTERN`, `PollRules::IMAGE_URL_PATTERN` | 5 patterns | NO EQUIVALENT: Rust regex has no look-around, and the attribute then does not compile (macros/validation/builtins.rs:236). `/(?!/)` becomes `/(?:[^/]\|\z)`. `(?!.*\.\.)` leaves the pattern and becomes a second rule `not_regex(r"\.\.")` with the same message. `IMAGE_URL_PATTERN`: a custom rule (section 8) that accepts text that starts with `http://` or `https://`, or that neither starts with `//` nor matches `\A[A-Za-z][A-Za-z0-9+.\-]*:`. PORT NOTE on each |
| `regex:` . CONST without look-around (`LINK_PATTERN`, `X_HANDLE_PATTERN`, `SPECTRUM_PATTERN`) | 5 | literal copy of the pattern, PORT NOTE naming the constant |
| `not_regex:~[\x00-\x1F\x7F\\\\]~` | 2 | `not_regex(r"[\x00-\x1F\x7F\\]")` |
| `url` / `url:http,https` / `url:https` | 24 / 24 / 1 | `url` / `url("http", "https")` / `url("https")`. PORT NOTE on a bare `url`: PHP takes every registered scheme (`ftp://`), Rust takes http and https only (macros/validation/builtins.rs:263) |
| `date` | 21 | `date` on a `String` field. Accepts only `YYYY-MM-DD`; PHP accepts any `strtotime` text, also a date with a time. PORT NOTE |
| `date_format:Y-m-d` | 18 | `date_format("%Y-%m-%d")` (PHP `H:i:s` is `%H:%M:%S`) |
| `after_or_equal:field` | 1 | `after_or_equal(field)`. It works on two `String` fields that hold `YYYY-MM-DD` (http/validation/dates.rs:88, 181). `:date` prints the label of the other field, as PHP does |
| `after_or_equal:` . a date, `before_or_equal:` . today | 7 | NO EQUIVALENT (rules take a field, `*_today` uses UTC). Custom rule `DateBound`, section 8 |
| `starts_with:http://,https://` | 9 | `starts_with("http://", "https://")` |
| `required_with:f` / `required_without:f` on a sibling | 3 / 10 | `required_with(f)` / `required_without(f)` |
| `required_with:<parent>` on a child (`'faqs.*.q' => 'required_with:faqs'`, `items.*.subCategories.*.title`, `geojson.features`) | 6 | `required` on the child field: a child exists only when the parent does. Message: the `required_with` text, with `:values` written as the label of the parent. A rule can name only fields of its own struct (macros/validation/builtins.rs:781) |
| `required_if:type,progress` / `required_unless:type,progress` | 1 / 1 | `required_if(r#type, "progress")` / `required_unless(r#type, "progress")` |
| `Rule::requiredIf(fn () => ...)` | 5 | field `Option<T>`. In the hook (2.1): `if cond { rules = rules.field("k", [Rule::required().message("...")]); }` |
| `alpha_dash` | 9 | `alpha_dash` |
| `image` | 20 | `image` (JPEG, PNG, GIF, BMP, WebP by content; SVG fails, as in PHP 11+) |
| `mimes:jpg,jpeg,png,webp` | 5 | `mimes("jpg", "jpeg", "png", "webp")` (content-based) |
| `'mimes:'.implode(',', AssetRules::ALLOWED_EXTENSIONS)` | 1 | The list holds `txt`, `csv` and `json`. They have no signature, so `mimes` rejects them (docs/validation.md#files). NO EQUIVALENT: a custom rule (section 8) that accepts `file.extension()` in the list, or, when `file.extension()` is `None`, `file.client_extension()` in `txt`, `csv`, `json`. PORT NOTE |
| `file` | 8 | `file` |
| `dimensions:max_width=..` | 10 | NO EQUIVALENT. Custom rule `Dimensions`, section 8 |
| `present` | 3 | `present` |
| `timezone` / `uuid` / `json` / `email` / `list` | | same name |
| `distinct` on `x.*` | 2 | `distinct` on the list field, outside `each(...)`. The error key is `x`, where PHP has `x.N`. PORT NOTE (probe:82) |
| `different:route_a_id` | 2 | `different(route_a_id)` |
| `nullable`, `sometimes`, `string`, `integer`, `numeric`, `boolean`, `array` | | the field type, section 3 |
| closure `function ($attribute, $value, $fail)` | 7 | custom `ValidationRule`, section 8 |

## 5. Nested arrays and wildcards

A `Rules` field name can be a dotted path to one nested value (`settings.theme`, `items.0.id`). It cannot hold `*` (http/validation/mod.rs:1027, 1797, 2941), and the derive rejects a dotted input name (macros/validation/mod.rs:127). Wildcards become types.

| PHP | Rust |
|---|---|
| `'groups' => 'required\|array'`, `'groups.*.id' => 'required\|integer'` | `pub groups: Vec<GroupOrderGroupsItem>` with `#[validate(required.message(..))]`; `#[laravel::input] pub struct GroupOrderGroupsItem { #[validate(required.message(..))] pub id: i64 }`. Item name: input struct name without `Input`, then the field in PascalCase, then `Item`. A nested object has the same name without `Item` |
| `'tags.*' => 'string\|max:50'` | `pub tags: Vec<String>` with `#[validate(each(max_length(50).message("...")))]` |
| `'ids' => 'required\|array\|max:200'`, `'ids.*' => 'integer\|exists:t,id'` | `#[validate(required.message(..), max_items(200).message(..), each(exists("t", "id").message("...")))] pub ids: Vec<i64>` (one query for each item). Copy the PHP rules only: no `bail` and no `max_items` that PHP does not have |
| `'tiers' => 'required\|array:S,A,B,C,D,F'`, `'tiers.*' => 'array\|list\|max:N'`, `'tiers.*.*.pos' => ...` (`PollRules::ballot`, a keyed map of lists) | `#[validate(required.message(..), allowed_keys("S", "A", "B", "C", "D", "F").message(..), each(list.message(..), max_items(N).message(..)))] pub tiers: IndexMap<String, Vec<BallotTiersItem>>`. `each` rules on a list of lists, and child rules two levels down, pass in the framework tests (fwt/validation_membership.rs:181, fwt/validation.rs:1799). `each` inside `each` does not parse (macros/validation/entries.rs:161) |
| `'settings.customLinks.*.url' => ...` | nested struct `pub settings: SettingsSettings` with `#[serde(rename = "customLinks")] pub custom_links: Sometimes<Option<Vec<SettingsSettingsCustomLinksItem>>>` (presence as in section 3) |
| error key `groups.0.id` | the same key, built by the framework (docs/validation.md#validating-lists) |
| `Arr::except` on the validated array | build the struct without those fields |

## 6. Messages, labels, Arabic parity

The app locale is `ar`. Every PHP message without a custom text comes from `lang/ar/validation.php`, and `tests/Feature/ValidationMessagesTest.php` asserts the Arabic text. Laravel Rust has only English defaults and no translation hook (http/validation/messages.rs:215). Parity therefore needs a literal Arabic message on every rule. DECISION NEEDED (D1) may replace this with a helper; until then follow this section.

Rules:
1. Each rule gets `.message("...")`. Text: the PHP custom message for `field.rule` if one exists, else the catalogue row below. String literals only (macros/validation/entries.rs:251).
2. A PHP custom message for a type rule (`field.string`, `.integer`, `.numeric`, `.boolean`, `.array`) goes in `invalid = "..."`. Else `invalid` gets the catalogue text of that type rule. When PHP has no type rule on the field (`'required\|exists:t,id'`, `['required', Rule::in(..)]`), `invalid` gets the message of the first PHP rule after the presence rules: that rule is the one a wrong type fails in PHP.
3. If the key is in the `attributes` map of `lang/ar/validation.php` (wildcard keys like `co_speakers.*.speaker_ref` go on the item struct field), add `label = "<Arabic>"`. For `each(...)` items chain `.label("...")` onto `each(...)`. No entry: no label. Rust then prints the field name with `_` as space, as PHP does (http/validation/messages.rs:136).
4. Placeholders `:attribute :min :max :other :value :values :date` are filled by Rust. A rule fills only its own: `min_length` fills `:min` and not `:max`, `required` fills none, and a placeholder that is not filled stays in the text (http/validation/messages.rs:186). `:size` does not exist: write the number. `:format` would print `%Y-%m-%d`: write `Y-m-d`.
5. A `field.uploaded` message (3 keys) has NO EQUIVALENT: an upload over the limit is a 413 from the framework before the handler (section 10). Leave it out with a PORT NOTE.

Copy byte for byte:

| Rust rule | Arabic `.message(...)` text |
|---|---|
| `required` | `حقل :attribute مطلوب.` |
| `invalid` for `String` | `حقل :attribute يجب أن يكون نصاً.` |
| `invalid` for integers | `حقل :attribute يجب أن يكون عدداً صحيحاً.` |
| `invalid` for `f64` / `Decimal` | `حقل :attribute يجب أن يكون رقماً.` |
| `invalid` for `bool` | `حقل :attribute يجب أن يكون صواباً أو خطأً.` |
| `invalid` for `Vec` / map / struct | `حقل :attribute يجب أن يكون مصفوفة.` |
| `max_length` / `min_length` | `حقل :attribute يجب ألا يتجاوز :max حرفاً.` / `حقل :attribute يجب ألا يقل عن :min حرفاً.` |
| `max_value` / `min_value` | `حقل :attribute يجب ألا يزيد على :max.` / `حقل :attribute يجب ألا يقل عن :min.` |
| `max_items` / `min_items` | `حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر.` / `حقل :attribute يجب أن يحتوي على :min من العناصر على الأقل.` |
| `max_kilobytes` / `min_kilobytes` | `حقل :attribute يجب ألا يزيد حجمه على :max كيلوبايت.` / `حقل :attribute يجب ألا يقل حجمه عن :min كيلوبايت.` |
| `between` (numeric) | `حقل :attribute يجب أن يكون بين :min و :max.` |
| `between` on a string (on both rules, with the two numbers written in place of `:min` and `:max`) | `حقل :attribute يجب أن يكون طوله بين :min و :max حرفاً.` |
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
| `accepted` / `present` / `distinct` | `حقل :attribute يجب أن يكون مقبولاً.` / `حقل :attribute يجب أن يكون موجوداً.` / `حقل :attribute مكرر.` |
| `timezone` / `uuid` / `json` / `list` | `حقل :attribute يجب أن يكون منطقة زمنية صالحة.` / `حقل :attribute يجب أن يكون UUID صالحاً.` / `حقل :attribute يجب أن يكون نصاً صالحاً بصيغة JSON.` / `حقل :attribute يجب أن يكون قائمة.` |
| `email` / `different` | `حقل :attribute يجب أن يكون بريداً إلكترونياً صالحاً.` / `حقل :attribute يجب أن يختلف عن حقل :other.` |
| `Dimensions` (custom) | `أبعاد :attribute غير صالحة.` |
| any other rule | copy the key's line from `lang/ar/validation.php` |

Example: `'id' => 'required|string|max:64'` with attribute `'id' => 'المعرّف'` gives `#[validate(required.message("حقل :attribute مطلوب."), max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), label = "المعرّف", invalid = "حقل :attribute يجب أن يكون نصاً.")] pub id: String`, which renders `حقل المعرّف مطلوب.`

## 7. The 422 response

| Aspect | Laravel PHP | Laravel Rust | Parity |
|---|---|---|---|
| Body | `{"message", "errors": {field: [msgs]}}` | the same keys and order (http/validation/invalid_input.rs:166) | same |
| `message` | first message, plus ` (and 1 more error)` / ` (and N more errors)`; English suffix because the app has no `lang/ar.json` | the same text (http/validation/invalid_input.rs:139 to 152) | same |
| Nested keys | `items.0.id` | `items.0.id` | same |
| `errors` order | rule array key order | struct field order; a field that fails only its type check is appended after all rule errors (http/validation/mod.rs:2862) | declare fields in PHP key order. A test on `message` can differ when the first error is a pure type error: add an explicit rule (for example `string`) to that field |
| JSON or redirect | JSON when `expectsJson()` or path `api/*` without `X-Inertia` (`bootstrap/app.php:135`) | JSON when the route is in the api group, or `wants_json`, or ajax that is not Inertia (http/routing/request.rs:13) | an Inertia request to an api-group route gets JSON in Rust. Report any such route as `TODO(port)` |
| Web or Inertia form | redirect back, errors in session | redirect back, Inertia `errors` prop (docs/inertia.md#validation-errors) | see `inertia.md` |
| `throw ValidationException::withMessages(['f' => 'm'])` | 422 | `invalid!(f => "m");` (`use laravel::validation::invalid;`) or a dotted name in quotes (http/validation/invalid_input.rs:252) | same body |
| Several messages collected | `withMessages([...])` | `let mut errors = InvalidInput::new(); errors.add("f", "m"); return Err(errors.into());` (http/validation/invalid_input.rs:71) | same |

## 8. Custom rules

| PHP | Rust | Source |
|---|---|---|
| closure `function ($attribute, $value, $fail) use ($user)` | a struct that owns what the closure captured, `impl ValidationRule`, placed in the Rules module file. Return `Err(RuleError::invalid("<PHP $fail text>"))` for a literal message (`field.reject(..)` replaces `:word` placeholders). Add it in the `rules` hook: `Rule::custom(EmailUnchanged { email: user.email.clone() })` | http/validation/mod.rs:896, http/validation/rule_error.rs:33, docs/validation.md#custom-rules |
| a closure that captures nothing | the struct directly in the attribute: `#[validate(CustomLinksSize)]` | docs/validation.md#custom-rules |
| `dimensions:min_width=64,max_width=6000,...` | `pub struct Dimensions { min_width: Option<u32>, max_width: Option<u32>, min_height: Option<u32>, max_height: Option<u32> }`, reading `field.value.and_then(InputValue::as_file)`, then the header of `file.path()` with crate `imagesize`. Write it once in `rust/src/support/validation/dimensions.rs` (coordinator) | http/http/input.rs:128, http/http/upload.rs:162 |
| `after_or_equal:<literal date>`, `before_or_equal:` . today | `pub struct DateBound { pub after_or_equal: Option<Date>, pub before_or_equal: Option<Date> }`, built in the hook from the PHP values; reject with `Message::new("حقل :attribute يجب أن يكون تاريخاً في :date أو بعده.").with("date", d.to_string())` | http/validation/messages.rs:71 |

A custom rule skips missing, blank and null values unless `fn implicit(&self) -> bool { true }`, the same as a PHP closure rule (http/validation/mod.rs:906). Rules are `async`; a database query inside uses `?`.

## 9. Request accessors

The body and the query string are separate in Laravel Rust. `Valid<T>`, `request.parse()`, `request.validate()` read the body only. `Query<T>` and `request.query()` read the query string only (docs/requests.md#query-string-input). PHP `input()` merges both.

| PHP | Count | Rust |
|---|---|---|
| `$request->query('k')`, `->query('k', $d)` | 39 | `#[laravel::query]` struct, field `pub k: Option<String>` or `#[default = d]`, handler argument `Query(q): Query<KQuery>` (any position). In a helper that has `&Request`: `request.query::<KQuery>().await?` (http/validation/request.rs:222) |
| `$request->file('k')`, `->hasFile('k')` | 16, 1 | field `pub k: Option<UploadedFile>` on the input struct; `.is_some()` |
| `$request->input('k')` on a POST body | 15 | a field of the input struct; with no PHP rule, `pub k: Option<T>` with no `#[validate]` |
| `$request->input('k')` on a GET | | field of the `#[laravel::query]` struct |
| `$request->has('k')` | 11 | `Sometimes<T>` field, `!k.is_missing()`. PHP `has` is true for null; `Sometimes<Option<T>>` keeps that |
| `$request->boolean('k')` | 7 | body: `#[serde(default)] pub k: bool` (an invalid value is a 422 in Rust, `false` in PHP: PORT NOTE). Query: `#[default] k: bool`, bad value falls back to false like PHP |
| `$request->filled('k')` | 1 | `k.is_some()` (blank text is already null) |
| `$request->only([...])` | 2 | the input struct with those fields |
| `$request->all()`, `->except([...])` | 2, 1 | `let all: serde_json::Map<String, serde_json::Value> = request.parse()?;` then `remove` keys. Body only, no files (http/validation/request.rs:174, http/validation/decoded.rs:1303) |
| `$request->integer()`, `->string()`, `->validated()`, `->safe()` | 0 | |

### 9.1 GET endpoints that validate the query string

PHP validates query filters with `$request->validate()` and answers 422 (tests: `tests/Feature/PublicApiQueryValidationTest.php:32`, `WeatherTest.php:57`, `PlacesAdminTest.php:122`). `Query<T>` drops a bad optional field silently and answers 400 for a bad required field (http/validation/query.rs:58). NO EQUIVALENT. DECISION NEEDED (D2). Until decided, write the filter struct as `#[laravel::query]` with the PHP rules and Arabic messages, and call the planned helper:

```rust
let filters: HotelFiltersQuery = crate::support::validation::strict_query(&request).await?; // TODO(port): helper pending (D2)
```

Planned helper body (coordinator): parse `request.uri().query()` PHP-style (`a[]=1`, `a[b]=2`) into a `serde_json::Map`, run `T::declared_rules().validate(&map).await?` (422 with the struct's messages), then `request.query::<T>().await` to decode (http/http/request.rs:421, http/validation/mod.rs:1362).

## 10. Uploads and body limits

| PHP | Rust | Source |
|---|---|---|
| `'avatar' => 'required\|image\|mimes:...\|max:4096'` | `#[validate(required.message(..), image.message(..), mimes("jpg", ..).message(..), max_kilobytes(4096).message(..))] pub avatar: UploadedFile` | docs/validation.md#files |
| `nullable\|image` | `Option<UploadedFile>` | |
| `$file->store('dir', 'r2')` | `file.store("dir").disk("r2").await?` | docs/requests.md#keeping-uploaded-files |
| `getClientOriginalName()`, `getSize()`, `getMimeType()`, `extension()` | `client_name()`, `size()`, `content_type()`, `extension()` (content-based, `None` for text formats) | http/http/upload.rs:119 to 155 |
| `file_get_contents($file->path())` | `file.bytes().await?` | http/http/upload.rs:171 |
| PHP `upload_max_filesize` | Rust: multipart 16 MB, JSON or form body 2 MB, 1,000 fields, 20 files; larger is 413 before the handler. A route with `max:51200` needs `.middleware(LimitUploads::megabytes(51))` (`use laravel::http::middleware::LimitUploads`). Report it as a route change | docs/middleware.md#body-size |

## 11. Partial updates and validation outside HTTP

| PHP | Rust | Source |
|---|---|---|
| `PartialRules::of(XRules::foo())` (top-level fields become `sometimes`, `required` removed, nested rules kept) | a second struct `FooPartialInput`: every top-level field `Sometimes<T>` (or `Sometimes<Option<T>>` when PHP had `nullable`), no `required`, other rules and nested item structs unchanged. A `Fill` struct skips `Missing` fields | docs/validation.md#fields-a-request-may-leave-out, docs/models.md#updating-only-the-fields-a-request-sends |
| A service throws `ValidationException::withMessages` | the service returns `laravel::Result<T>` and uses `invalid!(...)`; the handler propagates with `?` | http/validation/invalid_input.rs:215 |
| A caller catches it (MCP) | `if let Some(errors) = error.downcast_ref::<InvalidInput>() { ... }` | docs/errors.md#inspecting-errors |
| MCP `$this->validated($request)` (tool arguments, no HTTP request) | `let rules = FooInput::declared_rules(); let rules = foo_rules(rules, id); rules.validate(&args).await?;` then `let input: FooInput = serde_json::from_value(Value::Object(args))?;`. `args` is the `serde_json::Map` of the tool call. Type errors (text for an `i64`) surface as a serde error, not a field message: DECISION NEEDED (D4) | http/validation/mod.rs:293, 1362 |
| MCP `sharedRules()` (`confirm` required boolean) | `rules.field("confirm", [Rule::required().message("...")])` before `validate` | http/validation/mod.rs:1107 |
| MCP `validatedWithout($request, 'f')` | NO EQUIVALENT: `Rules` cannot remove a field. Port the tool with its own struct without `f` | |
| `McpToolContractTest` (schema equals rules) | NO EQUIVALENT: `Rules` has no public field listing. See `mcp.md` | http/validation/mod.rs:1042 |
| A rule that reads the request (`unique(.., ignore = user)`, `current_password`, route filters) under `Rules::validate` | fails with 500. Pass the user or id explicitly with `Rule::unique_in(..).ignore(id)` | laravel/validation/mod.rs:124 to 134 |

## 12. Gotchas that break silently

1. `Valid<T>`, `ValidRequest<T>`, `Request`, `Json<T>` read the body: only one per handler, as the last argument. `Query<T>`, `Auth<User>`, `Authenticated<User>`, `Inject<T>` come first (docs/validation.md#handling-the-request).
2. Never use Axum's `Form`, `Json` or `Query`; `laravel::prelude::*` brings Laravel's `Query` and `Json` (rust/.agents/skills/validation-and-input/SKILL.md).
3. Messages, labels and `invalid` must be string literals. A `const` does not compile in the attribute. In the `rules` hook, `Rule::...().message(String)` takes any string (http/validation/rules.rs:277).
4. Hook rules are added after the declared rules of that field, never instead of them (docs/validation.md#request-hooks). Do not declare a rule in the attribute that the hook also adds.
5. The hook runs only when every field decoded. With a decode error, only the declared rules run (http/validation/mod.rs:632). A hook-only `required` on a non-`Option` field then shows the English decode message. Make hook-required fields `Option<T>`.
6. Rule references use Rust field names (`r#type` for `type`); `Rules` built by hand use input names (laravel/validation/mod.rs:105).
7. `bool` decoding accepts `"on"`, `"yes"`, `"true"`; PHP `boolean` rejects them (http/validation/presence.rs:168). PORT NOTE, no fix.
8. `regex` matches anywhere unless anchored with `\A` and `\z` (docs/validation.md#regular-expressions).
9. `exists`/`unique` with `Model::column` fail to compile when the field type differs from the column type (docs/validation.md#database-records). Use the table form `exists("t", "c")` when no model exists yet.
10. `Valid<T>` ignores input fields the struct does not declare. Code that later reads an unvalidated key needs that key as a field.
11. `required` on a `Vec` rejects an empty list, as PHP `required|array` does.
12. `current_password`, `ignore = user`, `route::<M>()` filters need a session or a guard user; MCP routes have neither (auth.md section 4).

## 13. Worked example

`app/Http/Controllers/RadioUsageController.php` (57 lines) with `AccountRules::radioUsage()` (`'seconds' => 'required|integer|min:0|max:86400'`, `'bytes' => 'required|integer|min:0|max:2147483647'`). PHP returns 401 before `validate()`, so the handler uses `request.validate()` (section 2). Labels come from `lang/ar/validation.php` (`seconds`, `bytes`). Formatted with rustfmt.

```rust
// rust/src/services/account/account_rules.rs (only the part this example needs)

use laravel::prelude::*;

/// `AccountRules::radioUsage()`. PORT NOTE: a Rules method becomes an input struct named `<Method>Input`.
#[laravel::input]
#[validate(anyone)]
pub struct RadioUsageInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(86400).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "الثواني",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً.",
  )]
  pub seconds: i64,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(2147483647).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "حجم البيانات",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً.",
  )]
  pub bytes: i64,
}

// rust/src/http/handlers/radio_usage.rs

use laravel::auth::Auth;
use laravel::prelude::*;
use serde_json::json;

use crate::http::responses::envelope::Envelope;
use crate::models::user::User;
use crate::services::account::account_rules::RadioUsageInput;
use crate::services::account::radio_usage::RadioUsage;

// Quran listening data-usage accounting.
//
// The client cannot read how many bytes a media element pulled, so it sends a
// delta of listening time and the byte count that time implies. Deltas rather
// than totals, because the counter is per user across devices.

pub async fn add(auth: Auth<User>, usage: Inject<RadioUsage>, request: Request) -> laravel::Result<Response> {
  let Some(user) = auth.user().await? else {
    return Ok((StatusCode::UNAUTHORIZED, Json(json!({ "message": "Unauthenticated." }))).into_response());
  };

  // PORT NOTE: `request.validate()` instead of `Valid<T>`, so a guest gets the 401 before validation runs, as in PHP.
  let validated: RadioUsageInput = request.validate().await?;

  let delta_seconds = validated.seconds;
  let delta_bytes = validated.bytes;

  // TODO(port): signature of RadioUsage::add comes from the services port.
  let totals = usage.add(&user, delta_seconds, delta_bytes).await?;

  // TODO(port): Envelope::make signature comes from the http/responses port.
  Ok(Envelope::make(totals).into_response())
}

/// Zero the user's totals. The client clears its own counters alongside.
pub async fn clear(auth: Auth<User>) -> laravel::Result<Response> {
  let Some(user) = auth.user().await? else {
    return Ok((StatusCode::UNAUTHORIZED, Json(json!({ "message": "Unauthenticated." }))).into_response());
  };

  // TODO(port): set RadioUsage::BYTES_KEY and RadioUsage::SECONDS_KEY to 0 in user.settings and save, per models.md.
  let _ = user;

  // No release of the web app reads a body here.
  Ok(StatusCode::NO_CONTENT.into_response())
}

// PORT STATUS
//   source:     app/Http/Controllers/RadioUsageController.php (57 lines)
//   confidence: medium
//   todos:      3
//   notes:      validation is verified; RadioUsage::add, Envelope::make and User::settings follow other appendices
```
