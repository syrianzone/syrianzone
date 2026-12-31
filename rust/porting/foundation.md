# Foundation: the shared files and their contract

Read this file in place of the source of the shared files. Every name and signature here compiled and passed in CI
on SQLite and on MySQL 8.4. Where an appendix names a helper differently, this file is right.

Names that an appendix has and that do not exist. Use the name on the right:

| Appendix name | The real name |
|---|---|
| `crate::support::pagination::length_aware(&page)?` (`queries.md`) | `LengthAwarePaginator(page)`, section 6 |
| `php::json_map(value)` (`crates.md`) | `crate::support::json_map::of(value)`, section 3 |
| "`ucfirst` is not used" (`php-to-rust.md`) | `php::ucfirst` exists and two seeders call `ucfirst`. `php::str_pad` exists and has no caller |
| `url::Url::parse(&u)` for `parse_url` | `php::parse_url(&u)`, section 4 |
| `php::parse_date(&s)?.as_second()` for `strtotime` | `php::parse_date(&s).ok().map(\|at\| at.as_second())`, section 4 |
| A hand-written `Regex::new` with `\n?\z` and `(?-u:\d)` | `php::preg(r"/../")` with the PHP literal, section 2 |
| "315 PHP route names" (`DECISIONS.md`) | `ROUTE_NAMES` has 318 rows: 315 of the app and 3 of packages, section 9 |
| `crate::support::facts::json(..)` (`queries.md`) | Not a shared file. `app/Support/Facts.php` is a wave 1 unit: read the signatures of `src/support/facts.rs` when it exists, and write `TODO(port)` before that |

A generated `mod.rs` has no re-exports, so call each item by its path. The short forms in this file assume these
imports:

```rust
use crate::support::eloquent;
use crate::support::pagination::LengthAwarePaginator;
use crate::support::php;
use crate::support::validation::dimensions::Dimensions;
use crate::support::validation::strict_query::strict_query;
```

## 1. Files

| File | Holds | Tests |
|---|---|---|
| `src/support/php.rs` with `src/support/php/*.rs` | PHP-compatible helpers. `php.rs` re-exports all of them: write `php::trim`, never `php::text::trim` | unit tests in each file, against `tests/fixtures/golden/*.json` |
| `src/support/eloquent.rs` | `serialize_with` targets for model fields, and `uuid_key` | unit tests, `tests/foundation/eloquent.rs` |
| `src/support/json_map.rs` | `json_map::of`, the port of `App\Support\JsonMap` (written here because `eloquent::json_map` calls it) | unit tests |
| `src/support/pagination.rs` | `LengthAwarePaginator<T>` | unit tests, `tests/foundation/pagination.rs` |
| `src/support/validation/strict_query.rs` | `strict_query`, `parse_query` | unit tests, `tests/foundation/strict_query.rs`, `tests/probe/validation.rs` |
| `src/support/validation/dimensions.rs` | `Dimensions`, `image_size` | unit tests, `tests/foundation/dimensions.rs` |
| `src/routes/names.rs` | `ROUTE_NAMES`, `name_of` (generated) | unit tests |
| `src/probe/measures.rs`, `database/migrations/9999_01_01_000008_probe_measures.rs` | A model and handlers that use every helper. Copy forms from it | `tests/foundation/`, `tests/probe/mysql.rs` |
| `porting/golden/*.php` | The scripts that wrote the golden files, each with its docker command in its first comment | |
| `database/seeders/data/compass_figures.json`, `compass_personas.json` (repository root) | The PHP arrays of the same names as JSON, keys in the PHP order. 41 and 10 rows | written by `porting/golden/gen_compass_data.php` |
| `rust/resources/js`, `rust/resources/data`, `rust/bootstrap/ssr/app.js` | Links to `../../resources/js`, `../../resources/data`, `../../../bootstrap/ssr/ssr.js`. The last one dangles until the frontend build runs | |

## 2. `php`: strings

`&str` in, and a `&str` borrowed from the input or a `String` out. PHP works on bytes. Where PHP would cut a
character in half, the helper drops that character.

| Signature | Usage | PHP, and the trap |
|---|---|---|
| `php::trim(s: &str) -> &str` | `php::trim(&input.name)` | `trim($s)`. Strips ` \n\r\t\v\0` only. `str::trim` also strips U+00A0 and keeps NUL |
| `php::ltrim(s: &str) -> &str`, `php::rtrim(s: &str) -> &str` | `php::rtrim(&line)` | `ltrim($s)`, `rtrim($s)` |
| `php::trim_chars<'a>(s: &'a str, chars: &str) -> &'a str`, `php::ltrim_chars`, `php::rtrim_chars` (same shape) | `php::rtrim_chars(&text, ".، ")` | `trim($s, $chars)`. Use for a list with a non-ASCII character or a `a..z` range. For ASCII lists `s.trim_matches(['/', ' '])` is equal |
| `php::substr(s: &str, start: i64, length: Option<i64>) -> &str` | `php::substr(&hash, 0, Some(12))` | `substr`. Bytes, negative values count from the end, never panics |
| `php::mb_substr(s: &str, start: i64, length: Option<i64>) -> String` | `php::mb_substr(&title, 0, Some(60))` | `mb_substr`. Characters |
| `php::mb_strrpos(haystack: &str, needle: &str) -> Option<usize>` | `php::mb_strrpos(&text, " ")` | `mb_strrpos`. A character offset. `None` is PHP `false` |
| `php::mb_strwidth(s: &str) -> usize` | `php::mb_strwidth(&text)` | `mb_strwidth`. CJK and most emoji count 2. Arabic counts 1 |
| `php::mb_strimwidth(s: &str, width: usize, marker: &str) -> String` | `php::mb_strimwidth(php::trim(&text), 120, "…")` | `mb_strimwidth($s, 0, $width, $marker)`. The marker counts toward the width |
| `php::str_pad(s: &str, length: usize, pad: &str, side: php::Pad) -> String` | `php::str_pad(&n, 5, "0", php::Pad::Left)` | `str_pad`. `length` is bytes. `php::Pad::{Left, Right, Both}` |
| `php::ucfirst(s: &str) -> String` | `php::ucfirst(&word)` | `ucfirst`. ASCII only: `é` stays |
| `php::addcslashes(s: &str, chars: &str) -> String` | `php::addcslashes(&q, "%_\\")` | `addcslashes` for a plain ASCII list |
| `php::strip_tags(s: &str) -> String` | `php::strip_tags(&html)` | `strip_tags($s)` without allowed tags. A port of the C state machine |
| `php::e(s: &str) -> String` | `php::e(&name)` | `e()`, `htmlspecialchars(.., ENT_QUOTES)`. `'` is `&#039;` |
| `php::xml_escape(s: &str) -> String` | `php::xml_escape(&url)` | `htmlspecialchars($s, ENT_XML1 \| ENT_QUOTES, 'UTF-8')`. `'` is `&apos;` |
| `php::html_entity_decode(s: &str) -> String` | `php::html_entity_decode(&php::strip_tags(&value))` | `html_entity_decode($s, ENT_QUOTES \| ENT_HTML5, 'UTF-8')`. All 2125 HTML 5 names. An entity needs its `;` |
| `php::ascii(s: &str) -> String` | `php::ascii(&name)` | `Str::ascii`. The voku/portable-ascii table for `en`. Removes `ة`, `ى`, diacritics, U+00A0, CJK, emoji |
| `php::str_slug(s: &str) -> String` | `php::str_slug(&title)` | `Str::slug($s)`. `دمشق` is `dmshk`. Empty for a text of unknown letters |
| `php::str_slug_with(s: &str, separator: &str) -> String` | `php::str_slug_with(&title, "_")` | `Str::slug($s, '_')` |
| `php::str_trim(s: &str) -> &str` | `php::str_trim(&value)` | `Str::trim($s)`, and what the `TrimStrings` middleware did to every input string. Strips Unicode white space, NUL, U+200B, U+FEFF and the other characters of `Str::INVISIBLE_CHARACTERS` |
| `php::preg(pattern: &str) -> regex::Regex` | `static DATE: LazyLock<Regex> = LazyLock::new(\|\| php::preg(r"/^(\d{4})-(\d{2})$/"));` | The first argument of `preg_match`, `preg_replace`, `preg_split`: the PHP literal with its delimiters and flags (`i`, `m`, `s`, `x`, `u`, `D`, `U`). Panics for a pattern that `regex` cannot express |
| `php::preg_pattern(pattern: &str) -> Result<String, String>` | `php::preg_pattern("/^a$/")` is `Ok("^a(?:\n?\z)")` | The translation that `preg` compiles. `Err` names the construct that `regex` does not have |
| `php::preg_replace(regex: &Regex, subject: &str, replacement: &str) -> String` | `php::preg_replace(&SPACES, &name, " ")`, `php::preg_replace(&RE, &s, "$2-\\1")` | `preg_replace($pattern, $replacement, $subject)`. The replacement keeps the PHP syntax: `$1`, `${1}`, `\1` |
| `php::str_getcsv(line: &str) -> Vec<String>` | `php::str_getcsv(lines[0])` | `str_getcsv($line)`. An empty line is `[""]`, PHP gives `[null]` |
| `php::csv_rows(text: &str) -> Vec<Vec<String>>` | `php::csv_rows(&file_text)` | The rows of a `while (($row = fgetcsv($handle)) !== false)` loop. A quoted field keeps its line breaks |

