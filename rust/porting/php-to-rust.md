# Appendix: PHP language and standard library idioms

Read `PORTING.md` first. This appendix covers plain PHP and `Illuminate\Support` helpers, not framework features. Framework topics have their own appendix: errors, config and `abort` in `core.md`, logging and files on disks in `services.md`, model dates and casts in `models.md`.

Citations: `docs/x.md#anchor` is the `laravel-rust` 0.1.3 docs folder. `core/src/...` is `laravel-rust-core-0.1.3/src`. `serde_json/src/...` is `serde_json-1.0.154/src`. "PHP probe" means the behavior was measured with PHP 8.4.24 and the app's Laravel vendor tree, on 2026-12-01.

## 1. What the app uses (grep over `app/`, 673 files)

| Idiom | Count | Idiom | Count |
|---|---|---|---|
| `??` / `??=` | 1928 / 26 | `===` / `!==` | 1122 / 1021 |
| `?->` | 471 | loose `==` / `!=` | 0 / 1 (`PromisePresenter.php:534`) |
| `?:` | 562 | `isset(` / `empty(` / `is_null(` | 219 / 165 / 0 |
| `(int)` / `(float)` / `(string)` / `(bool)` | 450 / 142 / 1059 / 164 | `is_array(` / `is_string(` | 280 / 207 |
| `array_values` / `array_key_exists` / `array_map` / `array_filter` | 177 / 138 / 83 / 72 | `in_array(..., true)` / non-strict | 156 / 6 |
| `trim` family | 477 | `mb_strlen` / `mb_substr` / `mb_strtolower` | 37 / 27 / 22 |
| `str_starts_with` / `str_contains` / `str_ends_with` | 84 / 68 / 15 | `sprintf` / `implode` / `explode` | 84 / 94 / 24 |
| `preg_match` / `preg_replace` / `preg_split` | 67 / 37 / 6 | `Str::uuid` / `Str::slug` / `Str::random` | 19 / 17 / 10 |
| `collect(` | 52 | `usort` / `ksort` / `arsort` / `uksort` | 18 / 4 / 2 / 1 |
| `->format('Y-m-d')` | 109 | `now()` / `Carbon::` / `CarbonImmutable::` | 110 / 32 / 27 |
| `toIso8601String` | 61 | `json_encode` / `json_decode` | 33 / 31 |
| `match (` | 51 (12 are `match (true)`) | `try` / `catch (\Throwable` | 161 / 93 |
| `fn (` / `function (` | 545 / 297 | `const X =` / `self::X` | 560 / 856 |
| `public static function` | 603 | `private static ?array $x = null` caches | 80 |
| `readonly` props / `readonly class` | 222 / 4 | custom exception classes | 20 |
| `hash_hmac` / `sha1` / `md5` / `crc32` | 5 / 13 / 3 / 2 | `round(` / `number_format(` | 69 / 6 |

Not used, do not build support for: PHP `enum`, `yield`, `intval`, `is_null`, `Str::limit`, `diffForHumans`, `random_int`, `mt_rand`, `shuffle`, `uniqid`, `compact`, `extract`. The code has `declare(strict_types=1)` in no file, but it has no loose `==` either.

## 2. Shared helper module (decision D1)

Many PHP functions have no exact Rust or framework twin. Rows below call `php::<fn>` after `use crate::support::php;`. The coordinator writes this one file, `rust/src/support/php.rs`, with golden tests built from section 13. If you need a helper the table does not list, write `TODO(port): needs php::<name>`.

| Helper | Replaces |
|---|---|
| `trim(s: &str) -> &str`, `rtrim`, `ltrim` | `trim($s)` with the default set `" \t\n\r\0\x0B"` |
| `truthy_str(s: &str) -> bool`, `truthy(v: &Value) -> bool` | PHP truthiness, `empty()`, `?:`, `array_filter` without callback |
| `blank_str(s: &str) -> bool` | `blank()` / `filled()` on a string (`trim` then empty) |
| `to_int(s: &str) -> i64`, `to_float(s: &str) -> f64`, `is_numeric(s: &str) -> bool` | `(int) $string`, `(float) $string`, `is_numeric` |
| `round(value: f64, places: i32) -> f64` | `round()` |
| `number_format(value: f64, decimals: usize, point: &str, sep: &str) -> String` | `number_format()` |
| `substr(s: &str, start: i64, len: Option<i64>) -> &str` | byte `substr` (clamps, never panics) |
| `mb_substr(s: &str, start: i64, len: Option<i64>) -> String` | `mb_substr` with a negative start or length |
| `mb_strimwidth(s: &str, width: usize, marker: &str) -> String` | `mb_strimwidth($s, 0, $w, $marker)` |
| `json_encode(v: &Value, flags: JsonFlags) -> String` | `json_encode` where bytes matter (hash, ETag, size limit) |
| `hash_equals(known: &str, user: &str) -> bool` | `hash_equals` (constant time) |
| `str_slug(s: &str) -> String` | `Str::slug` with PHP's transliteration (decision D3) |
| `parse_date(s: &str) -> laravel::Result<Timestamp>` | `Carbon::parse($s)` (decision D6) |

## 3. Arrays: pick the Rust shape

| PHP | Rust | Source |
|---|---|---|
| Array literal with fixed keys that leaves the server (props, API body). `app/Support/RoznamaToday.php:43` | `#[derive(Serialize)] struct`, fields in the PHP key order. A key that is not snake_case gets `#[serde(rename = "serverYear")]`. Use `rename_all = "camelCase"` only when every key is camelCase | PORTING.md rule 4 |
| One-off literal returned once | `serde_json::json!({ "a": x, "b": y })`. `preserve_order` keeps the order | `rust/Cargo.toml` |
| `list<T>` (`[]`, `$a[] = $x`) | `Vec<T>`, `v.push(x)` | std |
| `array<string, T>` that is iterated or serialized | `serde_json::Map<String, Value>` or `indexmap::IndexMap<String, T>` (crate C1). Never `HashMap` (random order) or `BTreeMap` (sorted) | serde_json/src/map.rs:3 |
| `array<string, T>` used only for lookups | `HashMap<String, T>` is fine | std |
| `array<int, T>` with gaps (ids as keys, `keyBy('id')`) | `IndexMap<i64, T>`. serde writes integer keys as strings, the same as PHP | |
| `array{0: int, 1: string}` | tuple `(i64, String)`. It serializes as a JSON array, the same as PHP | |
| Decoded JSON, request arrays checked with `is_array` / `is_string` | `serde_json::Value`. `is_array($x)` becomes `x.is_array()` or `x.as_array()`, `is_string` becomes `x.as_str()` | |
| `$a['k'] = $v` on an existing key | `map.insert(k, v)`. The key keeps its position, the same as PHP | serde_json/src/map.rs:134 |
| `unset($a['k'])` | `map.shift_remove("k")`. NEVER `map.remove("k")`: with `preserve_order` it swaps the last key into the hole | serde_json/src/map.rs:160, 246 |
| `array_key_exists('k', $a)` | `map.contains_key("k")` (true for a null value) | |
| `isset($a['k'])` | `map.get("k").is_some_and(\|v\| !v.is_null())` | |
| `isset($a['k']['j'])`, `data_get($a, 'k.j')` (13) | `v.pointer("/k/j")`, then `.filter(\|v\| !v.is_null())`. A key with `/` or `~` must be written `~1` or `~0`. `data_get` with `*` has NO EQUIVALENT | serde_json/src/value/mod.rs:779 |
| `data_get($a, 'k', $default)` | `v.pointer("/k").cloned().unwrap_or(json!(default))`. PHP returns the default for a missing key, not for a null value | |
| `array_merge($a, $b)` on lists | `a.extend(b)` | |
| `array_merge($a, $b)` on string keys | `a.append(&mut b)` on a `Map`: an existing key keeps its place, its value changes, the same as PHP | serde_json/src/map.rs:274 |
| `$a + $b` | `for (k, v) in b { a.entry(k).or_insert(v); }` | |
| `const X = ['a', 'b']` | `const X: &[&str] = &["a", "b"];` | |
| `const X = ['k' => 'v']` | `const X: &[(&str, &str)] = &[("k", "v")];` lookup `X.iter().find(\|(k, _)\| *k == key).map(\|(_, v)\| *v)` | |
| `JsonMap::of($map)` (`app/Support/JsonMap.php`) | Always a `Map`. An empty `Map` already prints `{}` | |