No helper, because the Rust form is equal (the full table is the module doc of `src/support/php.rs`, 125 rows):
`strlen` is `s.len()`, `mb_strlen` is `s.chars().count()`, `mb_strtolower` and `Str::lower` are `s.to_lowercase()`,
`strtolower` is `s.to_ascii_lowercase()`, `str_contains` and friends are `contains`, `starts_with`, `ends_with`,
`Str::snake` is `s.snake()`, `Str::after`, `Str::before`, `->beforeLast` are `s.after(x)`, `s.before(x)`,
`s.before_last(x)`, `Str::random(n)` is `laravel::str::random(n)`, `Str::uuid()` is `laravel::str::uuid()`,
`Str::replaceFirst` is `s.replacen(x, y, 1)` (guard an empty `x`), `Str::title` is `s.title()` (differs after a
digit and after a dot: `1st` gives `1St` in PHP). The `s.method()` forms need `use laravel::prelude::*;`.

Never use the framework's `s.slug()` or `s.ascii()`: `slug()` keeps Arabic letters and `ascii()` has another table.

Regular expressions. `php::preg` is checked against PHP on 77 subjects for the 75 literal patterns of the app, of
which it translates 71.

- Write the value of the PHP string in a raw string: `'/^\d+$/'` is `r"/^\d+$/"`. Keep the `static` next to its use,
  with `use std::sync::LazyLock;` and `use regex::Regex;`.
- `preg_match($p, $s, $m)` is `RE.captures(&s)`, and `$m[1]` is `found.get(1).map(\|group\| group.as_str())`.
  `preg_match($p, $s) === 1` is `RE.is_match(&s)`. `preg_split($p, $s)` is `RE.split(&s).collect::<Vec<_>>()`.
- What `preg` translates: `$` without `m` or `D` also matches before a final line feed. Without the `u` flag `\d`,
  `\w`, `\s` and `\b` are ASCII (`preg_match('/^\d+$/', '١٢٣')` is 0, and with `u` it is 1).
- Four literal patterns have a lookahead or a backreference, and `preg` panics for them: `UploadStaticMedia.php:56`,
  `DocumentedArrayShapeExtension.php:81`, `RegexPatternRule.php:34`, `ArabicPersonName.php:42`. Rewrite each by
  hand with a `PORT NOTE` (`DECISIONS.md`, "Code that needs care"). Seven more calls build their pattern at run
  time (`CompassStats.php:246`, `ArabicPersonName.php:32`, `GovernorateDataService.php:1234`, `CompassEditor.php:114`,
  `WildlifeRules.php:60`, `:161`, `:191`): give `preg` the built text, or translate by hand.
- Differences that stay: the match of a `$` includes the final line feed. Without the `u` flag PHP works on bytes
  and Rust on characters, so `.` and a negated class match a whole character where PHP matches each byte. For
  ASCII text, and for a replacement with an empty text, the results are equal.

## 3. `php`: numbers, truthiness, JSON

`Value` is `serde_json::Value`.

| Signature | Usage | PHP, and the trap |
|---|---|---|
| `php::truthy_str(s: &str) -> bool` | `if php::truthy_str(&q) { .. }` | `(bool) $s`, `empty`, `?:`. Only `""` and `"0"` are false |
| `php::truthy(value: &Value) -> bool` | `php::truthy(&row["done"])` | `(bool) $v`. `[]`, `{}`, `0`, `0.0`, `"0"`, `""`, `null` are false |
| `php::blank_str(s: &str) -> bool` | `!php::blank_str(&text)` for `filled($s)` | `blank($s)`. A string of U+00A0 is not blank |
| `php::blank(value: &Value) -> bool` | `php::blank(&value)` | `blank($v)`. `0` and `false` are not blank |
| `php::to_int(s: &str) -> i64` | `php::to_int(&page)` | `(int) $s`. `"12abc"` is 12, `"3.9"` is 3, `"1e3"` is 1000, `"abc"` is 0 |
| `php::to_float(s: &str) -> f64` | `php::to_float(&lat)` | `(float) $s` |
| `php::is_numeric(s: &str) -> bool` | `php::is_numeric(&value)` | `is_numeric($s)`. `" 1"`, `"1 "`, `"1e5"`, `".5"` are numeric |
| `php::value_to_int(value: &Value) -> i64`, `php::value_to_float(value: &Value) -> f64`, `php::value_is_numeric(value: &Value) -> bool`, `php::value_to_string(value: &Value) -> String` | `php::value_to_int(&args["limit"])` | The casts of a decoded JSON value. `(string) true` is `"1"`, `(string) null` is `""` |
| `php::float_to_int(x: f64) -> i64` | `php::float_to_int(x)` | `(int) $float`. NaN and infinity are 0, a huge value wraps. `x as i64` is equal inside the `i64` range |
| `php::filter_bool(s: &str) -> Option<bool>` | `php::filter_bool(&value).unwrap_or(false)` | `filter_var($s, FILTER_VALIDATE_BOOLEAN)`. `1`, `true`, `on`, `yes` are true, `0`, `false`, `off`, `no` and `""` are false, in any case, with spaces around. `None` is the `null` of `FILTER_NULL_ON_FAILURE`, for `"2"` or `"y"` |
| `php::filter_int(s: &str) -> Option<i64>` | `php::filter_int(&value)` | `filter_var($s, FILTER_VALIDATE_INT)`. `None` is PHP `false`. `" 5 "`, `+5` and `-0` are integers. `05`, `5.0`, `1e3` and `0x1A` are not |
| `php::float_str(x: f64) -> String` | `php::float_str(lat)` | `(string) $float`, a float in `"{$x}"`, `implode`, `sprintf('%s')`: 14 significant digits. `0.1 + 0.2` is `0.3` |
| `php::db_float(x: f64) -> f64` | `score: php::db_float(score)` in a `create!`, an `update!` or a `values!` | The float that PHP stores. PDO sends a float as its text, so a column holds 14 significant digits: `33.51380712345678` is stored as `33.513807123457`, and `1 / 3` as `0.33333333333333` |
| `php::round(value: f64, places: i32) -> f64` | `php::round(avg, 2)`, `php::round(x, 0)` | `round($x, $n)`. `round(0.285, 2)` is 0.29. Negative `places` rounds left of the point |
| `php::number_format(value: f64, decimals: usize, point: &str, separator: &str) -> String` | `php::number_format(total, 0, ".", ",")` | `number_format`. PHP's defaults are `"."` and `","` |
| `php::num(x: f64) -> Value` | `json!({ "lat": php::num(lat) })` | A float in a PHP array that goes to JSON. `36.0` prints `36`. NaN and infinity are `null`. For a `Decimal`, an `Option<f64>` or an `Option<Decimal>` call `eloquent::float_value(&x)`, section 5 |
| `php::whole_floats_as_integers(value: Value) -> Value` | `php::whole_floats_as_integers(payload)` | The same for every float inside a value |
| `php::json_encode(value: &Value, flags: php::JsonFlags) -> String` | `php::json_encode(&value, php::JsonFlags::UNESCAPED_UNICODE \| php::JsonFlags::UNESCAPED_SLASHES)` | `json_encode($v, $flags)`, byte for byte. Flags: `NONE`, `UNESCAPED_SLASHES`, `UNESCAPED_UNICODE`, `PRETTY_PRINT` (4 spaces), `HEX_TAG`, `HEX_AMP`, `HEX_APOS`, `HEX_QUOT`, `BLADE` (the four `HEX_*`, the flags of `@json`). Combine with `\|` |

| `crate::support::json_map::of(map: Value) -> Value` | `json!({ "center": json_map::of(center) })` | `JsonMap::of($map)` and `(object) $map` for a `Value`: `[]` is `{}`, and `["a"]` is `{"0":"a"}`. A `Map`, an `IndexMap` and a struct always print an object and need no call |

When the bytes matter (a hash, an ETag, a stored text, a size check, an MCP reply), call `php::json_encode`. A
response body does not need it: `Json(value)` is equal after parsing, as long as each float went through `php::num`.
Two values print other bytes that parse as the same number: `php::num(-0.0)` prints `-0.0` (PHP `-0`), and a whole
float from 9e15 prints as `1e16` (PHP `10000000000000000`).