An empty PHP array always prints `[]`, also when the code means a map. A Rust empty `Map` prints `{}`. When a PHP map can be empty and the code does not wrap it in `JsonMap::of` or `(object)`, keep the `[]`: `TODO(port): PHP sends [] when empty`. When PHP removes items from a list without `array_values` or `->values()` and the array reaches JSON, PHP sends an object with index keys (`{"1":2,"2":3}`, PHP probe). Flag it the same way.

## 4. Null handling and truthiness

| PHP | Rust |
|---|---|
| `$x ?? $d` on a nullable value | `x.unwrap_or(d)`, `x.as_deref().unwrap_or("")`, `x.unwrap_or_else(\|\| ...)` when `$d` has a cost or a side effect |
| `$a['k'] ?? $d` | `a.get("k").filter(\|v\| !v.is_null()).cloned().unwrap_or(d)`. `??` treats a null value as missing |
| `$x ??= $v` | `x.get_or_insert_with(\|\| v)`, or `if x.is_none() { x = Some(v); }` |
| `$x ?? throw new E(...)` | `x.ok_or_else(\|\| E::new(...))?` |
| `$m?->field`, `$m?->method()` | `m.as_ref().map(\|m\| m.field.clone())`, `.and_then(...)` when the method returns an `Option` |
| `$a ?: $b` | `if php::truthy_str(&a) { a } else { b }`. NOT `??`: `""`, `"0"`, `0` and `[]` also take `$b` |
| `Str::slug($n) ?: 'org'` (`ExternalDataController.php:142`) | `let s = php::str_slug(&n); if php::truthy_str(&s) { s } else { "org".to_string() }` |
| `empty($s)` / `! empty($s)` | `!php::truthy_str(&s)` / `php::truthy_str(&s)` |
| `empty($list)`, `if ($list)` | `list.is_empty()`, `!list.is_empty()` |
| `blank($s)` / `filled($s)` (77) | `php::blank_str(&s)` / `!php::blank_str(&s)`. `blank(0)` and `blank(false)` are false. `blank([])` is true |
| `if ($obj)` on a nullable object | `if let Some(obj) = &obj` |
| `array_filter($a)` without callback | `a.retain(\|v\| php::truthy_str(v))`. It drops `"0"` too |
| `$x === null` / `!== null` | `x.is_none()` / `x.is_some()` |

Falsy in PHP: `false`, `0`, `0.0`, `-0.0`, `""`, `"0"`, `[]`, `null`. Not falsy: `"0.0"`, `" "`, `"false"` (PHP probe: `(bool) "0.0"` is true).

## 5. Comparison and numbers

| PHP | Rust | Note |
|---|---|---|
| `===`, `!==` | `==`, `!=` on the same type | The app has no loose `==` |
| `in_array($x, $list, true)` | `list.contains(&x)`. On `&[&str]` with a `String`: `list.contains(&x.as_str())` | |
| `in_array($x, $list)` (6, loose) | Check both types. `"1" == 1` is true in PHP. When both are strings or both ints, `contains` | |
| `$a <=> $b` on ints / strings | `a.cmp(&b)` | String order is byte order, the same as `strcmp` |
| `$a <=> $b` on floats | `a.total_cmp(&b)` | Differs only for NaN and `-0.0` |
| `'10' <=> '9'` | PHP compares two numeric strings as numbers (`1`). Parse first: `php::to_int(a).cmp(&php::to_int(b))` | PHP probe |
| PHP `int` | `i64`. Use `usize` only for an index or a length, and convert with `as` or `try_from` | |
| `$a / $b` on ints | `a as f64 / b as f64`. PHP gives a float unless the division is exact (`7/2` is `3.5`, `6/2` is `3`) | |
| `(int) ($a / $b)`, `intdiv($a, $b)` | `a / b` on `i64`. Both truncate toward zero | |
| `$a % $b` | `a % b`. The sign follows the dividend in both (`-7 % 3` is `-1`) | |
| `fmod($a, $b)` | `a % b` on `f64` | |
| `floor`, `ceil`, `abs`, `max($a, $b)` | `x.floor()`, `x.ceil()`, `x.abs()`, `a.max(b)`. PHP `floor` returns a float, so `(int) ceil($x)` is `x.ceil() as i64`. A mix of int and float is `f64` | |
| `max($array)`, `min($array)` | `v.iter().max()` returns `Option`. PHP throws `ValueError` on an empty array: `.expect("max of an empty array")` keeps the 500 | |
| `round($x, $n)` (69), `(int) round($x)` | `php::round(x, n)`, `php::round(x, 0) as i64`. `(x * 100.0).round() / 100.0` is WRONG for `0.285` (PHP gives `0.29`) | PHP probe |
| `number_format($x, $d)` (6) | `php::number_format(x, d, ".", ",")`. `number_format($x, 1, '.', '')` is `php::number_format(x, 1, ".", "")` | |
| `sprintf('%.2f', $x)`, `'%05.2f'`, `'%02d'`, `'%x'` | `format!("{x:.2}")`, `{x:05.2}`, `{x:02}`, `{x:x}` | `%.2f` does not pre-round: `0.285` gives `0.28` in both |
| `sprintf('%s', $x)` | `format!("{x}")`. A PHP `null` prints `""`, a `false` prints `""`, a `true` prints `"1"` | |
| `(int) $string` | `php::to_int(&s)`. `"12abc"` is `12`, `"abc"` is `0`, `"3.9"` is `3`. `s.parse::<i64>()` fails on all three | PHP probe |
| `(int) $string` on a validated integer field | Use the typed `i64` field of the input struct (`validation.md`) | |
| `(float) $string` | `php::to_float(&s)` (`"1e3"` is `1000`) | |
| `(int) $float` | `x as i64` (truncates) | |
| `(string) $int` / `(string) $float` | `n.to_string()` / `format!("{x}")`. `1.0` prints `1`, `0.1` prints `0.1` in both. From `1e15` up PHP writes an exponent, Rust does not | |
| `(string) $bool`, `(bool) $x` | `if b { "1" } else { "" }`, section 4 | |
| `is_numeric($s)` (21) | `php::is_numeric(&s)` | |

## 6. Strings and Arabic text

All Rust lengths below are in chars (code points), the unit of `mb_*`. Arabic strings stay byte for byte as in the PHP source.

| PHP | Rust | Source |
|---|---|---|
| `strlen($s)` | `s.len()` (bytes, the same as PHP) | |
| `mb_strlen($s)` | `s.chars().count()` | |
| `mb_substr($s, 0, $n)` | `s.take(n)` (a `&str`) with `use laravel::prelude::*` or `use laravel::str::Str` | docs/strings.md#substrings, core/src/str/mod.rs:154 |
| `mb_substr($s, $i)`, `mb_substr($s, $i, $n)`, negative `$i` | `php::mb_substr(&s, i, None)`, `php::mb_substr(&s, i, Some(n))` | |
| `substr($s, strlen('prefix'))` after a `str_starts_with` check | `s.strip_prefix("prefix").unwrap_or(&s)` | |
| `substr($s, 0, 5)`, other byte `substr` | `php::substr(&s, 0, Some(5))`. `&s[0..5]` panics when the string is short or the cut is inside a char | |
| `mb_strrpos($s, ' ')` | `s.rfind(' ').map(\|b\| s[..b].chars().count())`. `rfind` gives a byte index | |
| `strpos($s, $n)` | `s.find(n)` (byte index, `None` for `false`) | |
| `mb_strtolower($s)`, `Str::lower($s)` | `s.to_lowercase()` | |
| `strtolower($s)`, `strtoupper($s)` | `s.to_ascii_lowercase()`, `s.to_ascii_uppercase()`. PHP 8.2+ changes ASCII only (`'ÄB'` gives `'Äb'`) | PHP probe |
| `mb_strimwidth($s, 0, $w, '…')` | `php::mb_strimwidth(&s, w, "…")`. The marker counts toward the width | PHP probe |
| `str_contains`, `str_starts_with`, `Str::startsWith`, `str_ends_with` | `s.contains(x)`, `s.starts_with(x)`, `s.ends_with(x)`. An empty needle is `true` in both | |
| `str_replace('a', 'b', $s)` | `s.replace("a", "b")` | |
| `str_replace([$a1, $a2], [$b1, $b2], $s)` | `s.replace(a1, b1).replace(a2, b2)`, in order. PHP runs each pair over the result of the one before. Do NOT use `swap`: it replaces all keys at once, like `strtr` | docs/strings.md#replacing |
| `str_repeat($s, $n)` | `s.repeat(n)` | |
| `trim($s)`, `rtrim($s)`, `ltrim($s)` | `php::trim(&s)`, `php::rtrim(&s)`, `php::ltrim(&s)`. Rust `str::trim` also strips U+00A0 and other Unicode spaces. PHP does not | PHP probe |
| `trim($s, '-')`, `rtrim($s, '/')` | `s.trim_matches('-')`, `s.trim_end_matches('/')` | |
| `trim($s, '-_')` | `s.trim_matches(\|c\| "-_".contains(c))`. A PHP range like `'a..z'` must be expanded by hand | |
| `implode(',', $strings)`, `implode(',', $ints)` | `v.join(",")`, `v.iter().map(\|n\| n.to_string()).collect::<Vec<_>>().join(",")` | |
| `explode(',', $s)`, `explode(',', $s, $n)` with `$n > 0` | `s.split(',').collect::<Vec<_>>()`, `s.splitn(n, ',')`. `explode(',', '')` gives `[""]` in both | |
| `"x{$a}y"`, `'x'.$a.'y'`, `sprintf` | `format!("x{a}y")`, section 5 | |
| `rawurlencode($s)` (16) | `utf8_percent_encode(&s, RAWURLENCODE).to_string()` with `const RAWURLENCODE: &AsciiSet = &NON_ALPHANUMERIC.remove(b'-').remove(b'.').remove(b'_').remove(b'~');` (crate C2) | http/src/storage/laravel_cloud.rs:22 |
| `rawurldecode($s)` | `percent_decode_str(&s).decode_utf8()`. It returns `Err` on invalid UTF-8, where PHP returns the raw bytes. Handle `Err` as the next PHP step would | http/src/routing/assets.rs:14 |
| `urlencode`, `http_build_query` (3) | UNVERIFIED. `form_urlencoded` (in the lock file) writes `+` for a space, like `urlencode`. Check each site against PHP | |
| `Str::slug($s)` (17) | `php::str_slug(&s)`. NOT `s.slug()`: see the next table | |
| `str($s)->beforeLast($x)->toString()` | `s.before_last(x).to_string()`. Both return the whole string when `$x` is missing | docs/strings.md#substrings |
| `Str::of(class_basename($m))->snake(' ')` (1) | `name.snake().replace('_', " ")` | core/src/str/mod.rs:37 |
| `Str::random($n)`, `str()->random($n)` | `laravel::str::random(n)` (letters and digits, the same alphabet) | docs/strings.md#random-strings-and-identifiers |
| `Str::uuid()`, `(string) Str::uuid()` | `laravel::str::uuid()`, `.to_string()` (v4, lowercase) | core/src/str/random.rs:99 |
| `Str::ulid()` | `laravel::str::ulid().to_string()` | core/src/str/random.rs:142 |
| `strip_tags`, `htmlspecialchars` (3) | NO EQUIVALENT. `TODO(port): strip_tags`. Templates escape by themselves (`inertia.md`) | |
| Heredoc and nowdoc (3) | Raw string `r#"..."#`. PHP 7.3+ removes the closing marker's indent from every line. Remove it by hand, and keep the PHP trailing newline rule: no newline before the closing marker | |

`Str::slug` differs in two ways (PHP probe, core/src/str/case.rs:43):

| Input | PHP `Str::slug` | Rust `"..".slug()` |
|---|---|---|
| `مرحبا بالعالم` | `mrhba-balaaalm` | `مرحبا-بالعالم` |
| `دمشق` | `dmshk` | `دمشق` |
| `Café_x@y` | `cafe-x-at-y` | `café-x-at-y` |