A float that PHP computed and then stored loses digits on the way in (`php::db_float`). Every float that the port
writes to a DOUBLE, FLOAT or TEXT column goes through it, or a later read differs from what PHP read.

A PHP list that lost an item is not a list. `array_filter`, `array_unique`, `array_diff` and `array_intersect` keep
the keys, so without `array_values` the result prints as a JSON object when the removed item was not the last one:
`json_encode(array_filter(['a', '', 'b']))` is `{"0":"a","2":"b"}`. The app has about 70 such calls, and some reach a
response (`ExternalDataController.php:133`). A Rust `Vec` always prints a list. Where the PHP result reaches JSON
without `array_values`, keep the old indexes in an `IndexMap<usize, T>`, or keep the `Vec` and write a `PORT NOTE`.

## 4. `php`: hashes, URLs, dates

| Signature | Usage | PHP, and the trap |
|---|---|---|
| `php::md5_hex(data: impl AsRef<[u8]>) -> String` | `php::md5_hex(&body)` | `md5($s)`, `md5_file` over the bytes |
| `php::sha1_hex(data: impl AsRef<[u8]>) -> String`, `php::sha256_hex(data: impl AsRef<[u8]>) -> String` | `php::sha256_hex(token)` | `sha1($s)`, `hash('sha256', $s)` |
| `php::hmac_sha256_hex(key: &str, message: &str) -> String` | `php::hmac_sha256_hex(&app_key, &payload)` | `hash_hmac('sha256', $message, $key)`. The key comes first. `config('app.key')` is the text with `base64:` |
| `php::crc32(data: impl AsRef<[u8]>) -> u32` | `i64::from(php::crc32(&name)) % 7` | `crc32($s)`. `hash('crc32b', $s)` is `format!("{:08x}", php::crc32(s))` |
| `php::hash_equals(known: &str, user: &str) -> bool` | `php::hash_equals(&expected, &given)` | `hash_equals`. Constant time |
| `php::rawurlencode(s: &str) -> String` | `php::rawurlencode(&slug)` | `rawurlencode`. Keeps `-_.~` |
| `php::urlencode(s: &str) -> String` | `php::urlencode(&q)` | `urlencode`. A space is `+`, `~` is `%7E` |
| `php::http_build_query(params: &Value, encoding: php::QueryEncoding) -> String` | `php::http_build_query(&json!({ "q": q, "page": 2 }), php::QueryEncoding::Rfc1738)` | `http_build_query($a)` is `Rfc1738`. `Arr::query($a)` and `http_build_query($a, '', '&', PHP_QUERY_RFC3986)` are `Rfc3986`. `null` and `[]` are left out, a list is `k%5B0%5D=v`, `true` is `1` |
| `php::parse_url(url: &str) -> Option<php::UrlParts>` | `php::parse_url(&url).and_then(\|parts\| parts.host)` | `parse_url($url)`, a port of the C function. `None` is PHP `false`. `UrlParts` has `scheme`, `host`, `user`, `pass`, `path`, `query`, `fragment` (each `Option<String>`) and `port` (`Option<u16>`). A part that the URL does not have is `None` |
| `php::parse_date(text: &str) -> laravel::Result<laravel::time::Timestamp>` | `php::parse_date(&row.published)?` | `Carbon::parse($s)` in UTC. The shapes are below the table |
| `php::parse_date_in(text: &str, zone: &str) -> laravel::Result<laravel::time::ZonedDateTime>` | `php::parse_date_in(&text, "Asia/Damascus")?` | `Carbon::parse($s, $zone)`. An offset in the text wins over `zone` |
| `php::date_format(value: &impl php::PhpDate, format: &str) -> String` | `php::date_format(&created_at, "Y-m-d")`, `php::date_format(&when, "o-W")` | `$date->format(..)`, `date(.., $ts)`. Every PHP format character, `\` before a literal, English names |
| `php::to_iso8601_string(value: &impl php::PhpDate) -> String`, `php::to_atom_string` (same shape) | `php::to_iso8601_string(&at)` | `->toIso8601String()`, `->toAtomString()`: `2026-12-01T10:20:30+00:00` |
| `php::to_date_string`, `php::to_date_time_string` (same shape) | `php::to_date_string(&day)` | `->toDateString()`, `->toDateTimeString()` |
| `php::to_json(value: &impl php::PhpDate) -> String` | `model.created_at.as_ref().map(php::to_json)` | `->toJSON()`: `2026-12-01T10:20:30.000000Z` |

`php::PhpDate` is implemented for `Timestamp`, `ZonedDateTime`, `civil::DateTime` and `civil::Date`. The last three
without a zone print as UTC, the application timezone of the PHP app.

`php::parse_url` is not the `url` crate. PHP changes nothing: the host of `HTTPS://Example.COM` is `Example.COM`, an
Arabic host and an Arabic path stay Arabic, `example.com/path` is a path, `//cdn.x.y/p.png` has a host, and a
backslash is not a slash (`http://a.com\@evil.com/x` has the host `evil.com`). The SSRF guard and the code that
deletes an avatar file read these parts, so use the helper there. It is checked against PHP for 132 URLs.

What `php::parse_date` and `php::parse_date_in` read, checked against Carbon for 33,000 texts:

- A date as `Y-m-d`, `Y/m/d` or the American `m/d/Y`, with one or two digits for the month and the day.
- An optional time after `T`, or after spaces and tabs: `H:i`, `H:i:s`, `H:i:s.u`, with one or two digits each.
- An optional `Z`, `UTC`, `GMT`, `+03:00`, `+0300`, `+03`, `+3` or `+03:00:00`, with or without a space before it.
- RFC 2822: `Mon, 20 Jul 2026 16:07:29 +0000`.
- As Carbon: a day past the end of its month counts into the next month (`2026-02-30` is March 2), `24:00:00` is the
  next day, second 60 is the next minute, and an RFC 2822 date with the wrong weekday moves forward to that weekday
  (`Mon, 01 Dec 2026` is Monday the 7th).

What they do not read, where Carbon does. Each is an `Err`:

- An empty text. `Carbon::parse('')` and `Carbon::parse(null)` are the current time: branch to `laravel::now()`
  before the call when the PHP value can be empty.
- Words and compact forms: `tomorrow`, `next monday`, `1 December 2026`, `Dec 1 2026`, `20261201`, `2026-W49`,
  `@1700000000`, `10:30` without a date, a zone name after the time (`EST`, `Asia/Damascus`).
- Five fields of the app take such a text from a user through PHP's `date` rule and `Carbon::parse`: `from` and `to`
  of `PollRules` (lines 240 to 255, read by `Api/V1/VotingDataController::window`), `term_started_at` of
  `PollRules:373`, and `notice.expires_at` and `verified_at` of `GovAppRules`. The Rust `date` rule takes ISO dates
  only (`DECISIONS.md`, Validation), so these inputs answer 422 before `parse_date` sees them. Write one `PORT NOTE`
  at each.

`strtotime($s)` is `php::parse_date(&s).ok().map(|at| at.as_second())`: `None` is PHP `false`. Do not use `?` there.
PHP code computes with the `false`: `-strtotime($s)` is 0 (`PromisePresenter.php:565`), and `date('o-W', false)` is
1970 (`TierlistLeaderboard.php:333`). Write what the PHP line does with it, for example `.unwrap_or(0)`.

`format('e')` and `format('T')` of a parsed date: Carbon keeps the abbreviation that the text has (`Z`, `GMT`, `EST`)
and prints it. Rust keeps the offset, so it prints `+00:00` and `GMT+0000` for a `Z` or a `GMT`. A text with `UTC`,
with a numeric offset or without a zone prints the same in both. No code of the app prints `e` or `T` of a parsed
date.

## 5. `eloquent`: the JSON of a model

Put the attribute on the field. Each function takes the type with or without `Option`, and `None` prints `null`.
The `_opt` names are aliases for the same functions.