PHP transliterates to ASCII first (voku/portable-ascii). Rust keeps letters. `"..".ascii().slug()` uses `deunicode`, whose Arabic table is not voku's, so it is not a fix. Slugs are stored and appear in URLs. See D3. Also do not swap the app's hand-written truncation (`TierlistPostText.php:119`, `Preview/Arabic.php:47`) for `limit()`: Rust `limit` counts chars, trims the end, and adds `...` (core/src/str/text.rs:3).

## 7. Regular expressions (crate C3: `regex`)

| PHP | Rust |
|---|---|
| A pattern literal | `static RE: LazyLock<Regex> = LazyLock::new(\|\| Regex::new(r"...").expect("valid regex"));` at module level. Never compile in a loop |
| Delimiters `/.../`, `#...#`, `~...~` | Drop them. `\/` stays legal: the crate accepts an escape of any ASCII punctuation except `<` and `>` (regex-syntax/src/lib.rs:305) |
| PHP string escapes | Write the regex as PCRE receives it. The PHP single-quoted `'[^\\\\]'` reaches PCRE as `[^\\]`, so Rust gets `r"[^\\]"` |
| Flag `u` | Nothing. Rust classes are Unicode by default |
| No `u` flag | PCRE `\d`, `\s`, `\w`, `\b` are ASCII. Rust `\d` matches `٣`. Write `[0-9]`, `(?-u:\s)`, `(?-u:\w)`, `(?-u:\b)` (PHP probe: `/\d/` does not match `٣`, `/\d/u` does) |
| Flags `i`, `s`, `m`, `x` | `(?i)`, `(?s)`, `(?m)`, `(?x)` at the start |
| `$` at the end, no `m` and no `D` flag | `\n?\z`. PCRE `$` also matches before one final `\n` (PHP probe: `/^a$/` matches `"a\n"`) |
| `\z`, `\A` | the same |
| `\<`, `\>` | PCRE: a literal `<` or `>`. Rust: a word boundary. Write `<` and `>` |
| `preg_match($p, $s)` | `RE.is_match(s)` |
| `preg_match($p, $s, $m)` then `$m[1]` | `let Some(m) = RE.captures(s) else { ... };` then `m.get(1).map_or("", \|g\| g.as_str())`. `&m[1]` panics when the group did not match. PHP gives `""` there |
| `preg_replace($p, $r, $s)` | `RE.replace_all(s, r).into_owned()`. Write `$1` in `$r` as `${1}`: Rust reads `$1a` as a group named `1a` |
| `(string) preg_replace(...)`, `preg_replace(...) ?? $s` | The same as above. PHP returns `null` only on invalid UTF-8, which a `&str` cannot hold |
| `preg_split($p, $s)` | `RE.split(s).collect::<Vec<_>>()`. Both keep empty pieces |
| `preg_split(..., -1, PREG_SPLIT_NO_EMPTY)` | `RE.split(s).filter(\|p\| !p.is_empty())` |
| `array_filter(preg_split(...))` | `.filter(\|p\| php::truthy_str(p))`: it also drops `"0"` |
| `preg_quote($s)` | `regex::escape(&s)` |
| Lookahead, lookbehind (3 patterns), backreference `\1` (1 pattern) | NO EQUIVALENT in `regex`. Rewrite by hand. `(?=\s\|$)` at the end of `ArabicPersonName.php` becomes `(?:\s\|\z)` when only the groups are read. Otherwise `TODO(port): lookaround`. See D4 |

## 8. Collections, array functions, sorting

There is no collection type in Laravel Rust. Queries return `Vec<Model>` (docs/queries.md, `.get().await?`). Use std iterators. When the body of `map`, `filter` or `each` calls `.await`, write a `for` loop: an iterator closure cannot await.

| PHP | Rust |
|---|---|
| `collect($a)->map(fn)->values()->all()`, `array_map(fn, $list)` | `a.iter().map(f).collect::<Vec<_>>()` |
| `array_map` on a string-keyed array | Keys stay: `map.iter().map(\|(k, v)\| (k.clone(), f(v))).collect::<IndexMap<_, _>>()` |
| `->filter(fn)->values()`, `array_values(array_filter($a, fn))` | `a.into_iter().filter(f).collect::<Vec<_>>()` |
| `->filter(fn)` without `values()`, result reaches JSON | See the end of section 3 |
| `->pluck('k')`, `array_column($a, 'k')` | `a.iter().map(\|x\| x.k.clone())` |
| `->pluck('v', 'k')`, `array_column($a, 'v', 'k')` | `.map(\|x\| (x.k.clone(), x.v.clone())).collect::<IndexMap<_, _>>()` |
| `->keyBy('id')` | `collect::<IndexMap<_, _>>()`. A later duplicate replaces the value and keeps the first position, the same as PHP |
| `->groupBy('k')` | `let mut g: IndexMap<String, Vec<T>> = IndexMap::new(); for x in a { g.entry(x.k.clone()).or_default().push(x); }` Groups keep first-seen order. Not `chunk_by` (adjacent runs only) |
| `->mapWithKeys(fn)` | `.map(f).collect::<IndexMap<_, _>>()` |
| `->unique()`, `array_unique` | `let mut seen = HashSet::new(); v.retain(\|x\| seen.insert(x.clone()));` keeps the first, the same as PHP. PHP compares loosely (`1` and `'1'` are one value). The PHP result keeps the old keys: add `values()` logic as section 3 says |
| `->sum('k')`, `array_sum` | `.map(\|x\| x.k).sum::<i64>()`, or `f64` when any value is a float |
| `->count()`, `count($a)`, `->isEmpty()`, `->isNotEmpty()` | `v.len()`, `v.is_empty()`, `!v.is_empty()` |
| `->first()`, `->first(fn)`, `->last()` | `.first()`, `.iter().find(f)`, `.last()`. All return `Option` where PHP returns `null` |
| `->contains($v)`, `->contains(fn)` | `.contains(&v)`, `.iter().any(f)` |
| `->reject(fn)`, `->take($n)`, `->flatMap(fn)`, `->flatten()` (one level), `->reduce(fn, $init)` | `.filter(\|x\| !f(x))`, `.take(n)`, `.flat_map(f)`, `.flatten()`, `.fold(init, f)` |
| `->each(fn)`, `->when($c, fn)` | `for x in &a { ... }` (`return false` in PHP is `break`), `if c { ... }` |
| `->chunk($n)`, `array_chunk` | `.chunks(n)` |
| `->except([...])`, `Arr::except`, `->only([...])`, `Arr::only` | `map.retain(\|k, _\| !KEYS.contains(&k.as_str()))`, and the same without `!` |
| `array_keys`, `array_slice($a, $o, $n)` | `map.keys()`, `a.iter().skip(o).take(n)` |
| `array_flip`, `array_fill_keys` | `collect::<IndexMap<_, _>>()` from swapped pairs |
| `array_is_list($a)` (12) | On a `Value`: `v.is_array()`. The JSON decoder already decides |
| `usort($a, fn ($x, $y) => $x['n'] <=> $y['n'])` | `a.sort_by(\|x, y\| x.n.cmp(&y.n))`. Both sorts are stable (PHP 8+). Never `sort_unstable_by` |
| `usort` with a callback that returns any int | `.sort_by(\|x, y\| cb(x, y).cmp(&0))` |
| `usort(... strcmp($a['name_ar'], $b['name_ar']))` | `.sort_by(\|a, b\| a.name_ar.cmp(&b.name_ar))` (byte order in both) |
| `->sortBy('k')`, `->sortByDesc('k')` | `.sort_by(\|a, b\| a.k.cmp(&b.k))`, `.sort_by(\|a, b\| b.k.cmp(&a.k))`. Ties keep their order in both |
| `ksort($map)` on non-numeric string keys | `map.sort_keys()` (`Map` or `IndexMap`) | 
| `ksort` on numeric keys | Keys as `i64`, then `sort_keys()`. On numeric strings, `sort_keys` gives `"10" < "9"`, PHP gives `9 < 10` |
| `arsort($counts)` | `counts.sort_by(\|_, a, _, b\| b.cmp(a))` on an `IndexMap` (stable) |