| PHP cast | Field type | Attribute | JSON |
|---|---|---|---|
| `created_at`, `updated_at`, `datetime`, `immutable_datetime` | `Timestamp`, `Option<Timestamp>`, `civil::DateTime`, `Option<civil::DateTime>` | `#[serde(serialize_with = "eloquent::timestamp")]`, or `eloquent::datetime`, `eloquent::timestamp_opt`, `eloquent::datetime_opt` | `"2026-12-01T10:20:30.000000Z"` |
| `date` | `civil::Date`, `Option<civil::Date>` | `eloquent::date`, `eloquent::date_opt` | `"2026-01-31T00:00:00.000000Z"` |
| `date:Y-m-d` | `civil::Date` | none | `"2026-01-31"` |
| `float` on a DECIMAL column | `Decimal`, `Option<Decimal>` | `eloquent::float`, `eloquent::float_opt` | `36.2021`, and `36` for 36.0000000 |
| `float` on a FLOAT or DOUBLE column | `f64`, `Option<f64>` | `eloquent::float`, `eloquent::float_opt` | `0.5`, and `36` for 36.0 |
| `decimal:2` | `Decimal`, `Option<Decimal>` | `eloquent::decimal2` | `"12.50"`, on SQLite too |
| `array` that can hold a float | `serde_json::Value`, `db::Json<T>`, with `Option` or not | `eloquent::array` | `{"n":1}` for `{"n":1.0}` |
| `AsJsonMap::class` (`OfficialEntity.socials`, `GovApp.links`) | `serde_json::Value`, `Option<serde_json::Value>` | `eloquent::json_map` | `{}` for a stored `[]`, `{"0":"a"}` for `["a"]`, `null` for NULL |
| `hashed` (`User.password`) | `laravel::hash::PasswordHash` with `#[serde(skip)]` | none | hidden. `create!` and `update!` hash a plain text given to the field (`auth.md`) |
| `boolean`, `integer`, `array` without floats, an enum | `bool`, `i64`, `Value`, the enum | none | equal |

```rust
use laravel::model::{Draft, Hooks, model};

use crate::support::eloquent;

#[model(table = "probe_measures", hooks)]
pub struct Measure {
  pub id: String,
  #[serde(serialize_with = "eloquent::float")]
  pub lat: Option<Decimal>,
  #[serde(serialize_with = "eloquent::timestamp")]
  pub created_at: Option<Timestamp>,
}

impl Hooks for Measure {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    eloquent::uuid_key(draft, Self::id);

    Ok(())
  }
}
```

| Signature | Usage | What it does |
|---|---|---|
| `eloquent::uuid_key<M>(draft: &mut Draft<M>, key: Column<M, String>)` | `eloquent::uuid_key(draft, Self::id);` in `creating` | `HasUuids`: sets a version 7 UUID when the create gave no key, or the key `""` or `"0"` (PHP tests it with `empty()`). Any other key in the `create!` is kept |
| `eloquent::float_value(value: &impl EloquentFloat) -> serde_json::Value` | `json!({ "lat": eloquent::float_value(&place.lat) })` | A `float` cast in a hand-built payload: `php::num` for an `f64`, a `Decimal`, an `Option<f64>` or an `Option<Decimal>`. `None` is `null` |
| `eloquent::json_map<T: Serialize, S: Serializer>(value: &T, serializer: S) -> Result<S::Ok, S::Error>` | `#[serde(serialize_with = "eloquent::json_map")]` | The `AsJsonMap` cast |
| `eloquent::new_unique_id() -> String` | `id: eloquent::new_unique_id()` in a `row!` or a `values!` | `HasUuids::newUniqueId()`. For `Model::insert` and the table builder, which run no hook |
| `eloquent::decimal_text(value: &Decimal, scale: usize) -> String` | `eloquent::decimal_text(&price, 2)` | The text of a `decimal:N` cast. Rounds half away from zero, as PHP. `Decimal::round` is half-even |
| `eloquent::timestamp<T: EloquentTimestamp, S: Serializer>(value: &T, serializer: S) -> Result<S::Ok, S::Error>` | the attribute | The same shape for `datetime`, `date`, `float`, `decimal2`, `array` and the `_opt` aliases |

Facts:

- `#[serde(serialize_with = "..")]` works on a `#[model]` field, on SQLite and on MySQL. The path is resolved in the
  model's module: import `crate::support::eloquent`, or write the full path in the attribute.
- A `hooks` model with a `String` key takes a `create!` without `id`. The model that `create!` returns has the key.
- `Model::find_or_fail(id.as_str())` and route model binding work with the `String` key.
- No model of the app has a `decimal:N` cast. `decimal2` and `decimal_text` are for a hand-built payload that prints
  a DECIMAL as text. For a scale other than 2, write a three-line function over `decimal_text`.
- A computed float that a model stores goes through `php::db_float` (section 3).
- The cache. A struct that derives `Deserialize` cannot read back what `eloquent::date` printed, and the failure
  shows only on the second request, the cache hit. The app has about 60 `Cache::remember` and `Cache::put` calls. Cache
  a `serde_json::Value`, or a struct whose dates are `String` fields, never a model and never a struct with a
  `serialize_with` attribute. Every test of a cached function calls it twice and compares the two answers.
- A hand-built payload does not use these functions. It calls the `php::to_*` function of its PHP call.

## 6. `pagination`

`LengthAwarePaginator<T>(pub laravel::pagination::Paginator<T>)` serializes as PHP `paginate()`: the keys
`current_page`, `data`, `first_page_url`, `from`, `last_page`, `last_page_url`, `links`, `next_page_url`, `path`,
`per_page`, `prev_page_url`, `to`, `total`, in that order. The framework's own JSON is already equal but for the
labels of the first and the last link. The wrapper puts in `&laquo; السابق` and `التالي &raquo;`
(`pagination::PREVIOUS`, `pagination::NEXT`, from `lang/ar/pagination.php`).

```rust
// PHP: $query->paginate(15)->withQueryString()->through(fn ($user) => $this->serializeUser($user))
let users = User::query().order_by(User::id).paginate(15).await?.with_query_string().map(serialize_user);

Ok(Json(LengthAwarePaginator(users)))
```

| PHP | Rust |
|---|---|
| `->paginate($n)` | `.paginate(n).await?` (a `u64`). The page comes from `?page=` of the HTTP request |
| `->paginate($n, ['*'], 'page', $page)` | `.paginate(n).page(page).await?` with a `u64` or an `Option<u64>`. `.page(..)` goes before `.await`. `None` reads the request |
| `->withQueryString()` | `.with_query_string()` |
| `->appends(['sort' => 'votes'])` | `.appends([("sort", "votes")])` |
| `->through(fn)` | `.map(f)` |
| `currentPage()`, `lastPage()`, `perPage()`, `total()`, `items()` | `current_page()`, `last_page()`, `per_page()`, `total()`, `items()` |

Checked against PHP for 30 requests through a real query, on both databases: an empty table, one page, the last
page, a page past the end (empty `data`, `from` and `to` null, `prev_page_url` set, `next_page_url` null), `?page=0`,
`-1`, `abc` and `2.5` (all page 1), kept query parameters with Arabic text, `+` and `~`, and the window of links for
13 to 25 pages with its `...` entries.

- An MCP tool and a console command have no page in a query string. `PlacePresenter::paginate` and
  `PlaceReportService::page` take the page as an argument (`ListPlacesTool.php:87`): always call
  `.page(Some(n))` there. Without it every call answers page 1 and nothing fails.
- The URL fields (`path`, `first_page_url`, `last_page_url`, `next_page_url`, `prev_page_url`, `links[].url`) start
  with the origin of the request. The tests replace it, so they do not check it. In production PHP forces `https`
  (`URL::forceScheme`, `AppServiceProvider.php:101`), and the framework takes the scheme and the host from
  `X-Forwarded-Proto` and `X-Forwarded-Host` of a trusted proxy (`laravel-rust-http-0.1.3/src/http/request.rs:1024`).
  This is NOT verified behind the production proxy. The unit of `app.rs` must trust the proxy and test one page
  with `X-Forwarded-Proto: https`. Only the `users` prop of `Admin/Users/Index` sends these fields, and its React
  page does not read them.
- `simplePaginate()`: the framework's `SimplePaginator` prints the PHP JSON as it is (the same 30 requests). No
  wrapper. The app has no caller.
- `cursorPaginate()`: no caller in the app, no wrapper.
- API Resources: `app/Http/Resources` does not exist and no code calls `::collection(..)`. There is no
  `{data, links, meta}` shape to port.
- Only `UserAdminService::search()` sends a paginator as it is. Every other `paginate()` feeds `Envelope::paginated()`
  or a hand-built array through the accessors above.
- Differences that remain: `?page=%202` is page 2 in PHP and page 1 here. PHP's `withQueryString()` writes a list as
  `tags%5B0%5D=a` and drops a parameter with an empty value. The framework keeps both as the request sent them.

## 7. `strict_query`

| Signature | Usage |
|---|---|
| `pub async fn strict_query<T>(request: &Request) -> laravel::Result<T> where T: DeserializeOwned + laravel::http::QueryInput + Send` | `let filters: IndexInput = strict_query(&request).await?;` |
| `pub fn parse_query(query: &str) -> serde_json::Map<String, Value>` | `strict_query::parse_query(request.uri().query().unwrap_or_default())` |

`T` is a `#[laravel::query]` struct. A value that fails a declared rule answers 422 with the messages of the struct,
as `$request->validate()` did on a GET route. A valid query decodes as `Query<T>` decodes it. The handler takes
`request: Request` as its last argument.

The rules see what PHP's rules saw. The global middleware of the PHP app ran first: `TrimStrings` trimmed every
string (`php::str_trim`), and `ConvertEmptyStringsToNull` made an empty string `null`, also inside an array.
`strict_query` does both before it runs the rules. So the padding of a value does not count toward `max_length`,
`?status=%20active` passes a `one_of`, and `?q=` reaches the rules as `null`.

The type of a field follows the `nullable` of its PHP rule, because the macro marks every `Option<T>` field
nullable and no other field:

| PHP rule | Rust field | `?q=` |
|---|---|---|
| `nullable\|string\|max:100` | `Option<String>` | 200, `None` |
| `sometimes\|string\|max:100`, no `nullable` (`HotelRules::filters`, `PollRules::statusFilter`) | `#[default] pub q: String`, and the handler treats `""` as no filter | 422, as PHP |
| `nullable\|integer\|min:1` | `Option<u32>`, and the handler applies the default | 200, `None` |
| `sometimes\|integer\|min:1`, no `nullable` | `#[default = 10] pub limit: u32` | 422, as PHP |

A PHP filter without `nullable` that the port makes an `Option<T>` answers 200 where PHP answered 422. Do that only
with a `PORT NOTE`.

`parse_query` is PHP `parse_str`, which is how PHP fills `$_GET`: `a[]=1&a[]=2` is a list, `a[b]=c` is a map, the
last value of a plain key wins, a space or a dot in a name is `_`. It is checked against 84 PHP cases.

No validated GET endpoint of the PHP app declares an array or a nested field: the 35 rule sets are flat. The bracket
keys matter all the same, because the PHP tests send them to flat filters.

| Query | Answer (test `tests/foundation/strict_query.rs`) |
|---|---|
| `?q[]=x`, `?q[a]=x` on a text field | 422, "The .. field must be a string." |
| `?sort[]=votes` on a `one_of` field | 422, two messages: "must be a string" and "The selected sort is invalid." |
| `?tags=a` on a `Vec` field | 422, "The tags field must be an array." |
| `?tags[]=a`, `?tags[0]=a&tags[1]=b` | 200. An index does not order the list: `tags[1]=a&tags[0]=b` is `["b","a"]` |
| `?limit=5&limit=70` | the last value: 422 when 70 fails a rule |
| `?q=+x+`, `?limit=%205` | `"x"` (trimmed), 5 |
| `?q=+++abc+++` with `max_length(5)`, `?sort=%20votes` with `one_of` | 200: the rules see `abc` and `votes` |
| `?q=`, `?sort=` on `Option` fields | 200, `null` |
| `?limit=` on `#[default = 10] limit: u32`, `?tags=` on a `Vec` | 422: `null` fails a field that is not an `Option` |
| `?unknown[]=1` | ignored |

- A field with no rule falls back without a word. Give every filter the rules of its PHP line.
- A field whose type is an enum has no declared rule. Make it a `String` with `one_of(..)`.
- A custom `.message("..")` and `label = ".."` of the struct show in the 422 (`The البحث field must be a string.`).
- The decoded struct has the framework's own trim, which is Rust's: a U+200B or a U+FEFF that `Str::trim` strips
  stays in the value that the handler gets. Call `php::str_trim` on a text that is stored or compared.
- `TrimStrings` did not trim `current_password`, `password` and `password_confirmation`. No GET filter has them.

## 8. `Dimensions`

```rust
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Dimensions {
  pub min_width: Option<u32>,
  pub min_height: Option<u32>,
  pub max_width: Option<u32>,
  pub max_height: Option<u32>,
}
```

| Signature | Usage | PHP |
|---|---|---|
| the struct literal | `Dimensions { min_width: Some(64), min_height: Some(64), max_width: Some(6000), max_height: Some(6000) }` | `dimensions:min_width=64,min_height=64,max_width=6000,max_height=6000` |
| `pub const fn max(width: u32, height: u32) -> Self` | `Dimensions::max(4800, 4800)` | `dimensions:max_width=4800,max_height=4800` |
| `pub const fn min(width: u32, height: u32) -> Self` | `Dimensions::min(64, 64)` | `dimensions:min_width=64,min_height=64` |
| `.message("..")` in the attribute | `Dimensions::max(8000, 8000).message("أبعاد الصورة يجب ألا تتجاوز 8000 بكسل")` | `'image.dimensions' => '..'` |
| `pub fn message(self, message: impl Into<String>) -> laravel::validation::Rule` | `Rules::new().field("image", [Rule::image(), Dimensions::max(16, 16).message("..")])` | the same, outside an attribute |
| `pub fn allows(&self, width: u32, height: u32) -> bool` | `rule.allows(width, height)` | |
| `pub fn image_size(bytes: &[u8]) -> Option<(u32, u32)>` | `dimensions::image_size(&bytes)` | `getimagesizefromstring` for PNG, JPEG, GIF, WebP, BMP. Header only. A JPEG cut inside its frame header is `(0, 0)` or `(0, height)`, as in PHP |
| `pub const MESSAGE: &str` | | `أبعاد :attribute غير صالحة.` of `lang/ar/validation.php` |

```rust
#[validate(required, image, Dimensions::min(64, 64).message("أبعاد الصورة صغيرة"))]
pub avatar: UploadedFile,
// PHP: 'icon_file' => 'nullable|image|max:5120|dimensions:max_width=4800,max_height=4800'
#[validate(image, max_kilobytes(5120), Dimensions::max(4800, 4800), label = "ملف الأيقونة")]
pub icon_file: Option<UploadedFile>,
// PHP: 'photos.*' => 'required|image|..|dimensions:..', with the message 'photos.*.dimensions'
#[serde(default)]
#[validate(each(image, Dimensions::max(6000, 6000).message("أبعاد الصورة يجب ألا تتجاوز 6000 بكسل")))]
pub photos: Vec<UploadedFile>,
```

- The rule goes in `#[validate(..)]` as an expression. Nothing registers it. The macro takes a trailing
  `.message("..")` off any custom rule itself.
- Without a message the error is `MESSAGE` with the label of the field: `أبعاد ملف الأيقونة غير صالحة.` The label
  is the name of the field in the `attributes` array of `lang/ar/validation.php` (`icon_file` is `ملف الأيقونة`).
  Copy it from there, never from the PHP rule.
- A list of files: `each(image, Dimensions { .. }.message(".."))` on a `Vec<UploadedFile>`. The test sends the files
  as `photos[]`, and the error of the second file has the key `photos.1` (test
  `the_dimensions_rule_checks_each_file_of_a_list`). The rules of the list itself (`required`, `min_items`,
  `max_items`) stay outside `each(..)`.
- AVIF, HEIC and HEIF. The `image` rule of Laravel PHP accepts them, and PHP 8.4 reads the size of an AVIF. The
  `image` rule of Laravel Rust refuses all three (`laravel-rust-http-0.1.3/src/validation/files.rs:9`), so such an
  upload answers 422 where PHP validated it. Five rules have `image` without `mimes`: `GovAppRules` `icon_file` (2),
  `GuessWhoRules` `image_file` (1), `SyOfficialRules` `image_file` (2). Write one `PORT NOTE` on each. The services
  behind them accept JPEG, PNG, WebP and GIF only, so PHP did not store an AVIF either.
- A JPEG cut inside its frame header has the size 0x0 in PHP, which passes a rule with only `max` bounds. The helper
  answers the same.
- A missing optional file is not checked. A value that is not a file, or not an image, fails.
- The verdict equals PHP's `dimensions` for 91 files: images that GD made (PNG, JPEG, progressive JPEG, GIF, WebP
  lossy and lossless, BMP), and cut or non-image files.
- PHP passes an SVG without a look. Every `dimensions` of the app follows `image`, which refuses an SVG, so no
  request reaches that.
- In a test: `.attach("avatar", Attachment::fake_image("a.png", 64, 64))` makes a PNG, and
  `Attachment::from_data(bytes, "a.jpg")` sends bytes (`use laravel::http::client::Attachment;`).

## 9. `routes::names`

Generated by `porting/golden/gen_routes.php` from `php artisan route:list --json` with `APP_ENV=production`,
`APP_DEBUG=false` and `MCP_ENABLED=true`. With that environment every route file loads, the `/mcp/admin` and
`/mcp/public` routes included, and the debug-only routes of dev packages do not. `porting/golden/routes.json` has all
448 routes with their method, uri, name, action and middleware.