## 9. Dates and time

`laravel::now()` returns a `ZonedDateTime` in UTC and follows the test clock. Never call `ZonedDateTime::now()` or `SystemTime::now()` (docs/time.md#the-current-time, core/src/clock.rs:35). The app timezone is UTC (`config/app.php:14`), so `now()` maps one to one. `Dates` and `ToSpan` come with the prelude.

| PHP | Rust | Source |
|---|---|---|
| `now()`, `Carbon::now()`, `CarbonImmutable::now('UTC')` | `laravel::now()` | docs/time.md#the-current-time |
| `Carbon::now($tz)`, `now()->timezone($tz)` | `laravel::now().in_tz(&tz)?` | docs/time.md#timezones, jiff zoned.rs:677 |
| `->startOfDay()`, `->endOfDay()` | `.start_of_day()?`, `.end_of_day()?` (they return `Result`) | docs/time.md#date-arithmetic |
| `today()` | `laravel::time::today()` (a `civil::Date`, UTC) | core/src/time/dates.rs:161 |
| `->addDays($n)`, `->subDays($n)`, `->addMinutes($n)`, `->isPast()` | `.plus(n.days())`, `.minus(n.days())`, `.plus(n.minutes())`, `.is_past()` | docs/time.md#date-arithmetic |
| Mutable `Carbon`: `$b = $a->addDay();` | `$a` changed too. Rust values never change: `let b = a.plus(1.days()); let a = b.clone();` when PHP reads `$a` after | |
| `$a->diffInDays($b, false)`, `(int) $a->diffInDays($b)` | `a.diff_in_days(&b)` (`b - a`, whole days, signed). Carbon 3 returns a float. `(int)` truncates it the same way | core/src/time/dates.rs:215 |
| `->day`, `->month`, `->year` | `.day()`, `.month()`, `.year()` (`i8`, `i8`, `i16`). Index with `(d.month() - 1) as usize` | jiff zoned.rs:727 to 810 |
| `->format('Y-m-d')` (109), `->toDateString()` (23) | `.format("%Y-%m-%d")` | core/src/time/dates.rs:140 |
| `->format('Y')`, `'n'`, `'j'`, `'d-m-Y'`, `'Ymd'`, `'YmdHi'`, `'Y-m'` | `"%Y"`, `"%-m"`, `"%-d"`, `"%d-%m-%Y"`, `"%Y%m%d"`, `"%Y%m%d%H%M"`, `"%Y-%m"` | jiff fmt/strtime/mod.rs:161 |
| `->toIso8601String()` (61), `->toDateTimeString()` | `.format("%Y-%m-%dT%H:%M:%S%:z")` gives `2026-01-01T00:00:00+00:00`, the same as Carbon. `.format("%Y-%m-%d %H:%M:%S")` | PHP probe |
| `$m->created_at?->toIso8601String()` | `m.created_at.map(\|t\| t.format("%Y-%m-%dT%H:%M:%S%:z"))`. A `Timestamp` formats in UTC | docs/time.md#formatting-dates |
| `CarbonImmutable::createFromFormat('Y-m-d', $s, $tz)->startOfDay()` | `civil::Date::strptime("%Y-%m-%d", &s)?.in_tz(&tz)?` (midnight in `$tz`) | docs/time.md#parsing-dates |
| `Carbon::createFromFormat('d-m-Y', $s)` | `civil::Date::strptime("%d-%m-%Y", &s)?`. PHP keeps the current time of day. Check what the caller reads | |
| `Carbon::parse($s)` (18) | `php::parse_date(&s)?` (D6). Jiff parsing is strict: a `Timestamp` needs an offset | docs/time.md#parsing-dates |
| `in_array($tz, timezone_identifiers_list(), true)` (`Poll.php:49`) | `laravel::time::tz::db().get(&tz).is_ok()`. UNVERIFIED: jiff may accept alias names PHP's list leaves out | jiff tz/db/mod.rs:34, 511 |
| `date('Y')`, `time()` | `laravel::now().format("%Y")`, `laravel::now().timestamp().as_second()` | |
| `hrtime(true)`, `microtime(true)` to measure a duration | `std::time::Instant::now()` and `.elapsed()` | |
| `diffForHumans()` | Not used. `for_humans()` is English only | docs/time.md#the-time-between-dates |
| `IntlDateFormatter` Hijri (`RoznamaToday.php:61`) | NO EQUIVALENT. `TODO(port): Hijri date`. See D7 | |

A model date serializes differently: Eloquent writes `2026-01-01T00:00:00.000000Z`, a jiff `Timestamp` writes `2026-01-01T00:00:00Z` (PHP probe, docs/time.md#storing-and-serializing-dates). `models.md` owns the fix.

## 10. JSON

| PHP | Rust | Source |
|---|---|---|
| `response()->json($x)`, Inertia props | `core.md`, `inertia.md`. Parsed JSON is equal, bytes need not be | |
| `json_encode($x)` hashed, used as an ETag, stored, or measured with `strlen` | `php::json_encode(&value, flags)`. Sites: `CompassRuns.php:77` (share id stored in the database), `TierlistLeaderboard.php:165`, `PromisesPublicApiController.php:92`, `BootstrapController.php:18`, `HandleInertiaRequests.php:87`, size limits in `AccountRules.php`, `TransitRules.php`, `AuditAdminWrites.php`, `BoardController.php` | |
| `json_encode($x, JSON_UNESCAPED_UNICODE \| JSON_UNESCAPED_SLASHES)` for a file or a log line | `serde_json::to_string(&x)?` when the value has no float. Otherwise `php::json_encode` | |
| `JSON_PRETTY_PRINT` (6) | `php::json_encode` with the pretty flag. PHP indents with 4 spaces, `to_string_pretty` with 2. `PrettyFormatter::with_indent(b"    ")` matches the layout | serde_json/src/ser.rs:1958 |
| `json_decode($s, true)` | `serde_json::from_str::<Value>(&s).ok()` (PHP gives `null` on invalid JSON) | |
| `json_decode($s, true, flags: JSON_THROW_ON_ERROR)` | `serde_json::from_str::<Value>(&s)?` | |
| `json_decode` into a known shape | `serde_json::from_str::<MyStruct>(&s)`. A missing or mistyped field fails the whole parse, where PHP reads `null`. Keep `Value` when PHP checks types by hand | |

Byte differences between PHP `json_encode` and `serde_json` (PHP probe): PHP without flags writes `\/` and `\u062f`. PHP writes the float `1.0` as `1`, serde_json writes `1.0`. PHP writes `1e25` as `1.0e+25` and `0.00001` as `1.0e-5`. Shortest digits are the same (`0.1 + 0.2` is `0.30000000000000004` in both). A test that compares `json!({"lat": 36})` with a Rust `36.0` fails, because serde_json keeps integers and floats apart (`testing.md`).

## 11. Hashing, encoding, random (crates C4)

| PHP | Rust | Source |
|---|---|---|
| `hash('sha256', $s)` | `hex::encode(Sha256::digest(s.as_bytes()))` with `use sha2::{Digest, Sha256};` | docs/authentication.md#request-guards |
| `sha1($s)` | `hex::encode(Sha1::digest(s.as_bytes()))` with `use sha1::{Digest, Sha1};` | sha1/src/lib.rs:10 |
| `md5($s)` | `hex::encode(Md5::digest(s.as_bytes()))` with `use md5::{Digest, Md5};` (package `md-5`, library `md5`) | md-5/Cargo.toml:52 |
| `hash_hmac('sha256', $msg, $key)` | `let mut mac = Hmac::<Sha256>::new_from_slice(key.as_bytes()).expect("HMAC accepts keys of any length"); mac.update(msg.as_bytes()); hex::encode(mac.finalize().into_bytes())` with `use hmac::{Hmac, KeyInit, Mac};` | core/src/crypt/hmac.rs:3 to 17 |
| `(string) config('app.key')` as an HMAC key | `laravel::config().app.key.clone().unwrap_or_default()`. It is the raw `base64:...` text, the same bytes PHP uses. Do not decode it | core/src/config/app.rs:34 |
| `hash_equals($a, $b)` | `php::hash_equals(&a, &b)` | |
| `crc32($s)` | `CRC32.checksum(s.as_bytes())` with `const CRC32: crc::Crc<u32> = crc::Crc::<u32>::new(&crc::CRC_32_ISO_HDLC);`. Do the `%` in `i64`: `(i64::from(c) % last_page)` | crc/src/crc32.rs:10, 17 |
| `hash('xxh128', $s)` (1) | UNVERIFIED: `format!("{:032x}", xxhash_rust::xxh3::xxh3_128(s.as_bytes()))` (crate `xxhash-rust`, feature `xxh3`). Check against the golden value | |
| `base64_encode($b)`, `bin2hex($b)` | `STANDARD.encode(b)` with `use base64::Engine; use base64::engine::general_purpose::STANDARD;`, `hex::encode(b)` | core/src/crypt/mod.rs:13 |
| `random_bytes($n)` | `let mut b = [0u8; N]; getrandom::fill(&mut b)?;` | getrandom/src/lib.rs:87 |
| `Hash::make` | `auth.md` 5.8 | |

## 12. Language constructs

| PHP | Rust | Source |
|---|---|---|
| `final class X` with only static methods and constants | A module `x` with free `pub fn` and `pub const`. `X::foo()` becomes `x::foo()`, `self::C` becomes `C` | auth.md 5.5 |
| A class with state (constructor, injected services) | `pub struct X { ... }` and `impl X`. Container rules: `core.md` | |
| `public const X = 'a';` in a class that is a struct | `impl X { pub const X: &str = "a"; }` | |
| Class constants used as an enum (`PollActionException::VOTING_CLOSED`) | Keep the `&str` constants. Do not add a Rust `enum`: the values reach JSON and the database | PORTING.md rule 3 |
| `final readonly class Preview` with promoted properties | `#[derive(Debug, Clone)] pub struct Preview { pub title: String, ... }`, plus `Serialize` when it reaches JSON | |
| Named arguments and defaults, `new Preview(title: $t, image: $i)` | A struct literal that names every field. Write the PHP default value for each field the call leaves out. Do not add `Default` | |
| `private static ?array $cache = null;` filled from a file or a constant | `static CACHE: LazyLock<T> = LazyLock::new(\|\| ...);`. PORT NOTE: PHP rebuilt it each request, Rust keeps it for the process. Only for data that does not change | std |
| A static cache of a query or a remote call, per request | `#[laravel::once] async fn ...` (owned, `Hash` args, `Clone` result) | laravel-rust/src/lib.rs:367 to 407 |
| `fn ($x) => $x * $k` | `\|x\| x * k` (it borrows `k`; add `move` when the closure outlives the scope) | |
| `function ($x) use (&$total) { $total += $x; }` (4) | `\|x\| total += x` (an `FnMut`), or a `for` loop | |
| A `callable` / `Closure` parameter | `impl Fn(&T) -> U`, or `&dyn Fn(&T) -> U` when it is stored | |
| First-class callable `strlen(...)`, `$this->foo(...)` (10) | The function path `str::len`, `Self::foo`, or a closure | |
| `match ($k) { 'a', 'b' => 1, default => 2 }` | `match k { "a" \| "b" => 1, _ => 2 }` | |
| `match` without `default` | `_ => panic!("unhandled match value {k:?}")`. PHP throws `UnhandledMatchError`, a 500. A panic in a handler is a 500 too | docs/errors.md#panics |
| `match (true) { $a => x, $b => y, default => z }` | `if a { x } else if b { y } else { z }` | |
| `...$args` spread into a call | Pass the slice or `Vec`. Spread into an array literal: `[a.as_slice(), b.as_slice()].concat()` | |
| `interface X` (3), `abstract class` (17) | A `trait`. A model base: `models.md` | |
| `trait X` used by controllers or tools (`ChecksTransitScope`, `ValidatesToolInput`, `DescribesCards`, `AnswersAdminWrites`) | Free functions in their own module. Pass what the trait read from `$this` as arguments. Model traits: `models.md` | |
| `instanceof` on an error | `e.is::<T>()` or `e.downcast_ref::<T>()` | core/src/error.rs:227, 238 |
| `env('X')` (1), `config('a.b')` (138) | `core.md` and docs/configuration.md#accessing-configuration-values | |
| `Log::warning('msg', ['k' => $v])` (34) | `tracing::warn!(k = %v, "msg")`. More in `services.md` | docs/logging.md#structured-fields |
| `resource_path('data/x.json')` (10), `public_path(...)` (17) | `laravel::config().app.resource_path("data/x.json")`, `.public_path(...)` (a `PathBuf`). See D5 | core/src/config/app.rs:69, 75 |
| `file_get_contents($localPath)` (21) | `tokio::fs::read_to_string(&path).await` (Cargo has `tokio` `fs`). `@file_get_contents` with a `false` check is `.ok()`. In a `LazyLock`, `std::fs::read_to_string`. `is_file($p)`: `tokio::fs::metadata(&p).await.is_ok_and(\|m\| m.is_file())` | |
| `basename($p)` | `Path::new(&p).file_name().and_then(\|n\| n.to_str()).unwrap_or("")`. PHP also strips a trailing `/` first | |
| `pathinfo($p, PATHINFO_FILENAME)` | `Path::new(&p).file_stem()`. For `.hidden` PHP gives `""`, Rust gives `.hidden` | |
| `Storage::`, `File::glob` | `services.md` | |

### Exceptions

| PHP | Rust | Source |
|---|---|---|
| `throw new RuntimeException('msg')` for developers | `return Err(laravel::Error::msg("msg"));` (500, message hidden outside debug) | docs/errors.md#returning-errors |
| A custom exception class with a fixed status | `#[derive(Debug, thiserror::Error, laravel::errors::Status)] #[error("...")] #[status(409)] pub struct X;` | docs/errors.md#errors-with-their-own-status |
| A custom exception class, no status (`UpstreamUnavailable`, `XApiException` family) | `#[derive(Debug, thiserror::Error)] #[error("{message}")] pub struct X { pub message: String }`. A PHP subclass chain (`XConfigurationException extends XPermanentException extends XApiException`) becomes one struct with a `kind` field. See D2 | |
| `DomainActionException` and its 10 subclasses (status from `httpStatus()`) | D2. Rendering is `core.md` | |
| `throw new X(...)` | `return Err(X { .. }.into());` in a fn that returns `laravel::Result<_>` | |
| `try { $v = op(); } catch (X $e) { ... }` | `let v = match op().await { Ok(v) => v, Err(e) => match e.downcast_ref::<X>() { Some(x) => { ... } None => return Err(e) } };` | core/src/error.rs:238 |
| `catch (\Throwable)`, `catch (\Exception)` (107) | `Err(_) => ...` catches every error. A Rust panic is not an error and is not caught. PHP also caught `TypeError` from bad data, which Rust stops at compile time or at the parse | |
| `catch (\Throwable $e) { report($e); return $fallback; }` | `.unwrap_or_else(\|e\| { laravel::report(e); fallback })` | docs/errors.md#reporting-and-carrying-on |
| `finally { cleanup(); }` (4) | `let result = async { ... Ok::<_, laravel::Error>(v) }.await; cleanup(); let v = result?;` | |

## 13. Golden values for the helpers (PHP probe)

| Call | PHP result |
|---|---|
| `trim(" \u{A0}x\u{A0} ")` | `"\u{A0}x\u{A0}"` |
| `round(0.285, 2)`, `round(1.955, 2)`, `round(2.5)`, `round(-2.5)`, `round(1234.5678, -2)` | `0.29`, `1.96`, `3`, `-3`, `1200` |
| `number_format(1234.5)`, `number_format(1234.567, 2)`, `number_format(0.5)`, `number_format(-0.4)`, `number_format(0.285, 2)`, `number_format(1234567.891, 1, '.', '')` | `"1,235"`, `"1,234.57"`, `"1"`, `"0"`, `"0.29"`, `"1234567.9"` |
| `(int) "12abc"`, `(int) "abc"`, `(int) "3.9"`, `(float) "1e3"` | `12`, `0`, `3`, `1000.0` |
| `mb_strimwidth('abcdef', 0, 4, '…')` | `"abc…"` |
| `json_encode(['q' => 'دمشق/حلب', 'n' => 1.0, 'v' => [0.5]])` | `{"q":"\u062f\u0645\u0634\u0642\/\u062d\u0644\u0628","n":1,"v":[0.5]}` |
| the same with `JSON_UNESCAPED_UNICODE \| JSON_UNESCAPED_SLASHES` | `{"q":"دمشق/حلب","n":1,"v":[0.5]}` |
| `json_encode(1e25)`, `json_encode(0.00001)`, `json_encode(1e16)`, `json_encode(-0.0)` | `1.0e+25`, `1.0e-5`, `10000000000000000`, `-0` |
| `md5('x')`, `sha1('x')` | `9dd4e461268c8034f5c8564e155c67a6`, `11f6ad8ec52a2984abaafd7c3b516503785c2072` |
| `hash('sha256', 'x')` | `2d711642b726b04401627ca9fbac32f5c8530fb1903cc4db02258717921a4881` |
| `hash_hmac('sha256', 'x', 'k')` | `c38edc8815c8489f64738978f44008f8596345545f0baa68ef6fcf5c53e57189` |
| `crc32('x')`, `hash('xxh128', 'x')` | `2363233923`, `5c7401c0ec22eeeeeaf06c6480b2cd11` |
| `base64_encode('x')`, `bin2hex('x')` | `eA==`, `78` |
| `Str::slug('مرحبا بالعالم')`, `Str::slug('حلب Aleppo')`, `Str::slug('Café_x@y')` | `mrhba-balaaalm`, `hlb-aleppo`, `cafe-x-at-y` |
| `Carbon::parse('2026-01-01 00:00:00')->toIso8601String()` | `2026-01-01T00:00:00+00:00` |

## 14. Gotchas that break silently

1. `Map::remove` reorders keys under `preserve_order`. Use `shift_remove` (serde_json/src/map.rs:160).
2. `HashMap` in a serialized struct gives a random key order. JSON parity fails only sometimes.
3. Rust `trim()` strips NBSP and other Unicode spaces. PHP `trim()` does not. Use `php::trim`.
4. `&s[a..b]` panics on a short string or inside an Arabic char. PHP `substr` never fails. Use `php::substr`, `take`, or `chars()`.
5. A Rust regex without `(?-u)` matches Arabic-Indic digits with `\d` and NBSP with `\s`. PHP without the `u` flag does not.
6. PCRE `$` accepts a final `\n`. Rust `$` does not.
7. `?:` and `empty()` treat `"0"` as false. `is_empty()` does not.
8. `$a['k'] ?? $d` gives `$d` for a null value. `map.get("k")` gives `Some(Null)`.
9. serde_json writes `36.0` where PHP writes `36`. The parsed values differ in a Rust test.
10. Mutable `Carbon` methods change the variable. Jiff values never change.
11. `laravel::now()` and the `Dates` helpers panic outside the application context, for example in a bare `tokio::spawn` (core/src/time/dates.rs:155). `format` panics on a bad directive (core/src/time/dates.rs:136).
12. `Dates` methods need `use laravel::prelude::*` or `use laravel::time::Dates`. Without it, `format` does not exist on `Timestamp`.
13. `.await` inside an iterator closure does not compile. Use a `for` loop.
14. The `Str` methods that cut (`take`, `before_last`, `after`) return a `&str` borrowed from the input. Call `.to_string()` before the input goes out of scope.
15. `resource_path` resolves under `rust/resources`, which has only `views/`. The PHP data files are in `resources/data` (D5).
16. `config('app.key')` is the `base64:` text. Hashes stored in the database (`PromiseVoteService.php:115`, `PollController.php:285`) use that text as the key.

## 15. Decisions for the coordinator

| Id | Question | Options |
|---|---|---|
| D1 | Shared helper file | A: `rust/src/support/php.rs` with the section 2 functions and golden tests from section 13 (proposed). B: inline code at each site (hundreds of copies) |
| D2 | `DomainActionException` and its 10 subclasses (status from `kind`, `catch (DirectoryActionException $e)` at 11 sites, `catch (DomainActionException $e)` at 3) | A: one struct `DomainActionException { class: &'static str, kind: &'static str, message: String, context: Map<String, Value>, status: u16 }`. Subclass files become modules with the constants, constructors and `http_status(kind)`. A subclass catch checks `class`. One `errors.render` registration. B: one struct per subclass and a `DomainAction` trait. Every catch of the base class and the renderer try 10 downcasts |
| D3 | `Str::slug` parity | A: `php::str_slug` ports voku/portable-ascii's tables for the scripts the app sees (Arabic, Latin accents). B: accept new slugs for new records and keep stored ones (`TransitAdminService.php:289`, `CivicEditor.php:42`, `ArabicPersonName.php:161`, `ExternalDataController.php:142`) |
| D4 | Lookaround and backreferences (4 patterns) | A: rewrite by hand (proposed, small). B: add `fancy-regex` |
| D5 | Data files for `resource_path` | A: symlink `rust/resources/data` to `../../resources/data`, the same as `rust/public`. B: read with `base_path` and `../resources` |
| D6 | `Carbon::parse` inputs | A: `php::parse_date` accepts RFC 3339, `Y-m-d`, `Y-m-d H:i:s` (UTC) and RFC 2822 (feeds), and fails on others. B: a parse per call site |
| D7 | Hijri dates (`IntlDateFormatter`, `RoznamaToday.php`, `PrayerController`) | No ICU in the framework. A: crate `icu_calendar`. B: compute Umm al-Qura from a table |
| D8 | PCRE `$` | A: `\n?\z` everywhere (faithful, used in the worked example). B: keep `$` where the input cannot hold `\n` |

## 16. Worked example: `app/Services/Places/PlaceUrls.php` to `rust/src/services/places/place_urls.rs`

The PHP class has only static methods, so it becomes a module. Rows used: sections 6 (`mb_*`, `trim`, `rawurlencode`, `rawurldecode`), 7 (`LazyLock<Regex>`, captures, `$`), 4 (`?? ''` on an optional group), 5 (`(int)`). Formatted with the PORTING.md `rustfmt` command.

```rust
//! The public address of a Mishwar place: /mishwar/{id}-{slug}.
//!
//! The id is what the page is looked up by, so a renamed place keeps working
//! and the old slug 301s to the new one. The slug is the place's Arabic name,
//! kept readable: tashkeel and tatweel are dropped, anything that is not a
//! letter or a digit becomes one hyphen.
//!
//! path() returns the percent-encoded form (what goes into hrefs, canonical
//! tags, sitemaps and IndexNow); browsers show it decoded.

use std::sync::LazyLock;

use laravel::str::Str;
use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, percent_decode_str, utf8_percent_encode};
use regex::Regex;

/// Longest slug kept, in characters; the id alone is enough to resolve.
const MAX_SLUG_CHARS: usize = 60;

/// The bytes `rawurlencode` leaves alone: RFC 3986 unreserved.
const RAWURLENCODE: &AsciiSet = &NON_ALPHANUMERIC.remove(b'-').remove(b'.').remove(b'_').remove(b'~');

// tashkeel (U+064B to U+065F, U+0670) and tatweel (U+0640)
static TASHKEEL: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[\x{064B}-\x{065F}\x{0670}\x{0640}]").expect("valid regex"));
static NOT_LETTER_OR_DIGIT: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[^\p{L}\p{N}]+").expect("valid regex"));
// PORT NOTE: PCRE `$` also matches before one final "\n", so `$` becomes `\n?\z`.
static SEGMENT: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^([1-9][0-9]{0,9})(?:-(.*))?\n?\z").expect("valid regex"));

pub fn slug(name: &str) -> String {
  // PORT NOTE: the PHP `?? $name` fallbacks cover invalid UTF-8, which a `&str` cannot hold.
  let slug = TASHKEEL.replace_all(name, "").into_owned();
  let slug = NOT_LETTER_OR_DIGIT.replace_all(&slug, "-").into_owned();
  let mut slug = slug.trim_matches('-').to_lowercase();

  if slug.chars().count() > MAX_SLUG_CHARS {
    slug = slug.take(MAX_SLUG_CHARS).trim_end_matches('-').to_string();
  }

  slug
}

/// Percent-encoded path, e.g. /mishwar/216-%D9%85%D8%AD%D8%B7%D8%A9-...
pub fn path(id: i64, name: &str) -> String {
  let slug = slug(name);

  format!(
    "/mishwar/{}{}",
    id,
    if slug.is_empty() {
      String::new()
    } else {
      format!("-{}", utf8_percent_encode(&slug, RAWURLENCODE))
    }
  )
}

/// The id and decoded slug of a /mishwar/{segment} segment, or None when
/// the segment does not start with a place id.
pub fn parse(segment: &str) -> Option<(i64, String)> {
  // PHP's preg_match with /u fails on invalid UTF-8, so a decode error is the same `null`.
  let Ok(segment) = percent_decode_str(segment).decode_utf8() else {
    return None;
  };
  let m = SEGMENT.captures(&segment)?;

  Some((m[1].parse::<i64>().unwrap_or(0), m.get(2).map_or("", |g| g.as_str()).to_string()))
}

// PORT STATUS
//   source:     app/Services/Places/PlaceUrls.php (58 lines)
//   confidence: high
//   todos:      0
//   notes:      needs `regex` and `percent-encoding` in Cargo.toml; a class with only static methods is a module
```

Behavior checks for the test unit: `path(216, "محطة")` is `/mishwar/216-%D9%85%D8%AD%D8%B7%D8%A9` (PHP probe of `rawurlencode`). `parse("216")` is `Some((216, ""))`. `parse("216-abc%0A")` is `Some((216, "abc"))` in both. `parse("%FF")` is `None` in both.