| Signature | Usage |
|---|---|
| `pub static ROUTE_NAMES: &[(&str, &str, &str)]` | `(method, uri, name)`, sorted by uri and then by method. 318 rows: 315 of the app, and `sanctum.csrf-cookie`, `storage.local`, `storage.local.upload` |
| `pub fn name_of(method: &str, uri: &str) -> Option<&'static str>` | `names::name_of("GET", "/api/v1/places/{place}")` |

The method is one of the methods of the PHP route (`GET` finds a `GET|HEAD` row), in any case. The uri is a route
pattern, with or without the leading slash. The names of its parameters do not count: `/api/v1/places/{id}` finds
the row of `api/v1/places/{place}`. No two named rows of one method have the same shape.

A Rust route that has no PHP row of its shape gets `None`, and the audit then writes another `action`. That is a
route that merges two PHP routes (`/mishwar/{segment}`), or that takes a PHP segment such as `{file}.webp` as one
parameter (`core.md` section 4.3). Pass the PHP uri of the branch that the request took. No test checks the ported
routes against the table yet: the unit of `src/routes/web.rs` and `api.rs` adds it when the routes exist.

## 10. Frontend links and the page folder

- The three links are in git as symlinks. `.gitignore` hides none of them.
- The PHP app keeps its pages in `resources/js/Pages`, with a capital P. The framework has the folder name in two
  places, and neither breaks:
  - `assert_inertia().component("X")` checks for a page file only when `<base>/resources/js/pages` is a directory
    (`laravel-rust-0.1.3/src/testing/response.rs:1262`, then `inertia-laravel-rust-0.1.1/src/testing.rs:150`). On
    Linux and in CI `Pages` is not `pages`, so the check does not run and the assertion compares the component name
    only. On a file system that ignores case (macOS) the check runs and finds the files. There is no setting for
    the folder. Do not add a `pages` link: it would collide with `Pages` on macOS.
  - The root view names the page file itself, in the template: `vite("resources/js/app.tsx")`, or with a page entry
    `"resources/js/Pages/" ~ page.component ~ ".tsx"`. Write `Pages` there.
- The SSR bundle path is fixed: `<base>/bootstrap/ssr/app.js` (`laravel-rust-http-0.1.3/src/inertia/mod.rs:985`).
  The PHP build writes `bootstrap/ssr/ssr.js`, so the link gives it the name the framework wants.

## 11. Facts for every unit

Database (the full list is `verified.md` section 19):

- CI runs every test on SQLite and on MySQL 8.4. `app::testing::on_mysql()` says which.
- An `f64` does not read a MySQL DECIMAL: not a column, not `SUM(decimal)`, not `AVG(..)`, not `ROUND(..)`. Use a
  `Decimal` field with `eloquent::float`, the builder's `.avg(..)`, or `scalar::<Decimal>()` and `.to_f64()`.
- On a model query `sum`, `max` and `min` need their type: `Post::query().sum::<i64>(Post::votes).await?`.
- MySQL gives a `Decimal` the scale of its column (`12.50`), SQLite drops zeros (`12.5`). Compare by value.
- MySQL sorts the keys of a JSON column. A response that must keep the key order of a stored JSON map differs on
  MySQL from the SQLite tests. PHP on MySQL had the same sorted order in production.
- `timestamp(..)` and `timestamps()` are DATETIME columns on MySQL. The stored text is `2026-12-01 10:20:30` there
  and `2026-12-01T10:20:30+00:00` on SQLite. `scalar::<String>()` of a date column fails on MySQL.
- `=` on MySQL ignores case, Arabic diacritics, accents and trailing spaces. LIKE ignores case and accents, and
  does not skip diacritics. Neither folds the hamza. SQLite: `=` is exact, LIKE ignores ASCII case.
- `upsert` returns 3 on MySQL for one updated and one new row. The table builder writes no timestamps and runs no
  hook: set `id`, `created_at` and `updated_at` in the `values!`.
- `||` joins text on MySQL too: the framework sets `PIPES_AS_CONCAT`.

Requests:

- `request.parse::<serde_json::Map<String, Value>>()?` is `$request->all()` for the body. JSON keeps its types, a
  form gives strings with bracket keys as maps and lists, and an empty string is `null` (`verified.md` 19.5).

Rust and CI:

- `serde_json` has `arbitrary_precision` on (the framework turns it on). `php::num` and `php::json_encode` are tested
  under it. `num(1e25).to_string()` is `1e+25`.
- `format!(concat!(..), ..)` cannot capture a variable from the scope: pass it, `price = price`.
- `app.get(&format!(..))` fails clippy (`needless_borrows_for_generic_args`). Write `app.get(format!(..))`.
- A passing test prints nothing in CI. To see a value, write to the handle, which the test harness does not
  capture: `let _ = writeln!(std::io::stderr(), "OBSERVE {value:?}");` and read it with `gh run view <id> --log`.
  Remove it after.
- `s.to_lowercase()` and `s.to_uppercase()` equal `mb_strtolower` and `mb_strtoupper` for every character of the
  Latin, Greek, Cyrillic and Arabic blocks. Rust knows 97 newer case pairs (Unicode 17) outside them.

## 12. Golden files

| Script (`porting/golden/`) | Output (`tests/fixtures/golden/`) | Cases |
|---|---|---|
| `text.php` | `text.json` | 2709, with the set of characters that `Str::trim` strips |
| `number.php` | `number.json` | 3690, with `filter_var` and the 15-digit ties of `(string) $float` |
| `json.php` | `json.json` | 594 |
| `date.php` | `date.json` | 1298, with the loose shapes and the texts that Carbon refuses |
| `ascii.php` | `ascii.json` | 366, with the case table of mbstring |
| `hash_url.php` | `hash_url.json` | 369: hashes, URL encoding, `http_build_query`, `parse_str`, `parse_url` |
| `csv.php` | `csv.json` | 675, with a digest of `house_members_2026.csv` |
| `eloquent.php` | `eloquent.json` | 60: a model with every cast, `decimal:N`, the UUID version, stored floats, `JsonMap::of` |
| `pagination.php` | `pagination.json` | 62 |
| `dimensions.php` | `dimensions.json` | 102 |
| `preg.php` | `preg.json` | 101 records: the 75 literal patterns of the app, each on 77 subjects |
| `json_schema.php` | `json_schema.json` | 98: 88 schema types, 3 `tools/list` entries, 7 `tools/call` results |
| `gen_tables.php` | `src/support/php/ascii_table.rs`, `entity_table.rs`, `width_table.rs` | 1493 pairs, 2125 names, 122 ranges |
| `gen_routes.php` | `porting/golden/routes.json`, `src/routes/names.rs` | 448 routes, 318 names |
| `gen_compass_data.php` | `database/seeders/data/compass_*.json` | 41 and 10 rows |

Run one from the repository root. Every script writes the same bytes on a rerun:

```sh
docker run --rm --network=none -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/var/www/html -w /var/www/html \
  sz-php-cli php rust/porting/golden/<name>.php
```

## 13. Auth

Written in wave 3. NOT yet compiled in CI when this section was written: read the files for the real state. Paths:
`src/support/auth/sanctum.rs`, `src/support/auth/users.rs`, `src/http/middleware/when_stateful.rs`,
`src/models/personal_access_token.rs`. Tests: `tests/foundation/auth.rs`. The contract is `auth.md` sections 3, 5.4, 6
and 7. Where that appendix and this table disagree, this table is right.

```rust
use crate::http::middleware::when_stateful::WhenStateful;
use crate::support::auth::sanctum::{self, SanctumGuard};
use crate::support::auth::users::Users;
```

| Signature | Usage | PHP |
|---|---|---|
| `#[singleton] pub struct SanctumGuard;` with `impl laravel::auth::RequestGuard` (`type User = User`, `async fn user(&self, request: &Request) -> laravel::Result<Option<User>>`) | `route.middleware(Authenticate::via::<SanctumGuard>())`, or `SanctumGuard.user(&request).await?` with `use laravel::auth::RequestGuard;` | `auth:sanctum`, `auth:web,sanctum`. The session user first, then the bearer token |
| `pub async fn sanctum::resolve(request: &Request) -> laravel::Result<Option<(PersonalAccessToken, User)>>` | `let Some((token, owner)) = sanctum::resolve(&request).await? else { .. };` | The token branch of `Auth::guard('sanctum')->user()`, with `withAccessToken`: it makes the token the one that `current_access_token()` answers. One lookup and one `last_used_at` write for each request |
| `pub async fn sanctum::optional_user(request: &Request) -> laravel::Result<Option<User>>` | `let user = sanctum::optional_user(&request).await?;` | `$request->user()` on an `/api` route that may be stateless. `None` for a guest, never the 500 of `Auth<User>` |
| `pub async fn sanctum::current_access_token() -> laravel::Result<Option<PersonalAccessToken>>` | `sanctum::current_access_token().await?.is_some()` | `$user->currentAccessToken()` when it is a `PersonalAccessToken`. `None` for a session user and for `acting_as` |
| `pub async fn sanctum::create_token(user: &User, name: &str, abilities: &[String], expires_at: Option<Timestamp>) -> laravel::Result<NewAccessToken>` | `sanctum::create_token(&user, name, &[token_abilities::MOBILE.to_owned()], Some(expires_at)).await?` | `$user->createToken($name, $abilities, $expiresAt)`. No default for `abilities` |
| `pub struct sanctum::NewAccessToken { pub access_token: PersonalAccessToken, pub plain_text_token: String }` | `token.plain_text_token`, `token.access_token.expires_at` | `->plainTextToken`, `->accessToken` |
| `pub const sanctum::TOKENABLE_TYPE: &str = "App\\Models\\User";` | `PersonalAccessToken::tokenable_type.eq(sanctum::TOKENABLE_TYPE)` | `User::class` in `tokenable_type` |
| `pub fn sanctum::from_frontend(request: &Request) -> bool` | `if sanctum::from_frontend(&request) { .. }` | `EnsureFrontendRequestsAreStateful::fromFrontend` |
| `pub struct WhenStateful<M>(pub M);` with `impl<M: Middleware> Middleware` | `api.prepend((WhenStateful(EncryptCookies::except(["sz_theme", "sz_font"])), WhenStateful(StartSession), WhenStateful(csrf)));` | Sanctum `statefulApi()`. Runs `M` only when `Referer` or `Origin` names a stateful host |
| `#[singleton] pub struct Users;` with `impl laravel::auth::UserProvider` (`type User = User`) | `auth.session::<Users>();` in `app.rs` | The Eloquent provider plus the SoftDeletes scope: `find` does not find a trashed user |

Facts:

- The paths of the models are `crate::models::user::User` and `crate::models::personal_access_token::PersonalAccessToken`
  (no re-exports). `token.abilities_list()` is `$token->abilities ?? []`.
- `token_abilities::authenticates(token: &PersonalAccessToken, owner_is_banned: bool, on_mcp: bool)` is the real
  signature (`auth.md` 5.4 says `owner: &User`). The guard calls it. It refuses a missing or soft-deleted owner first.
- The guard reads the `Authorization` header as PHP `Request::bearerToken()` does (the text after the last `Bearer `,
  in any letter case, not trimmed, cut at the first comma), not with the framework's `request.bearer_token()`.
- A token without `|` is found by the hash of the whole text, as Sanctum does. An agent token (no `mobile` ability)
  authenticates only on `mcp` and `mcp/*`. A banned owner's token authenticates nowhere.
- The stateful hosts are `SANCTUM_STATEFUL_DOMAINS`. When it is unset they are `localhost`, `localhost:3000`,
  `127.0.0.1`, `127.0.0.1:8000`, `::1`, the host of `APP_URL` and the host of the request. An entry
  `__SANCTUM_CURRENT_REQUEST_HOST__` of the variable is the host of the request. In a test,
  `.from("/")` makes a request to `/api` stateful.
- `end_banned_session::handle` and `auto_login_dev_user::handle` take `Auth<User>`: on the api group they go inside
  `WhenStateful(..)`, never bare.
- A test that needs its own routes adds them to the application of the tests:
  `app::testing::configure().with_routing(|routing, _| { routing.api(api_routes); }).create()` with
  `#[laravel::test(app = auth_app)]` (`tests/foundation/auth.rs`).

## 14. HTTP middleware

Written in wave 3. NOT yet compiled in CI when this section was written: read the files for the real state. Paths:
`src/http/middleware/throttle.rs`, `constrain.rs`, `default_cache_control.rs`. Tests: `tests/foundation/http.rs`. The
contract is `core.md` sections 2, 4.2, 7 and 9.

```rust
use laravel::http::middleware::Throttle;

use crate::http::middleware::{constrain, default_cache_control, throttle};
```

| Signature | Usage | PHP |
|---|---|---|
| `pub fn throttle::handle(max_attempts: u32, decay_minutes: u32) -> Throttle` | `.middleware(throttle::handle(60, 1))`, `.middleware(throttle::handle(20, 1).bucket("account-update"))` | `throttle:60,1`, `throttle:20,1,account-update`. The same counter as `Throttle::per_minute(60)`: either form is right. Over the limit: the framework's 429 `{"message":"Too Many Attempts."}` |
| `#[middleware] pub async fn throttle::voting(request: Request, next: Next) -> laravel::Result<Response>`, and the same for `promise_voting`, `public_api`, `compass_stats`, `studio_submit`, `places_geocode`, `places_submit`, `mcp` | `.middleware(throttle::public_api)` | `throttle:public-api` and the other named limiters of `AppServiceProvider` |
| `#[middleware] pub async fn constrain::handle(request: Request, next: Next, name: &'static str, pattern: &'static str) -> laravel::Result<Response>` | `.middleware(constrain::handle("number", "[0-9]{1,9}"))` | `->where('number', '[0-9]{1,9}')`. One call for each parameter. A group `where` goes on the group |
| `#[middleware] pub async fn default_cache_control::handle(request: Request, next: Next) -> Response` | `middleware.prepend(default_cache_control::handle);` in `app.rs` | Symfony's `Cache-Control: no-cache, private` on a response that sets none |

The named limiters. Each one has `.bucket("<the PHP name>")`, so it never shares a counter with another limit. Over
the limit each answers 429 `{"message":"<its Arabic text>"}` with `Retry-After`, `X-RateLimit-Limit`,
`X-RateLimit-Remaining: 0` and `X-RateLimit-Reset`, as PHP's `throttled()` did.

| Rust | Guest | Signed-in user | Counted by |
|---|---|---|---|
| `throttle::voting` | 10 a minute | 10 a minute | IP address, signed in or not |
| `throttle::promise_voting` | 30 a minute | 60 a minute | user id, else IP |
| `throttle::public_api` | 60 a minute | 60 a minute | IP address, signed in or not |
| `throttle::compass_stats` | 1 in 10 minutes | 5 in 10 minutes | user id, else IP |
| `throttle::studio_submit` | 5 a minute and 100 a day | 30 a minute | user id, else IP |
| `throttle::places_geocode` | 12 a minute | 30 a minute | user id, else IP |
| `throttle::places_submit` | 10 a minute and 60 an hour | the same | user id, else IP |
| `throttle::mcp` | 120 a minute | 120 a minute | API token id, else user id, else IP |

Facts:

- A limiter that reads the user (all but `voting` and `public_api`) sees it only when the guard ran first: put
  `Authenticate::via::<SanctumGuard>()` or `resolve_api_user::handle` before it in the same tuple, or on an outer group
  (`core.md` gotcha 5). A plain `throttle::handle(..)` counts the user the same way. Without the user it counts the IP.
- The limit is a token bucket (`core.md` D5): `Retry-After` is the wait for one request, the span divided by the limit
  (6 seconds for 10 a minute), not the rest of PHP's window. When two limits count a request, the headers report the
  one with the fewest requests left, as PHP did.
- `.without_middleware::<Throttle>()` takes `throttle::handle(..)` and every `Throttle` off a route. A named limiter is
  its own type: `.without_middleware::<throttle::voting>()`.
- `routes/ai.php` names the limiter from `config('mcp.rate_limiter', 'mcp')`. A middleware is a type, not a name: the
  route attaches `throttle::mcp`, the default of `config/mcp.rs`.
- `constrain::handle` matches the decoded value against the whole pattern with the flags of a Laravel route (`s` and
  `u`: `.` matches a line break, `{1,255}` counts characters). A route without the parameter passes. A value that does
  not match answers 404 after the middleware that come before it. The pattern goes to the `regex` crate: no
  lookaround, no backreference. `->where('any', '.*')` is not a constraint: write `{*any}`.
- `default_cache_control::handle` adds nothing to a response that has `Cache-Control`. A handler that set one in PHP
  writes the directives Symfony sent, sorted (`core.md` section 7). An error that no route renders gets no header.
  `TODO(port)` in the file: as a global middleware it also stamps the files of `public/`, which PHP's nginx served.
- The tests stop the clock with `app.travel_to(..)`, so `Retry-After` and `X-RateLimit-Reset` are exact, and they read
  the body by key, so they keep passing when `api_error_shape` adds `code`.

## 15. MCP core

Written in wave 4. NOT yet compiled in CI when this section was written: read the files for the real state. Paths:
`src/mcp/tool.rs`, `src/mcp/json_schema.rs`. Tests: `tests/foundation/mcp.rs`, against `tests/fixtures/golden/json_schema.json`.
The contract is `mcp.md` section 3.3 and Appendix A.1 and A.2. `server.rs`, `tool_search.rs` and `transport.rs` are not
written yet: they need `audited_tool.rs` (wave 6) and the servers.

```rust
use crate::mcp::json_schema::{self, JsonSchema, Props, Type};
use crate::mcp::tool::{Annotation, Args, AuthorizationException, BoxFut, DeletionWarning, Gate, Handler, PublicRun, Run, Tool, ToolResponse};
```

`tool.rs`:

| Signature | Usage | PHP |
|---|---|---|
| `pub type Args = Map<String, Value>;` | `args.get("limit")`, `args.contains_key("k")` | The `arguments` of `tools/call`, raw: not trimmed, `""` stays `""` |
| `pub type BoxFut<T> = Pin<Box<dyn Future<Output = T> + Send>>;` | `fn run_boxed(args: Args) -> BoxFut<laravel::Result<ToolResponse>> { Box::pin(run(args)) }` | none: an `async fn` behind a `fn` pointer |
| `pub type Run = fn(Args, AgentContext) -> BoxFut<laravel::Result<ToolResponse>>;` | `run: \|args, context\| Box::pin(run(args, context))` | `run(Request $request, AgentContext $context)` of an audited tool |
| `pub type PublicRun = fn(Args) -> BoxFut<laravel::Result<ToolResponse>>;` | `Handler::Public(\|args\| Box::pin(run(args)))` | `handle(Request $request)` of a public tool |
| `pub type DeletionWarning = fn(Args) -> BoxFut<laravel::Result<String>>;` | `deletion_warning: Some(\|args\| Box::pin(deletion_warning(args)))` | `deletionWarning(array $input)` |
| `#[derive(Debug, thiserror::Error, Status)] #[error("{0}")] #[status(403)] pub struct AuthorizationException(pub String);` | `return Err(AuthorizationException(text).into());`, `error.downcast_ref::<AuthorizationException>()` | `throw new AuthorizationException($m)` |
| `#[derive(Clone, Copy)] pub enum Annotation { IsReadOnly(bool), IsIdempotent(bool), IsDestructive(bool), IsOpenWorld(bool) }` | `annotations: &[Annotation::IsReadOnly(true), Annotation::IsIdempotent(true)]` | `#[IsReadOnly]`, `#[IsDestructive(false)]`, in the order of the attributes |
| `#[derive(Debug, Clone)] pub enum ToolResponse { Text(String), Error(String), Structured(Value) }` | `Ok(ToolResponse::Structured(json!({ "deleted": true })))` | `Response::text`, `Response::error`, `Response::structured` |
| `pub fn is_error(&self) -> bool` (on `ToolResponse`) | `response.is_error()` | `$response->isError()` |
| `pub fn text(&self) -> String` | `response.text()` | The text content. Structured: `json_encode($a, JSON_UNESCAPED_SLASHES \| JSON_UNESCAPED_UNICODE)` |
| `pub fn structured(&self) -> Option<&Value>` | `response.structured()` | `getStructuredContent()`, Pest `toolPayload($r)` |
| `pub fn to_result(&self) -> Value` | `php::json_encode(&response.to_result(), php::JsonFlags::UNESCAPED_UNICODE)` | The `result` of `tools/call`: `content`, `isError`, then `structuredContent` |
| `#[derive(Clone, Default)] pub struct Gate { pub permissions: Vec<&'static str>, pub any_permissions: Vec<&'static str>, pub superadmin_only: bool }` | `Gate { permissions: vec![permission_catalogue::CIVIC_CROSSINGS], ..Gate::default() }` | `$permissions`, `$anyPermissions`, `$superadminOnly` |
| `pub enum Handler { Audited { gate: Gate, deletion_warning: Option<DeletionWarning>, run: Run }, Public(PublicRun), SearchTools, ExecuteTools }` | `handler: Handler::Audited { gate: crossings_tool::gate(), deletion_warning: None, run: \|args, context\| Box::pin(run(args, context)) }` | `extends AuditedTool`, `extends PublicTool`, and the two catalogue tools of laravel/mcp |
| `pub struct Tool { pub name: &'static str, pub title: &'static str, pub description: &'static str, pub annotations: &'static [Annotation], pub schema: fn(&JsonSchema) -> Props, pub output_schema: fn(&JsonSchema) -> Props, pub handler: Handler }` | `pub fn tool() -> Tool { Tool { name: "delete-crossing", .., schema, output_schema: json_schema::none, handler } }` | A tool class with `#[Name]`, `#[Title]`, `#[Description]` |
| `pub fn to_array(&self) -> Value` (on `Tool`) | `tool.to_array()` | `Tool::toArray()`, the entry of `tools/list` |

`json_schema.rs`:

| Signature | Usage | PHP |
|---|---|---|
| `pub type Props = Vec<(String, Type)>;` | `vec![("id".into(), schema.integer().required())]` | The array that `schema()` returns, in its order |
| `pub struct JsonSchema;` | `pub fn schema(schema: &JsonSchema) -> Props` | `JsonSchema $schema` |
| `pub fn none(_schema: &JsonSchema) -> Props` | `output_schema: json_schema::none` | A tool without `schema()` or without `outputSchema()` |
| `pub fn string(&self) -> Type`, and the same for `integer`, `number`, `boolean`, `array` (on `JsonSchema`) | `schema.string()` | `$schema->string()` |
| `pub fn object(&self, properties: Props) -> Type` | `schema.object(vec![..])`, `schema.object(Vec::new())` | `$schema->object([..])`, `$schema->object()` |
| `#[derive(Clone)] pub struct Type` (private fields) | `fn id_field(schema: &JsonSchema) -> Type` | `Illuminate\JsonSchema\Types\Type` and its subclasses |
| `pub fn required(self) -> Self`, `pub fn nullable(self) -> Self` | `.required()`, `.nullable()` | `->required()`, `->nullable()`. No `false` form |
| `pub fn title(self, value: impl Into<String>) -> Self`, `pub fn description(self, value: impl Into<String>) -> Self` | `.description("Numeric id.")` | `->title(..)`, `->description(..)` |
| `pub fn r#enum(self, values: impl IntoIterator<Item: Into<Value>>) -> Self` | `.r#enum(["draft", "published"])`, `.r#enum(CONST.iter().copied())` | `->enum([..])` |
| `pub fn default(self, value: impl Into<Value>) -> Self` | `.default(50)`, `.default(json!([]))` | `->default(v)` |
| `pub fn min(self, value: impl Into<Value>) -> Self`, `pub fn max(self, value: impl Into<Value>) -> Self` | `.min(1).max(200)` | `->min(n)`, `->max(n)`: `minLength` on a string, `minimum` on an integer or a number, `minItems` on an array |
| `pub fn pattern(self, value: impl Into<String>) -> Self`, `pub fn format(self, value: impl Into<String>) -> Self` | `.format("date-time")` | `->pattern(..)`, `->format(..)`, string only |
| `pub fn items(self, r#type: Type) -> Self`, `pub fn unique(self) -> Self` | `schema.array().items(schema.string()).unique()` | `->items($type)`, `->unique()`, array only |
| `pub fn without_additional_properties(self) -> Self` | `schema.object(props).without_additional_properties()` | `->withoutAdditionalProperties()`, object only |
| `pub fn to_value(&self) -> Value` | `schema.object(props).to_value()` | `->toArray()` |

Facts:

- Never print a `to_array`, `to_result` or `to_value` with `serde_json::to_string`. `tools/list` and `tools/call` go out through
  `php::json_encode(.., JsonFlags::UNESCAPED_UNICODE)` (`mcp.md` gotcha 1).
- The keys of a type print in the PHP order whatever the order of the calls: `title`, `description`, `default`, `enum`,
  the minimum, the maximum, `pattern`, `format`, `items`, `uniqueItems`, `additionalProperties`, `properties`, `type`,
  `required`. A nullable type prints `"type":["string","null"]`.
- `Tool::to_array` prints `"inputSchema":{"type":"object","properties":{}}` for a tool without arguments, `"annotations":{}`
  for a tool without annotations, and `outputSchema` only when `output_schema` gives a property.
- A modifier on the wrong kind (`.pattern(..)` on an integer) was a fatal error in PHP. Here it fails a debug build, so a
  test, and a release build prints no key for it.
- `ToolResponse::Structured` does not refuse an empty value, where `Response::structured([])` threw. `TODO(port)` in `tool.rs`.
- `union`, `anyOf` and `multipleOf` are not ported: no tool calls them.
- `AuthorizationException` answers 403 when it reaches the HTTP layer. Inside a tool call `audited_tool::handle` (wave 6) and
  `server::to_error_response` turn it into an error response with its text.
