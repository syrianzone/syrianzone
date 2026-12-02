# Appendix: PHP language and standard library idioms

Read `PORTING.md` and `DECISIONS.md` first. This appendix covers plain PHP and `Illuminate\Support` helpers, not framework features. Framework topics have their own appendix: errors, config and `abort` in `core.md`, logging and files on disks in `services.md`, model dates and casts in `models.md`.

Citations: `verified.md N` is a section of the cookbook (compiled and tested in CI). `docs/x.md#anchor` is the `laravel-rust` 0.1.3 docs folder. `core/src/...` is `laravel-rust-core-0.1.3/src`, `http/src/...` is `laravel-rust-http-0.1.3/src`. `serde_json/src/...` is `serde_json-1.0.154/src`, `jiff ...` is `jiff-1.0.3/src`, `regex/src/...` is `regex-1.13.2/src`, and any other crate name is its folder in the cargo registry, at the version of `Cargo.lock`. "PHP probe" means the behavior was measured with PHP 8.4.24 and the app's vendor tree (2026-12-01 and 2026-12-02). A Rust form without a `verified.md` citation was read in the source and was not compiled. When a row says UNVERIFIED, also write `TODO(port)` at the use site. In a table cell, `\|` stands for the character `|`.

## 1. What the app uses (grep over `app/`, 673 files)

| Idiom | Count | Idiom | Count | Idiom | Count |
|---|---|---|---|---|---|
| `??` / `??=` | 1928 / 26 | `===` / `!==` | 1122 / 1021 | `?->` | 471 |
| loose `==` / `!=` | 0 / 1 (`PromisePresenter.php:534`) | `?:` | 539 | `isset(` / `empty(` / `is_null(` | 219 / 165 / 0 |
| `(int)` / `(float)` / `(string)` / `(bool)` / `(array)` | 450 / 142 / 1059 / 164 / 19 | `is_array(` / `is_string(` / `is_int(` | 280 / 207 / 11 | `in_array(..., true)` / non-strict | 156 / 6 |
| `array_values` / `array_key_exists` / `array_map` / `array_filter` | 179 / 138 / 104 / 139 | `count(` / `array_unique` / `array_keys` / `array_merge` | 207 / 50 / 35 / 29 | `array_slice` / `array_column` / `array_diff*` and `array_intersect*` | 26 / 26 / 28 |
| `foreach` (with `=>`) | 547 (81) | array spread `[...$a]` / `[$a, $b] = ` | 94 / 37 | `collect(` | 52 |
| `trim` family | 477 | `mb_strlen` / `mb_substr` / `mb_strtolower` | 37 / 27 / 22 | `substr` / `strlen` / `strtolower` | 38 / 34 / 29 |
| `str_starts_with` / `str_contains` / `str_ends_with` | 84 / 68 / 15 | `sprintf` / `implode` / `explode` | 84 / 94 / 24 | `parse_url` / `rawurlencode` / `filter_var` / `ctype_digit` | 24 / 15 / 11 / 9 |
| `preg_match` / `preg_replace` / `preg_split` | 67 / 37 / 6 | `Str::uuid` / `Str::slug` / `Str::random` | 19 / 17 / 10 | `usort` / `->sort(` / `ksort` / `arsort` / `uksort` | 18 / 5 / 4 / 2 / 1 |
| `->format('Y-m-d')` | 109 | `now()` / `Carbon::` / `CarbonImmutable::` | 113 / 22 / 10 | `toIso8601String` / `toDateString` / `toJSON` | 61 / 23 / 7 |
| `json_encode` / `json_decode` | 33 / 31 | `match (` | 51 (12 are `match (true)`) | `try` / `catch (\Throwable` / `catch (\Exception` | 161 / 95 / 12 |
| `fn (` / `function (` | 545 / 297 | `const X =` / `self::X` | 560 / 856 | `static function` public / private / protected | 531 / 67 / 5 |
| `private static ?array $x = null` caches | 12 | `readonly` props / `readonly class` | 222 / 4 | exception classes / `throw X::named()` / `throw new` | 20 / 178 / 98 |
| `hash_hmac` / `sha1` / `md5` / `crc32` | 5 / 13 / 3 / 2 | `round(` / `number_format(` / `min(` and `max(` | 69 / 6 / 93 | `deg2rad` / `cos` / `sin` | 24 / 17 / 11 |

Not used, do not build support for: PHP `enum`, `yield`, `switch`, `do while`, `intval`, `is_null`, `pow`, `**`, `str_pad`, `ucfirst`, `preg_match_all`, `preg_replace_callback`, `Str::limit`, `diffForHumans`, `random_int`, `mt_rand`, `shuffle`, `uniqid`, `extract`. The code has `declare(strict_types=1)` in no file, but it has no loose `==` either. Production runs PHP-FPM (`Dockerfile:38`), so a PHP static lives for one request.

## 2. Shared helper module `rust/src/support/php.rs` (D1)

Many PHP functions have no exact Rust or framework twin. Rows below call `php::<fn>` after `use crate::support::php;`. The coordinator writes this one file first (DECISIONS "Shared files"), with golden tests built from section 13. This table is the list of names and signatures. If you need a helper it does not list, write `TODO(port): needs php::<name>`. When the file exists, its real signatures win (PORTING rule 1, source 2).

| Helper | Replaces, and the contract |
|---|---|
| `trim(s: &str) -> &str`, `rtrim`, `ltrim` | `trim($s)` with the default set `" \t\n\r\0\x0B"` and no other character |
| `truthy_str(s: &str) -> bool`, `truthy(v: &Value) -> bool` | PHP truthiness, `empty()`, `?:`. False for `""` and `"0"`. For a `Value` also `null`, `false`, `0`, `0.0`, an empty array and an empty object |
| `blank_str(s: &str) -> bool` | `blank()` / `filled()` on a string: `php::trim(s).is_empty()` |
| `to_int(s: &str) -> i64`, `to_float(s: &str) -> f64`, `is_numeric(s: &str) -> bool` | `(int) $string`, `(float) $string`, `is_numeric`. Leading whitespace, a sign, digits, a fraction and an exponent are read: `" 12"` is 12, `"1e3"` is 1000 |
| `round(value: f64, places: i32) -> f64` | `round()`: half away from zero on the shortest decimal text |
| `num(value: f64) -> serde_json::Value` | A float on its way to JSON. An integral value becomes an integer number (`36`), any other stays (`36.5`). DECISIONS names the helper, this file sets the signature |
| `number_format(value: f64, decimals: usize, point: &str, sep: &str) -> String` | `number_format()` |
| `substr(s: &str, start: i64, len: Option<i64>) -> &str` | byte `substr` with PHP's negative `start` and `len`. It clamps and never panics. A cut inside a character moves back to the start of that character |
| `mb_substr(s: &str, start: i64, len: Option<i64>) -> String` | `mb_substr` (characters) with PHP's negative `start` and `len` |
| `mb_strimwidth(s: &str, width: usize, marker: &str) -> String` | `mb_strimwidth($s, 0, $w, $marker)` |
| `json_encode(v: &Value, flags: JsonFlags) -> String` | `json_encode` where bytes matter (hash, ETag, size limit, MCP). `JsonFlags::NONE`, `UNESCAPED_UNICODE`, `UNESCAPED_SLASHES`, `PRETTY_PRINT`, `HEX_TAG`, `HEX_AMP`, joined with `\|`. Numbers print the PHP way (section 10) |
| `hash_equals(known: &str, user: &str) -> bool` | `hash_equals` (constant time, `subtle`) |
| `ascii(s: &str) -> String`, `str_slug(s: &str) -> String` | `Str::ascii`, `Str::slug` with PHP's transliteration (D3) |
| `parse_date(s: &str) -> laravel::Result<Timestamp>` | `Carbon::parse($s)` for RFC 3339, `Y-m-d`, `Y-m-d H:i:s` (both UTC) and RFC 2822. Other text is an error (D6) |
| `strip_tags(s: &str) -> String` | `strip_tags` |
| `sha1_hex(s)`, `sha256_hex(s)`, `md5_hex(s)` (`impl AsRef<[u8]>` in, lowercase hex out), `hmac_sha256_hex(key: &str, message: &str) -> String` (key first), `crc32(s: &str) -> u32`, `xml_escape(s: &str) -> String` | Named by `auth.md`, `crates.md` and `services.md`. Bodies: `crates.md` section 4. They are not in the DECISIONS list: section 11 gives the plain form, which always works |

## 3. Arrays: pick the Rust shape

| PHP | Rust | Source |
|---|---|---|
| Array literal with fixed keys that leaves the server (props, API body). `app/Support/RoznamaToday.php:43` | `#[derive(Serialize)] struct`, fields in the PHP key order. A key that is not snake_case gets `#[serde(rename = "serverYear")]`. Use `rename_all = "camelCase"` only when every key is camelCase | PORTING.md rule 4, verified.md 0 (trap 23) |
| One-off literal returned once | `serde_json::json!({ "a": x, "b": y })`. `preserve_order` keeps the order | verified.md 0 (trap 23) |
| `list<T>` (`[]`, `$a[] = $x`) | `Vec<T>`, `v.push(x)` | std |
| `array<string, T>` that is iterated or serialized | `serde_json::Map<String, Value>` or `indexmap::IndexMap<String, T>` (in `Cargo.toml`). Never `HashMap` (random order) or `BTreeMap` (sorted): JSON parity then fails only sometimes. A map used only for lookups may be a `HashMap` | serde_json/src/map.rs:3 |
| `array<int, T>` with gaps (ids as keys, `keyBy('id')`) | `IndexMap<i64, T>`. serde_json writes integer keys as strings, the same as PHP | |
| `array{0: int, 1: string}`, `[$a, $b] = f();` (37), `foreach ($x as [$a, $b])` (6) | A tuple `(i64, String)`, `let (a, b) = f();`, `for (a, b) in x`. A tuple serializes as a JSON array, the same as PHP | |
| Decoded JSON and other mixed data | `serde_json::Value`. `is_string($x)` is `x.as_str()`, `is_int` is `x.as_i64()`, `is_bool` is `x.as_bool()`, `is_float` is `x.is_f64()` | serde_json/src/value/mod.rs:492 |
| `is_array($x)` (280) on a `Value` | `x.is_array() \|\| x.is_object()`: PHP says true for a list and for a map. Narrow it to one only when the next lines read the value as one | PHP probe |
| `$x === []`, `array_is_list($x)` (12) on a `Value` | `json_decode('{}', true)` and `json_decode('[]', true)` are the same `[]` in PHP. Empty: `x.as_array().is_some_and(Vec::is_empty) \|\| x.as_object().is_some_and(Map::is_empty)`. A list: `x.is_array()`, or an empty object | PHP probe |
| `(array) $x` (19) | Nothing on a typed `Vec` or map. On a `Value`: `null` is empty, a scalar is a one-item list, an array or object stays | PHP probe |
| `$a['k'] = $v` on an existing key | `map.insert(k, v)`. The key keeps its position, the same as PHP | serde_json/src/map.rs:137 |
| `unset($a['k'])` (27) | `map.shift_remove("k")`. NEVER `map.remove("k")`: with `preserve_order` it moves the last key into the gap. On an `IndexMap`, `remove` is deprecated and fails the lint | serde_json/src/map.rs:166, 246, indexmap/src/map.rs:967 |
| `array_key_exists('k', $a)`, `isset($a['k'])` | `map.contains_key("k")` (true for a null value), `map.get("k").is_some_and(\|v\| !v.is_null())` | |
| `isset($a['k']['j'])`, `data_get($a, 'k.j')` (13) | `v.pointer("/k/j").filter(\|v\| !v.is_null())`. In a key write `~1` for `/` and `~0` for `~`. `data_get` with `*` has NO EQUIVALENT: write the loop | serde_json/src/value/mod.rs:779 |
| `data_get($a, 'k', $default)` | `v.pointer("/k").cloned().unwrap_or(json!(default))`. PHP returns the default for a missing key, not for a null value | PHP probe |
| `array_merge($a, $b)`, `[...$a, ...$b]` (94) on lists | `a.extend(b)`, or `[a.as_slice(), b.as_slice()].concat()` for a new `Vec` | |
| The same on string keys | `a.append(&mut b)` on a `Map`, `a.extend(b)` on an `IndexMap`: an existing key keeps its place and takes the new value, the same as PHP | serde_json/src/map.rs:274, PHP probe |
| `...($cond ? ['k' => $v] : [])` inside a literal (8) | Build the map or `Vec` in a `let mut`, then `if cond { map.insert("k".into(), v); }` at that position | |
| `$a + $b` | `for (k, v) in b { a.entry(k).or_insert(v); }` | serde_json/src/map.rs:284 |
| `compact('a', 'b')` (1, `TierlistLeaderboard.php:138`) | `json!({ "a": a, "b": b })` or a struct | |
| `const X = ['a', 'b']`, `const X = ['k' => 'v']` | `const X: &[&str] = &["a", "b"];`, `const X: &[(&str, &str)] = &[("k", "v")];` with the lookup `X.iter().find(\|(k, _)\| *k == key).map(\|(_, v)\| *v)` | |
| `JsonMap::of($map)`, `(object) $map` (5) | A `Map` or an `IndexMap` needs no call: an empty one prints `{}`. For another value call the ported `crate::support::json_map::of` (read its signature). A list passed in prints as an object keyed by position (`{"0":"a"}`) | `app/Support/JsonMap.php:28` |

An empty PHP array always prints `[]`, also when the code means a map. A Rust empty `Map` prints `{}`. When a PHP map can be empty and the code does not wrap it in `JsonMap::of` or `(object)`, keep the `[]`: `TODO(port): PHP sends [] when empty`. PHP prints a list only when the keys are exactly `0..n-1`. When PHP removes items from a list without `array_values` or `->values()` and the array reaches JSON, PHP sends an object with index keys (`{"1":2,"2":3}`, PHP probe). Flag it the same way.

## 4. Null handling and truthiness

| PHP | Rust |
|---|---|
| `$x ?? $d` on a nullable value | `x.unwrap_or(d)`, `x.as_deref().unwrap_or("")`, `x.unwrap_or_else(\|\| ...)` when `$d` has a cost or a side effect |
| `$a['k'] ?? $d` on a `Value` or a `Map` | `a.get("k").and_then(Value::as_str).unwrap_or("")`, `.and_then(Value::as_i64).unwrap_or(0)`, or `.filter(\|v\| !v.is_null()).cloned().unwrap_or(json!(d))`. `??` treats a null value as missing, `map.get("k")` gives `Some(Null)` |
| `$x ??= $v` | `x.get_or_insert_with(\|\| v);`, or `if x.is_none() { x = Some(v); }` |
| `$v ?? throw X::named()` | `v.ok_or_else(\|\| x::named())?`, where `x` is the module of the exception class (section 12, exceptions) |
| `$m?->field`, `$m?->method()` | `m.as_ref().map(\|m\| m.field.clone())`, `.and_then(...)` when the method returns an `Option` |
| `$a ?: $b` (539), `Str::slug($n) ?: 'org'` | NOT `??`: `""`, `"0"`, `0` and `[]` also take `$b`. A string: `if php::truthy_str(&a) { a } else { b }`. A nullable string: `a.filter(\|s\| php::truthy_str(s)).unwrap_or(b)`. An int: `if a != 0 { a } else { b }`. A list: `if a.is_empty() { b } else { a }` |
| `empty($s)` / `! empty($s)` | A string: `!php::truthy_str(&s)` / `php::truthy_str(&s)`. A `Value`: the same with `php::truthy(&v)`. A missing key and `None` are empty too. `is_empty()` alone is wrong: `"0"` is empty in PHP |
| `empty($list)`, `if ($list)`, `$list === []` (223) on a typed list or map | `list.is_empty()`, `!list.is_empty()` |
| `blank($s)` / `filled($s)` (6 / 71) | `php::blank_str(&s)` / `!php::blank_str(&s)`. An `Option<String>`: `s.as_deref().is_none_or(php::blank_str)`. `blank(0)` and `blank(false)` are false. `blank([])` is true |
| `array_filter($a)` without callback | `a.retain(\|v\| php::truthy_str(v))`. It drops `"0"` too. PHP keeps the old keys (end of section 3) |
| `$x === null` / `!== null`, `if ($obj)` on a nullable object | `x.is_none()` / `x.is_some()`, `if let Some(obj) = &obj` |

Falsy in PHP: `false`, `0`, `0.0`, `-0.0`, `""`, `"0"`, `[]`, `null`. Not falsy: `"0.0"`, `" "`, `"false"` (PHP probe: `(bool) "0.0"` is true).

## 5. Comparison and numbers

| PHP | Rust | Note |
|---|---|---|
| `===`, `!==` | `==`, `!=` on the same type | The app has no loose `==` |
| `in_array($x, $list, true)` | `list.contains(&x)`. On `&[&str]` with a `String`: `list.contains(&x.as_str())` | |
| `in_array($x, $list)` (6, loose) | Check both types. `"1" == 1` is true in PHP. When both are strings or both ints, `contains` | |
| `$a <=> $b` | Ints and strings: `a.cmp(&b)` (byte order, the same as `strcmp`). Floats: `a.total_cmp(&b)` (differs only for NaN and `-0.0`) | |
| `'10' <=> '9'`, `max('10', '9')` | PHP compares two numeric strings as numbers. Parse first: `php::to_int(a).cmp(&php::to_int(b))` | PHP probe |
| PHP `int` | `i64`. Use `usize` only for an index or a length, and convert with `as` or `try_from` | |
| `$a / $b` on ints | `a as f64 / b as f64`. PHP gives an int when the division is exact (`6/2` is `3`) and a float when not (`7/2` is `3.5`) | PHP probe |
| `(int) ($a / $b)`, `intdiv($a, $b)`, `$a % $b`, `fmod($a, $b)` | `a / b` and `a % b` on `i64`, `a % b` on `f64`. Both languages truncate toward zero, and the sign of `%` follows the dividend (`-7 % 3` is `-1`) | PHP probe |
| `floor`, `ceil`, `abs`, `sqrt`, `max($a, $b)`, `min($a, $b)` | `x.floor()`, `x.ceil()`, `x.abs()`, `x.sqrt()`, `a.max(b)`, `a.min(b)`. PHP `floor`, `ceil` and `round` return a float: `(int) ceil($x)` is `x.ceil() as i64`. A mix of int and float is `f64`. `max(1, min($n, self::MAX))` is `n.min(MAX).max(1)` | PHP probe |
| `max($array)`, `min($array)` | `v.iter().copied().max()` returns an `Option`. For `f64`: `v.iter().copied().max_by(f64::total_cmp)`. PHP throws `ValueError` on an empty array: `.expect("max of an empty array")` keeps the 500 | PHP probe |
| `deg2rad`, `sin`, `cos`, `asin`, `atan2($y, $x)` (60), `INF` (12) | `x.to_radians()`, `x.sin()`, `x.cos()`, `x.asin()`, `y.atan2(x)`, `f64::INFINITY`. The last digit can differ from PHP: keep the PHP `round` | std |
| A float that reaches JSON: `round($x, 1)`, `$a / $b`, `$x * 0.5`, `(float) $s` | `php::num(value)`. PHP prints `12` for `12.0`, serde_json prints `12.0`. In a struct the field type is `serde_json::Value`, an optional one is `x.map(php::num)` | DECISIONS (wire format), PHP probe |
| `round($x, $n)` (69), `(int) round($x)` | `php::round(x, n)`, `php::round(x, 0) as i64`. `(x * 100.0).round() / 100.0` is WRONG for `0.285` (PHP gives `0.29`) | PHP probe |
| `number_format($x, $d)` (6) | `php::number_format(x, d, ".", ",")`. `number_format($x, 1, '.', '')` is `php::number_format(x, 1, ".", "")` | |
| `sprintf('%s', $x)` (97), `"{$x}"`, `'a'.$x`, `(string) $bool` | `format!("{x}")`. A `null` or a `false` prints `""`, a `true` prints `"1"`. A float: the `(string) $float` row | PHP probe |
| `sprintf('%d', $x)` (52), `'%.1f'` (4), `'%-11s'` (2) | `format!("{x}")` for an int (PHP casts first: a float is `x as i64`, a string is `php::to_int`). `format!("{x:.1}")` with `x: f64`: neither rounds first, `0.25` gives `0.2` in both. `format!("{x:<11}")`: PHP pads by bytes, Rust by characters, equal for ASCII | PHP probe |
| `(int) $string` | `php::to_int(&s)`. `"12abc"` is `12`, `"abc"` is `0`, `"3.9"` is `3`. `s.parse::<i64>()` fails on all three. A validated integer field is already a typed `i64` (`validation.md`) | PHP probe |
| `(float) $string`, `(int) $float`, `(string) $int` | `php::to_float(&s)` (`"1e3"` is `1000`), `x as i64` (truncates), `n.to_string()` | |
| `(string) $float`, a float in `implode`, in `"{$f}"` or in `%s` | PHP prints 14 significant digits: `0.1 + 0.2` gives `0.3`, `1e14` gives `1.0E+14`, `0.00001` gives `1.0E-5`. `format!("{x}")` prints the shortest exact text (`0.30000000000000004`, `100000000000000`, `0.00001`). Both print `36` for `36.0`. Equal for a stored value such as a coordinate. For a computed float: `TODO(port): float to string, PHP precision 14` | PHP probe |
| `is_numeric($s)` (21), `ctype_digit($s)` (9) | `php::is_numeric(&s)`, `!s.is_empty() && s.bytes().all(\|b\| b.is_ascii_digit())` | PHP probe |
| `filter_var($v, FILTER_VALIDATE_BOOLEAN)` (4) | `matches!(php::trim(&v).to_ascii_lowercase().as_str(), "1" \| "true" \| "on" \| "yes")`. With `FILTER_NULL_ON_FAILURE`: `"0"`, `"false"`, `"off"`, `"no"` and `""` are `Some(false)`, other text is `None` | PHP probe |
| `filter_var($v, FILTER_VALIDATE_INT)` (1), `FILTER_VALIDATE_IP` (3), `FILTER_VALIDATE_URL` (3) | `php::trim(&v).parse::<i64>().ok()` (PHP also refuses a leading zero, `"012"`). `v.parse::<std::net::IpAddr>().is_ok()`. The URL check: `crates.md` (gotchas). UNVERIFIED on odd input | PHP probe |

## 6. Strings and Arabic text

All Rust lengths below are in chars (code points), the unit of `mb_*`. Arabic strings stay byte for byte as in the PHP source. The one exception is a long dash: U+2013 and U+2014 are in 63 code lines of `app/` (page titles, MCP tool descriptions), the wire needs them and PORTING rule 9 bans them in the file. Write `\u{2013}` and `\u{2014}` inside a normal string literal (not a raw string), and `\x{2013}`, `\x{2014}` in a regex.

| PHP | Rust | Source |
|---|---|---|
| `strlen($s)`, `mb_strlen($s)` | `s.len()` (bytes, the same as PHP), `s.chars().count()` | |
| `mb_substr($s, 0, $n)` | `s.take(n)` (a `&str`, `n: usize`) with `use laravel::prelude::*` or `use laravel::str::Str`. Any other start, or a negative `$n`: `php::mb_substr(&s, i, None)`, `php::mb_substr(&s, i, Some(n))` | docs/strings.md#substrings, core/src/str/mod.rs:154 |
| `substr($hash, 0, 8)`, other byte `substr` (38) | `php::substr(&s, 0, Some(8))`. `&s[0..8]` panics when the string is short or the cut is inside a character. After a `str_starts_with` or `str_ends_with` check: `s.strip_prefix("prefix").unwrap_or(&s)`, `s.strip_suffix("/x").unwrap_or(&s)` | |
| `strpos($s, $n)`, `stripos($s, $n)` (4), `mb_strrpos($s, ' ')` (3) | `s.find(n)` (byte index, `None` for `false`), `s.to_ascii_lowercase().find(&n.to_ascii_lowercase())`, `s.rfind(' ').map(\|b\| s[..b].chars().count())` (`rfind` gives a byte index) | |
| `mb_strtolower($s)`, `Str::lower($s)` / `strtolower($s)`, `strtoupper($s)`, `strcasecmp($a, $b) === 0` | `s.to_lowercase()` / `s.to_ascii_lowercase()`, `s.to_ascii_uppercase()`, `a.eq_ignore_ascii_case(b)`. PHP 8.2+ `strtolower` changes ASCII only (`'ÄB'` gives `'Äb'`) | PHP probe |
| `mb_strimwidth($s, 0, $w, '…')` | `php::mb_strimwidth(&s, w, "…")`. The marker counts toward the width | PHP probe |
| `str_contains`, `str_starts_with`, `Str::startsWith`, `str_ends_with` | `s.contains(x)`, `s.starts_with(x)`, `s.ends_with(x)`. An empty needle is `true` in both | PHP probe |
| `str_replace('a', 'b', $s)`, `str_replace([$a1, $a2], [$b1, $b2], $s)` | `s.replace("a", "b")`, `s.replace(a1, b1).replace(a2, b2)` in order. PHP runs each pair over the result of the one before. Do NOT use `swap`: it replaces all keys at once, like `strtr` | docs/strings.md#replacing, PHP probe |
| `trim($s)`, `rtrim($s)`, `ltrim($s)` | `php::trim(&s)`, `php::rtrim(&s)`, `php::ltrim(&s)`. Rust `str::trim` also strips U+00A0 and other Unicode spaces. PHP does not | PHP probe |
| `trim($s, '/')` (34), `rtrim($s, '-')`, `ltrim($s, '@')` | `s.trim_matches('/')`, `s.trim_end_matches('-')`, `s.trim_start_matches('@')` | |
| `trim($s, '[]')`, `ltrim($s, 'public/')` (`MigrateTierlistAssetsToR2.php:74`), `rtrim($s, '.، ')` (`GovAppPreview.php:182, 201`) | The second argument is a set of bytes, not a prefix: `s.trim_matches(['[', ']'])`, `s.trim_start_matches(['p', 'u', 'b', 'l', 'i', 'c', '/'])` with `PORT NOTE: source looks wrong`. With an Arabic character in the set PHP can cut a character in half, which a `&str` cannot hold: `s.trim_end_matches(['.', '،', ' '])` with `PORT NOTE: PHP rtrim works on bytes`. A closure needs the type: `\|c: char\| ..` | PHP probe |
| `implode(',', $strings)`, `implode(',', $ints)`, `explode(',', $s)`, `explode(',', $s, $n)` with `$n > 0` | `v.join(",")`, `v.iter().map(\|n\| n.to_string()).collect::<Vec<_>>().join(",")`, `s.split(',').collect::<Vec<_>>()`, `s.splitn(n, ',')`. `explode(',', '')` gives `[""]` in both | PHP probe |
| `"x{$a}y"`, `'x'.$a.'y'`, `str_repeat($s, $n)` | `format!("x{a}y")` (section 5 for a float), `s.repeat(n)` | |
| `rawurlencode($s)` (15), `rawurldecode($s)` (6) | `utf8_percent_encode(&s, RAWURLENCODE).to_string()` with `const RAWURLENCODE: &AsciiSet = &NON_ALPHANUMERIC.remove(b'-').remove(b'.').remove(b'_').remove(b'~');`. `percent_decode_str(&s).decode_utf8()` returns `Err` on invalid UTF-8, where PHP returns the raw bytes: handle `Err` as the next PHP step would | http/src/storage/laravel_cloud.rs:22, http/src/routing/assets.rs:14, PHP probe |
| `urlencode($s)` (2), `http_build_query($pairs)` (1) | UNVERIFIED: `serde_urlencoded::to_string([("q", name)])?` gives `q=..` with `+` for a space, as PHP. It leaves `*` raw, PHP writes `%2A` | serde_urlencoded/src/ser/mod.rs:30, PHP probe |
| `parse_url($u, PHP_URL_HOST)` (24) | UNVERIFIED: `url::Url::parse(&u).ok().and_then(\|u\| u.host_str().map(str::to_owned))`, also `.scheme()`, `.path()`, `.port()`. `url` 2.5.9 is in `Cargo.lock` and not in `Cargo.toml`: report the dependency. It lowercases the host and fails on a relative URL (`//x.y/p`, `/p`), where PHP answers. More in `crates.md` (gotchas) | url/src/lib.rs:340, 1161 |
| `Str::slug($s)` (17) | `php::str_slug(&s)`. NOT `s.slug()`: see the next table | |
| `str($s)->beforeLast($x)->toString()`, `Str::of(class_basename($m))->snake(' ')` (1) | `s.before_last(x).to_string()` (the whole string when `$x` is missing, in both), `name.snake().replace('_', " ")` | docs/strings.md#substrings, core/src/str/mod.rs:37 |
| `Str::random($n)`, `(string) Str::uuid()`, `Str::ulid()` | `laravel::str::random(n)` (letters and digits, the same alphabet), `laravel::str::uuid().to_string()` (v4, lowercase), `laravel::str::ulid().to_string()` | verified.md 12.4, core/src/str/random.rs:99, 142 |
| `strip_tags($s)` (1), `htmlspecialchars($s, ENT_XML1 \| ENT_QUOTES)` (2), `html_entity_decode` (1) | `php::strip_tags(&s)`. The escape: `s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&apos;")`, `&` first. A view escapes by itself (verified.md 5). `html_entity_decode`: `crates.md` (feeds) | PHP probe |
| Heredoc and nowdoc (3) | Raw string `r#"..."#`. PHP 7.3+ removes the closing marker's indent from every line. Remove it by hand, and keep the PHP trailing newline rule: no newline before the closing marker | |

`Str::slug` differs in two ways (PHP probe, core/src/str/case.rs:43):

| Input | PHP `Str::slug` | Rust `"..".slug()` |
|---|---|---|
| `مرحبا بالعالم` | `mrhba-balaaalm` | `مرحبا-بالعالم` |
| `دمشق` | `dmshk` | `دمشق` |
| `Café_x@y` | `cafe-x-at-y` | `café-x-at-y` |

PHP transliterates to ASCII first (voku/portable-ascii). Rust keeps letters. `"..".ascii().slug()` uses `deunicode`, whose Arabic table is not voku's, so it is not a fix. Slugs are stored and appear in URLs, so the port uses `php::str_slug` (D3). Also do not swap the app's hand-written truncation (`TierlistPostText.php:119`, `Preview/Arabic.php:47`) for `limit()`: Rust `limit` counts chars, trims the end, and adds `...` (core/src/str/text.rs:3).

## 7. Regular expressions (`regex`, in `Cargo.toml`)

| PHP | Rust |
|---|---|
| A pattern literal | `static RE: LazyLock<Regex> = LazyLock::new(\|\| Regex::new(r"...").expect("valid regex"));` at module level, with `use std::sync::LazyLock; use regex::Regex;`. Never compile in a loop. A pattern with `"` needs `r#"..."#` |
| A pattern built at run time, `preg_quote($s, '/')` (1, `GovernorateDataService.php:1232`) | `Regex::new(&format!(r"..{}..", regex::escape(&s)))?` inside the function. Never paste a PHP-quoted string: `\<` is a word boundary in Rust |
| Delimiters `/.../`, `#...#`, `~...~` | Drop them. `\/` stays legal: the crate accepts an escape of any ASCII punctuation except `<` and `>` (regex-syntax/src/lib.rs:305) |
| PHP string escapes | Write the regex as PCRE receives it. The PHP single-quoted `'[^\\\\]'` reaches PCRE as `[^\\]`, so Rust gets `r"[^\\]"` |
| A literal `[` inside a class, `&&`, `--`, `~~` inside a class | Escape them (`\[`, `\&\&`). Rust reads a nested class and set operators there (regex/src/lib.rs:697) |
| Flag `u` | Nothing. Rust classes are Unicode by default, as PHP's `u` makes `\d`, `\s`, `\w` |
| No `u` flag | PCRE `\d`, `\s`, `\w`, `\b` are ASCII. Rust `\d` matches `٣`. Write `(?-u:\d)`, `(?-u:\s)`, `(?-u:\w)`, `(?-u:\b)` (D8). `(?-u:\D)`, `(?-u:\S)`, `(?-u:\W)` do not compile on a `&str` regex (regex/src/lib.rs:646): write `[^0-9]`, `[^ \t\n\r\x0B\x0C]`, `[^0-9A-Za-z_]` |
| No `u` flag, `.` or a negated class with a counted repeat (`.{1,10}`) | PCRE counts bytes, Rust counts characters. `TODO(port)` when the input can hold Arabic |
| Flags `i`, `s`, `m`, `x` | `(?i)`, `(?s)`, `(?m)`, `(?x)` at the start |
| `$` with no `m` and no `D` flag | `\n?\z` (D8). PCRE `$` also matches before one final `\n` (PHP probe: `/^a$/` matches `"a\n"`). With `m`, keep `$` |
| `\z`, `\A` / `\<`, `\>` | The same / PCRE: a literal `<` or `>`. Rust: a word boundary. Write `<` and `>` |
| `preg_match($p, $s)`, `preg_match($p, $s, $m)` then `$m[1]` | `RE.is_match(s)`. `let Some(m) = RE.captures(s) else { ... };`, or `RE.captures(s)?` in a fn that returns an `Option`. A group that a match can skip: `m.get(1).map_or("", \|g\| g.as_str())`. `&m[1]` panics when the group did not match, so use it only for a group that every match has. PHP gives `""` or no entry there |
| `preg_replace($p, $r, $s)`, `(string) preg_replace(...)`, `preg_replace(...) ?? $s` | `RE.replace_all(s, r).into_owned()`. Write `$1` and `\1` in `$r` as `${1}`: Rust reads `$1a` as a group named `1a`. PHP returns `null` only on invalid UTF-8, which a `&str` cannot hold |
| `preg_split($p, $s)`, with `PREG_SPLIT_NO_EMPTY`, inside `array_filter(..)` | `RE.split(s).collect::<Vec<_>>()` (both keep empty pieces), `.filter(\|p\| !p.is_empty())`, `.filter(\|p\| php::truthy_str(p))` (it also drops `"0"`) |
| Lookahead, lookbehind, backreference | NO EQUIVALENT in `regex`. Rewrite by hand with a `PORT NOTE` (D4). Sites: `ArabicPersonName.php:42` (`(?=\s\|$)` becomes `(?:\s\|\z)` when only the groups are read), `UploadStaticMedia.php:56`, `CompassEditor.php:25` and `GuessWhoEditor.php:26` (`(?!.*\.\.)` is `!s.contains("..")` before the match), `PollRules.php:91`, `SiteSettingsRules.php:19, 25` (rule strings, `validation.md`), two in `Support/ApiDocs` |

## 8. Collections, array functions, sorting

There is no collection type in Laravel Rust. A query returns a `Vec<Model>` (verified.md 11.5), and `pluck`, `count`, `first` on a query are builder methods (`queries.md`). For data in memory use std iterators. When the body of `map`, `filter` or `each` calls `.await`, write a `for` loop: an iterator closure cannot await.

| PHP | Rust |
|---|---|
| `collect($a)->map(fn)->values()->all()`, `array_map(fn, $list)` (104) | `a.iter().map(f).collect::<Vec<_>>()` |
| `array_map` or `->map` on a keyed array | Keys stay: `map.iter().map(\|(k, v)\| (k.clone(), f(v))).collect::<IndexMap<_, _>>()` |
| `->filter(fn)->values()`, `array_values(array_filter($a, fn))` | `a.into_iter().filter(f).collect::<Vec<_>>()` |
| `->filter`, `->reject`, `array_filter`, `array_unique`, `array_diff`, `array_intersect`, `->sortBy`, `->unique` without `values()`, result reaches JSON | PHP keeps the old keys, so the JSON is an object, not a list. See the end of section 3 |
| `->pluck('k')`, `array_column($a, 'k')` (26) | `a.iter().map(\|x\| x.k.clone()).collect::<Vec<_>>()` |
| `->pluck('v', 'k')`, `array_column($a, 'v', 'k')`, `->keyBy('id')` (11), `->mapWithKeys(fn)`, `array_combine`, `array_flip`, `array_fill_keys` | `.map(\|x\| (x.k.clone(), x.v.clone())).collect::<IndexMap<_, _>>()`. A later duplicate key replaces the value and keeps the first position, the same as PHP |
| `->groupBy('k')` (14) | `let mut g: IndexMap<String, Vec<T>> = IndexMap::new(); for x in a { g.entry(x.k.clone()).or_default().push(x); }` Groups keep first-seen order. Not `chunk_by` (adjacent runs only) |
| `->unique()`, `array_unique` (50) | `let mut seen = HashSet::new(); v.retain(\|x\| seen.insert(x.clone()));` keeps the first, the same as PHP. PHP compares loosely (`1` and `'1'` are one value) |
| `array_diff($a, $b)` (12), `array_intersect($a, $b)` (8) | `a.retain(\|x\| !b.contains(x))`, `a.retain(\|x\| b.contains(x))`. PHP compares as strings. The `_key` forms (8): `map.retain(\|k, _\| !other.contains_key(k))`, and the same without `!` |
| `->sum('k')`, `array_sum` (11) | `.map(\|x\| x.k).sum::<i64>()`, or `f64` when any value is a float |
| `->count()`, `count($a)` (207), `->isEmpty()`, `->isNotEmpty()` | `v.len()`, `v.is_empty()`, `!v.is_empty()` |
| `->first()`, `->first(fn)`, `->firstWhere('k', $v)`, `->last()`, `reset($a)`, `array_key_first($a)` | `.first()`, `.iter().find(f)`, `.iter().find(\|x\| x.k == v)`, `.last()`, `.first()`, `map.keys().next()`. All return an `Option` where PHP returns `null` or `false` |
| `->contains($v)`, `->contains(fn)`, `->every(fn)`, `array_search($v, $a, true)` | `.contains(&v)`, `.iter().any(f)`, `.iter().all(f)`, `.iter().position(\|x\| *x == v)` |
| `->take($n)`, `->flatMap(fn)`, `->reduce(fn, $init)`, `->concat($b)` | `.take(n)`, `.flat_map(f)`, `.fold(init, f)`, `.chain(b)` |
| `->flatten()` (7) | PHP flattens every level. `.flatten()` on an iterator removes one level: enough for a list of lists of scalars |
| `->each(fn)`, `->when($c, fn)` on a collection, `array_chunk($a, $n)` | `for x in &a { ... }` (`return false` in PHP is `break`), `if c { ... }`, `a.chunks(n)` |
| `->except([...])`, `Arr::except`, `->only([...])`, `Arr::only` | `map.retain(\|k, _\| !KEYS.contains(&k.as_str()))`, and the same without `!`. `only` keeps the order of the map, not of the list |
| `array_keys` (35), `array_slice($a, $o, $n)` (26), `array_slice($a, 0, -1)`, `array_slice($a, -2)` | `map.keys()`, `a.iter().skip(o).take(n)`, `&a[..a.len().saturating_sub(1)]`, `&a[a.len().saturating_sub(2)..]` |
| `array_push($a, $x)`, `array_unshift($a, $x)`, `array_pop($a)`, `array_reverse($a)` | `a.push(x)`, `a.insert(0, x)`, `a.pop()`, `a.reverse()` |
| `usort($a, fn ($x, $y) => $x['n'] <=> $y['n'])`, `->sort(fn)` | `a.sort_by(\|x, y\| x.n.cmp(&y.n))`. Both sorts are stable (PHP 8+). Never `sort_unstable_by`. A float key: `x.n.total_cmp(&y.n)` |
| `usort` with `strcmp($a['name_ar'], $b['name_ar'])`, or with a callback that returns any int | `.sort_by(\|a, b\| a.name_ar.cmp(&b.name_ar))` (byte order in both), `.sort_by(\|x, y\| cb(x, y).cmp(&0))` |
| `->sortBy('k')` (7), `->sortByDesc('k')`, `->sort()` | `.sort_by(\|a, b\| a.k.cmp(&b.k))`, `.sort_by(\|a, b\| b.k.cmp(&a.k))`, `.sort()`. Ties keep their order in both. PHP keeps the old keys until `->values()` |
| `ksort($map)` | Non-numeric string keys: `map.sort_keys()` (`Map` or `IndexMap`). Numeric keys: keys as `i64`, then `sort_keys()`. PHP turns a key such as `"10"` into an int and sorts `9` before `10`. On strings, `sort_keys` gives `"10" < "9"` |
| `arsort($counts)` | `counts.sort_by(\|_, a, _, b\| b.cmp(a))` on an `IndexMap` (stable, as PHP) |

## 9. Dates and time

`laravel::now()` returns a `ZonedDateTime` in UTC and follows the test clock (verified.md 15.4). Never call `ZonedDateTime::now()` or `SystemTime::now()` (docs/time.md#the-current-time, core/src/clock.rs:35). The app timezone is UTC (`config/app.php:14`), so `now()` maps one to one. There are three types: `ZonedDateTime` (an instant in a zone), `Timestamp` (an instant, a model column) and `civil::Date` (a `date` column). `Dates` (`plus`, `minus`, `format`, `is_past`, `diff_in_days`) works on all three, and both sides of a call have the same type (core/src/time/dates.rs:37). The calendar methods of jiff are on `ZonedDateTime` (`year()`, `month()`, `day()`, `start_of_day()`) and on `civil::Date` (the first three), not on `Timestamp`: turn a `Timestamp` into a `ZonedDateTime` with `t.in_tz("UTC")?` or `t.in_tz(&tz)?` (jiff timestamp.rs:1264). `Dates` and `ToSpan` come with the prelude.

| PHP | Rust | Source |
|---|---|---|
| `now()`, `Carbon::now()`, `CarbonImmutable::now('UTC')`, `Date::now()` | `laravel::now()` | verified.md 15.4 |
| `Carbon::now($tz)`, `->timezone($tz)` (8) | `laravel::now().in_tz(&tz)?`, `x.in_tz(&tz)?` | docs/time.md#timezones, jiff zoned.rs:677 |
| `->startOfDay()` (15), `->endOfDay()` (5), `->endOfMonth()` (1) | `.start_of_day()?`, `.end_of_day()?`, `.last_of_month()?.end_of_day()?`. `ZonedDateTime` only, and each returns a `Result` | docs/time.md#date-arithmetic, jiff zoned.rs:1192, 1259, 1345 |
| `today()` (4), `new \DateTimeImmutable('tomorrow')` | `laravel::time::today()` (a `civil::Date`, UTC), `laravel::time::today().tomorrow()?` | verified.md 15.4, jiff civil/date.rs:725 |
| `->addDays($n)`, `->subDays($n)`, `->addMinutes($n)`, `->subHours($n)`, `->addDay()`, `->subYears(1)` | `.plus(n.days())`, `.minus(n.days())`, `.plus(n.minutes())`, `.minus(n.hours())`, `.plus(1.day())`, `.minus(1.year())`. `n` is an `i64` or an `i32`: `ToSpan` has no unsigned type. From Feb 29, PHP `subYears(1)` gives Mar 1 and jiff gives Feb 28 | verified.md 15.4, jiff span.rs:3857, PHP probe |
| `->copy()` (8), `clone $date`, mutable `Carbon`: `$b = $a->addDay();` | A jiff value never changes: drop `copy()`. In PHP `$a` changed too (PHP probe): `let b = a.plus(1.day()); let a = b.clone();` when PHP reads `$a` after | |
| `->isPast()` (3), `->gt($b)`, `->lte($b)`, `->greaterThan($b)` | `.is_past()`, `a > b`, `a <= b` on two values of one type | docs/time.md#comparing-dates |
| `(int) $a->diffInDays($b, false)` (6), `->diffInSeconds($b)` (2) | `a.diff_in_days(&b)`, `a.diff_in_seconds(&b)`: `b - a`, whole units, signed, an `i64`. Carbon 3 returns a signed float (`2.5`) and `(int)` cuts it the same way. Without the `(int)` PHP keeps the fraction: `TODO(port)` | core/src/time/dates.rs:102, 215, PHP probe |
| `->day`, `->month`, `->year` (8), `->dayOfWeek` (3) | `.day()`, `.month()`, `.year()` (`i8`, `i8`, `i16`: widen with `i64::from(..)`), `.weekday().to_sunday_zero_offset()` (0 is Sunday in both). Index with `(d.month() - 1) as usize` | jiff zoned.rs:727 to 810, civil/weekday.rs:274 |
| `->timestamp` (8), `->getTimestamp()` (7), `time()` | `z.timestamp().as_second()` on a `ZonedDateTime`, `t.as_second()` on a `Timestamp`, `laravel::now().timestamp().as_second()` | jiff timestamp.rs:932 |
| `->format('Y-m-d')` (109), `->toDateString()` (23) | `.format("%Y-%m-%d")`. On a `civil::Date` also `d.to_string()` | core/src/time/dates.rs:140, verified.md 15.4 |
| `->format('Y')`, `'n'`, `'j'`, `'d-m-Y'`, `'Ymd'`, `'YmdHi'`, `'Y-m'`, `date('Y')` (3) | `"%Y"`, `"%-m"`, `"%-d"`, `"%d-%m-%Y"`, `"%Y%m%d"`, `"%Y%m%d%H%M"`, `"%Y-%m"`, `laravel::now().format("%Y")`. `(int) $d->format('Y')` is `i64::from(d.year())` | jiff fmt/strtime/mod.rs:159 |
| `->toIso8601String()` (61), `->toAtomString()` (1), `->toDateTimeString()` (3) | `.format("%Y-%m-%dT%H:%M:%S%:z")` gives `2026-01-01T00:00:00+00:00`, the same as Carbon. `.format("%Y-%m-%d %H:%M:%S")` | PHP probe |
| `$m->created_at?->toIso8601String()` | `m.created_at.map(\|t\| t.format("%Y-%m-%dT%H:%M:%S%:z"))`. A `Timestamp` formats in UTC | docs/time.md#formatting-dates |
| `->toJSON()` (7) | `t.format("%Y-%m-%dT%H:%M:%S.%6fZ")` on a `Timestamp` (first `z.timestamp()` on a `ZonedDateTime`): `2026-01-01T00:00:00.000000Z`, always UTC. UNVERIFIED: `%6f` was not run | PHP probe, jiff fmt/strtime/mod.rs:235 |
| `CarbonImmutable::createFromFormat('Y-m-d', $s, $tz)->startOfDay()`, `Carbon::createFromFormat('d-m-Y', $s)` (2) | `civil::Date::strptime("%Y-%m-%d", &s)?.in_tz(&tz)?` (midnight in `$tz`) with `use laravel::time::civil;`. `civil::Date::strptime("%d-%m-%Y", &s)?`: PHP keeps the current time of day there (PHP probe), so check what the caller reads | docs/time.md#parsing-dates, jiff civil/date.rs:1121, 1927 |
| `CarbonImmutable::parse($d->format('Y-m-d'), $tz)->startOfDay()` (`Promise.php`, 4) | `d.in_tz(&tz)?` when `d` is a `civil::Date` | jiff civil/date.rs:1121 |
| `Carbon::parse($s)` (14 more) | `php::parse_date(&s)?`, a `Timestamp` (D6). Jiff parsing is strict: a `Timestamp` needs an offset. `FeedService.php:213` prints the result in UTC with a `PORT NOTE` (DECISIONS). PHP kept the offset of the feed | verified.md 10.1, PHP probe |
| `in_array($tz, timezone_identifiers_list(), true)` (`Poll.php:49`, `PrayerTimesService.php:105`) | `laravel::time::tz::db().get(&tz).is_ok()` with a `PORT NOTE`: jiff ignores case and can know alias names. PHP's list is exact and has no alias (`US/Eastern`, `GMT`, `asia/damascus` are not in it) | jiff tz/db/mod.rs:34, 506, 511, PHP probe |
| `hrtime(true)`, `microtime(true)` to measure a duration, `usleep(500000)` (3) | `std::time::Instant::now()` and `.elapsed()`, `laravel::task::sleep(500.milliseconds()).await` | core/src/task.rs:153 |
| `IntlDateFormatter` Hijri (`RoznamaToday.php:61`) | `icu_calendar` and a hand-written table of month names (D7). Shape: `crates.md` 3.5. UNVERIFIED: the crate is not in `Cargo.toml` yet | |

A model date in JSON: Eloquent writes `2026-01-01T00:00:00.000000Z`, a `Timestamp` writes `2026-01-01T00:00:00Z` (verified.md 17). A model field carries `eloquent::timestamp` (DECISIONS, `models.md`). A hand-built payload uses the format of its PHP call, from the rows above.

## 10. JSON

| PHP | Rust | Source |
|---|---|---|
| `response()->json($x)`, Inertia props | `core.md`, `inertia.md`. The body must be equal after parsing, not byte for byte: `/` and Arabic letters are not escaped (DECISIONS, verified.md 17). A float goes through `php::num` (section 5) | |
| `json_encode($x)` hashed, used as an ETag, stored, or measured with `strlen` | `php::json_encode(&value, flags)` with the PHP flags. A struct: `serde_json::to_value(&x)?` first. Sites: `CompassRuns.php:77` (share id stored in the database, after a `ksort`), `TierlistLeaderboard.php:165`, `PromisesPublicApiController.php:92`, `BootstrapController.php:18`, `RecordCard.php:31`, size limits in `AccountRules.php:219, 244`, `TransitRules.php:430, 446`, `AuditAdminWrites.php:101`, `BoardController.php:44`, `GuessWhoController.php:163` | |
| `json_encode($x, JSON_UNESCAPED_UNICODE \| JSON_UNESCAPED_SLASHES)` for a file, a log line or a geometry in SQL | `serde_json::to_string(&x)?` when the value has no float. Otherwise `php::json_encode`. PHP still escapes U+2028 and U+2029, serde_json does not | PHP probe |
| `JSON_PRETTY_PRINT` (6) | `php::json_encode(&v, JsonFlags::PRETTY_PRINT \| ..)`. PHP indents with 4 spaces, `to_string_pretty` with 2 | serde_json/src/ser.rs:1958 |
| `JSON_HEX_TAG \| JSON_HEX_AMP` (`SeoMeta.php:376`) | The same flags of `php::json_encode`: `<`, `>`, `&` become `\u003C`, `\u003E`, `\u0026` | PHP probe |
| `json_decode($s, true)`, with `JSON_THROW_ON_ERROR` | `serde_json::from_str::<Value>(&s).unwrap_or(Value::Null)` (PHP gives `null` on invalid JSON and on `""`), `serde_json::from_str::<Value>(&s)?` | PHP probe |
| `json_decode` into a known shape | `serde_json::from_str::<MyStruct>(&s)`. A missing or mistyped field fails the whole parse, where PHP reads `null`. Keep `Value` when PHP checks types by hand. See gotcha 8 for `flatten` | |

Byte differences between PHP `json_encode` and `serde_json` (PHP probe): PHP without flags writes `\/` and `\u062f`. PHP writes every integral float as an integer (`1.0`, `round(2.5)`, `6/2`, `floor(3.7)` print `1`, `3`, `3`, `3`), serde_json writes `1.0`. PHP writes `1e25` as `1.0e+25` and `0.00001` as `1.0e-5`. Shortest digits are the same (`0.1 + 0.2` is `0.30000000000000004` in both). A number that PHP decoded prints in PHP's form (`1.50` becomes `1.5`), a number in a Rust `Value` keeps its text (gotcha 8). A test that compares `json!({"lat": 36})` with a Rust `36.0` fails (`testing.md`).

## 11. Hashing, encoding, random

All these crates are in `Cargo.toml`. The `php::` name is the helper of section 2, the second form is the plain one.

| PHP | Rust | Source |
|---|---|---|
| `hash('sha256', $s)` (5), `sha1($s)` (13), `md5($s)` (3) | `php::sha256_hex(&s)`, `php::sha1_hex(&s)`, `php::md5_hex(&s)`. Plain: `hex::encode(Sha256::digest(s.as_bytes()))` with `use sha2::{Digest, Sha256};`, the same with `use sha1::{Digest, Sha1};` and `use md5::{Digest, Md5};` (package `md-5`, library `md5`) | verified.md 12.4, sha1/src/lib.rs:10, md-5/Cargo.toml:52 |
| `hash_hmac('sha256', $msg, $key)` (5) | `php::hmac_sha256_hex(&key, &msg)` (key first), or `let mut mac = Hmac::<Sha256>::new_from_slice(key.as_bytes()).expect("HMAC accepts keys of any length"); mac.update(msg.as_bytes()); hex::encode(mac.finalize().into_bytes())` with `use hmac::{Hmac, KeyInit, Mac};` | core/src/crypt/hmac.rs:3 to 17 |
| `(string) config('app.key')` as an HMAC key | `laravel::config().app.key.clone().unwrap_or_default()`. It is the raw `base64:...` text, the same bytes PHP uses. Do not decode it. Hashes that are stored or handed out depend on it (`PromiseVoteService.php:115`, `PollController.php:285`, `CompassStatsController.php:49, 61`) | core/src/config/app.rs:34, DECISIONS |
| `hash_equals($a, $b)` (4) | `php::hash_equals(&a, &b)` | |
| `crc32($s)` (2, `RecipeOfTheDay.php:68, 86`) | `php::crc32(&s)`, or `crc::Crc::<u32>::new(&crc::CRC_32_ISO_HDLC).checksum(s.as_bytes())`, a `u32`. Do the `%` in `i64`: `i64::from(c) % last_page` | crc/src/crc32.rs:10, 17 |
| `hash('xxh128', $s)` (1, `HandleInertiaRequests.php:87`) | A truncated SHA-256 (DECISIONS). The key only has to be stable inside one app: `inertia.md` | |
| `base64_encode($b)` (3), `bin2hex($b)` (1) | `STANDARD.encode(b)` with `use base64::Engine; use base64::engine::general_purpose::STANDARD;`, `hex::encode(b)` | core/src/crypt/mod.rs:13 |
| `random_bytes($n)` (3) | `let mut b = [0u8; N]; getrandom::fill(&mut b)?;` | getrandom/src/lib.rs:87 |
| `Hash::make` | `auth.md` (hashing) | |

## 12. Language constructs

| PHP | Rust | Source |
|---|---|---|
| A class without state: no constructor parameter and no non-static property, its methods static or not | A module `x` with free `pub fn` and `pub const C: &str = "a";`. `X::foo()` and `$this->foo()` become `x::foo()` and `foo()`, `self::C` becomes `C` | DECISIONS "Structure", verified.md 12.4 |
| A service class: the container builds it, and its constructor takes other services or config. Also the 7 classes that tests swap | A `#[singleton]` struct (DECISIONS "Structure"). `$this->x` is `self.x`. Its constants stay at module level. Shape: verified.md 14.1, rules: `core.md` | verified.md 14.1 |
| A value class: the code builds it with `new X(..)` from data (`final readonly class Preview` with promoted properties) | A plain struct, not a `#[singleton]`: `#[derive(Debug, Clone)] pub struct Preview { pub title: String, ... }`, plus `Serialize` when it reaches JSON | |
| Class constants used as an enum (`PollActionException::VOTING_CLOSED`) | Keep the `&str` constants. Do not add a Rust `enum`: the values reach JSON and the database | PORTING.md rule 3 |
| Named arguments and defaults, `new Preview(title: $t, image: $i)` | A struct literal that names every field. Write the PHP default value for each field the call leaves out. Do not add `Default` | |
| `private static ?array $cache = null;` (12) filled from a file or a constant | `static CACHE: LazyLock<T> = LazyLock::new(\|\| ...);` with a `PORT NOTE`: PHP rebuilt it each request, Rust keeps it for the process and for every test of a binary. Only for data that does not change. The first use must be inside the application when the closure calls `laravel::config()` | std |
| A value computed once per request (a query, a remote call) | `#[laravel::once] pub async fn name(id: i64) -> laravel::Result<T>`: owned `Hash` arguments, a `Clone` result, no `self`, no generics. An error is remembered too. UNVERIFIED | docs/context.md#memoizing-with-once, laravel-rust/src/lib.rs:366 to 407 |
| `fn ($x) => $x * $k`, `static fn` (25), `function ($x) use (&$total) { $total += $x; }` (7) | `\|x\| x * k` (it borrows `k`; add `move` when the closure outlives the scope), `\|x\| total += x` (an `FnMut`) or a `for` loop. A closure that calls itself (`use (&$walk)`, 2) is a named `fn` | |
| A `callable` / `Closure` parameter, a first-class callable `self::present(...)`, `strval(...)` (10) | `impl Fn(&T) -> U`, or `&dyn Fn(&T) -> U` when it is stored. Pass the function path (`present`, `ToString::to_string`) or a closure | |
| `foreach ($list as $i => $v)`, `foreach ($map as $k => $v)` (547) | `for (i, v) in list.iter().enumerate()`, `for (k, v) in &map` (insertion order). By reference (`as &$v`, 3): `for v in list.iter_mut()`. An `.await` in the body is fine | |
| `continue 2;`, `break 2;` (3) | A label: `'outer: for .. { for .. { continue 'outer; } }` | |
| `match ($k) { 'a', 'b' => 1, default => 2 }`, `match` without `default` | `match k { "a" \| "b" => 1, _ => 2 }` (`k.as_str()` for a `String`). Without `default`: `_ => panic!("unhandled match value {k:?}")`. PHP throws `UnhandledMatchError`, a 500, and a panic in a handler is a 500 too | verified.md 6.1, PHP probe |
| `match (true) { $a => x, $b => y, default => z }` (12) | `if a { x } else if b { y } else { z }` | |
| `...$args` spread into a call (3), a variadic parameter (5) | Pass a slice or a `Vec` | |
| `interface X` (3), `abstract class` (17) | `CardSource` and `PreviewResolver` are a `trait`. `CardRenderer` is a `#[singleton]` struct (DECISIONS). `Controller` is empty: no target. `DomainActionException`: the next table. The 15 MCP tool bases: `mcp.md` | |
| `trait X` used by controllers or tools (`ChecksTransitScope`, `ValidatesToolInput`, `DescribesCards`, `AnswersAdminWrites`) | Free functions in their own module. Pass what the trait read from `$this` or `static::` (39) as arguments. Model traits: `models.md` | |
| `env('X')` (1), `config('a.b')` (144), `Log::warning('msg', ['k' => $v])` (34) | `core.md` and docs/configuration.md#accessing-configuration-values. `tracing::warn!(k = %v, "msg")`, more in `services.md` | verified.md 14.8 |
| `resource_path('data/x.json')` (10), `public_path(..)` (15), `storage_path(..)` (1), `base_path($p)` (3), `database_path($p)` (3) | `laravel::config().app.resource_path("data/x.json")`, `.public_path(..)`, `.storage_path(..)` (a `PathBuf`), `.base_path.join(p)`, `.base_path.join("database").join(p)`. `rust/resources/data` and `rust/public` are links to the PHP folders (D5). The Rust base path is `rust/`, the PHP one is the repository root: `TODO(port): path under the PHP root` when the file has no link | core/src/config/app.rs:52, 63 to 77 |
| `file_get_contents($localPath)` (21), `is_file($p)` (21), `@file_get_contents($p)` and other `@f(..)` (17) | `tokio::fs::read_to_string(&path).await` (in a `LazyLock`: `std::fs::read_to_string`), `tokio::fs::metadata(&p).await.is_ok_and(\|m\| m.is_file())`. With `@`: the Rust call returns a `Result`, so `.ok()` and then the PHP `false` branch | core/src/error.rs:31 |
| `basename($p)` (8), `dirname($p)` (4), `pathinfo($p, PATHINFO_FILENAME)` | `Path::new(&p).file_name().and_then(\|n\| n.to_str()).unwrap_or("")`, `Path::new(&p).parent()`, `Path::new(&p).file_stem()`. For `.hidden` PHP gives `""`, `file_stem` gives `.hidden` | PHP probe |
| `Storage::`, `File::glob`, `fopen`, `fgetcsv` | `services.md` | |

### Exceptions

| PHP | Rust | Source |
|---|---|---|
| `throw new RuntimeException('msg')` for developers | `return Err(laravel::Error::msg("msg"));` (500, message hidden outside debug) | verified.md 6.1 |
| A custom exception class with a fixed status | `#[derive(Debug, thiserror::Error, Status)] #[error("...")] #[status(409)] pub struct X;` with `use laravel::errors::Status;` | verified.md 6.5 |
| A custom exception class, no status (`UpstreamUnavailable`, `UnprocessableImage`, `CardRenderFailed`, `InvalidTokenAbilities`), `throw new X(...)` | `#[derive(Debug, thiserror::Error)] #[error("{message}")] pub struct X { pub message: String }`, `return Err(X { .. }.into());` in a fn that returns `laravel::Result<_>` | verified.md 6.5 |
| `XApiException` and its 4 subclasses (`XConfigurationException extends XPermanentException extends XApiException`) | One struct in `exceptions/x_api_exception.rs` (wave 0) with a `kind` field, the message and `status_code: Option<i64>`. A subclass file holds its constructor, and `catch (XPermanentException)` also matches the configuration kind. Not in DECISIONS: read the wave 0 file before a subclass or a catch | `app/Exceptions/XApiException.php` |
| `DomainActionException` and its 10 subclasses, `throw X::named(..)` (178) | D2: one struct `crate::exceptions::domain_action_exception::DomainActionException`. A subclass file is a module of constants and constructors: `return Err(poll_action_exception::voting_closed().into());`. The shape, the renderer and the `catch` form are in `core.md` (shared contract, wiring, errors) | DECISIONS |
| `try { $v = op(); } catch (X $e) { ... }`, `instanceof` on an error | `let v = match op().await { Ok(v) => v, Err(e) => match e.downcast_ref::<X>() { Some(x) => { ... } None => return Err(e) } };`, `e.is::<T>()` | core/src/error.rs:227, 238 |
| `catch (\Throwable)`, `catch (\Exception)` (107) | `Err(_) => ...` catches every error. A Rust panic is not an error and is not caught. PHP also caught `TypeError` from bad data, which Rust stops at compile time or at the parse | |
| `catch (\Throwable $e) { report($e); return $fallback; }`, `rescue(fn, $fallback)` (2) | `.unwrap_or_else(\|e\| { laravel::report(e); fallback })` | docs/errors.md#reporting-and-carrying-on, core/src/error.rs:926 |
| `finally { cleanup(); }` (4) | `let result = async { ... Ok::<_, laravel::Error>(v) }.await; cleanup(); let v = result?;` | |

## 13. Golden values for the helpers (PHP probe)

| Call | PHP result |
|---|---|
| `trim(" \u{A0}x\u{A0} ")` | `"\u{A0}x\u{A0}"` |
| `round(0.285, 2)`, `round(1.955, 2)`, `round(1.005, 2)`, `round(2.5)`, `round(-2.5)`, `round(1234.5678, -2)` | `0.29`, `1.96`, `1.01`, `3`, `-3`, `1200` |
| `number_format(1234.5)`, `number_format(1234.567, 2)`, `number_format(0.5)`, `number_format(-0.4)`, `number_format(0.285, 2)`, `number_format(1234567.891, 1, '.', '')` | `"1,235"`, `"1,234.57"`, `"1"`, `"0"`, `"0.29"`, `"1234567.9"` |
| `(int) "12abc"`, `(int) "abc"`, `(int) "3.9"`, `(int) " 12"`, `(int) "1e3"`, `(int) "0x1A"`, `(float) "1e3"`, `(float) "1.5abc"` | `12`, `0`, `3`, `12`, `1000`, `0`, `1000.0`, `1.5` |
| `is_numeric` of `"12"`, `"1e3"`, `" 12"`, `"12 "`, `"-.5"`, `"+1"` / of `""`, `"."`, `"0x1A"`, `"1_000"`, `"١٢"` | `true` / `false` |
| `mb_strimwidth('abcdef', 0, 4, '…')`, `mb_strimwidth('abc', 0, 4, '…')` | `"abc…"`, `"abc"` |
| `json_encode(['q' => 'دمشق/حلب', 'n' => 1.0, 'v' => [0.5]])` | `{"q":"\u062f\u0645\u0634\u0642\/\u062d\u0644\u0628","n":1,"v":[0.5]}` |
| the same with `JSON_UNESCAPED_UNICODE \| JSON_UNESCAPED_SLASHES` | `{"q":"دمشق/حلب","n":1,"v":[0.5]}` |
| `json_encode(1e25)`, `json_encode(0.00001)`, `json_encode(1e16)`, `json_encode(1e17)`, `json_encode(-0.0)` | `1.0e+25`, `1.0e-5`, `10000000000000000`, `1.0e+17`, `-0` |
| `json_encode("a\u{2028}b", JSON_UNESCAPED_UNICODE)`, `json_encode("😀")`, `json_encode('</b>&', JSON_HEX_TAG \| JSON_HEX_AMP)` | `"a\u2028b"`, `"\ud83d\ude00"`, `"\u003C\/b\u003E\u0026"` |
| `json_encode(json_decode('[1, 1.0, 1.50, 1e2]', true))` | `[1,1,1.5,100]` |
| `json_encode($x, JSON_PRETTY_PRINT)` | 4 spaces, `"a": 1`, an empty array is `[]`, an empty object is `{}` |
| `md5('x')`, `sha1('x')`, `crc32('x')`, `base64_encode('x')`, `bin2hex('x')` | `9dd4e461268c8034f5c8564e155c67a6`, `11f6ad8ec52a2984abaafd7c3b516503785c2072`, `2363233923`, `eA==`, `78` |
| `hash('sha256', 'x')`, `hash_hmac('sha256', 'x', 'k')` | `2d711642b726b04401627ca9fbac32f5c8530fb1903cc4db02258717921a4881`, `c38edc8815c8489f64738978f44008f8596345545f0baa68ef6fcf5c53e57189` |
| `Str::slug('مرحبا بالعالم')`, `Str::slug('حلب Aleppo')`, `Str::slug('Café_x@y')`, `Str::slug('تحيا سوريا')`, `Str::slug('٣ نجوم 2')`, `Str::ascii('Ünïcödé دمشق')` | `mrhba-balaaalm`, `hlb-aleppo`, `cafe-x-at-y`, `thya-sorya`, `3-ngom-2`, `Unicode dmshk` |
| `strip_tags("a <b>bold</b> < c <br/> d <unclosed")` | `"a bold < c  d "` |
| `Carbon::parse('2026-01-01 00:00:00')`: `toIso8601String()`, `toJSON()`, `->timestamp` | `2026-01-01T00:00:00+00:00`, `2026-01-01T00:00:00.000000Z`, `1767225600` |
| `Carbon::parse` of `'2026-05-06'`, `'Tue, 01 Dec 2026 10:00:00 +0300'`, then `toJSON()` | `2026-05-06T00:00:00.000000Z`, `2026-12-01T07:00:00.000000Z` |

## 14. Gotchas that break silently

1. `Map::remove` reorders keys under `preserve_order`. Use `shift_remove` (serde_json/src/map.rs:166). A `HashMap` in a serialized struct gives a random key order.
2. PHP `[]` is the empty list and the empty map, and `is_array` is true for a list and for a map. A `Value` keeps `[]` and `{}` apart (section 3).
3. Rust `trim()` strips NBSP and other Unicode spaces. PHP `trim()` does not. Use `php::trim`.
4. `&s[a..b]` panics on a short string or inside an Arabic char. PHP `substr` never fails. Use `php::substr`, `take`, or `chars()`.
5. A Rust regex without `(?-u)` matches Arabic-Indic digits with `\d` and NBSP with `\s`. PHP without the `u` flag does not. PCRE `$` accepts a final `\n`, Rust `$` does not.
6. `?:` and `empty()` treat `"0"` as false, `is_empty()` does not. `$a['k'] ?? $d` gives `$d` for a null value, `map.get("k")` gives `Some(Null)`.
7. serde_json writes `36.0` where PHP writes `36`. PHP `round`, `floor` and `/` give floats, and a whole one prints as an integer. Use `php::num`.
8. The framework turns on `arbitrary_precision` of serde_json (`laravel-rust-core-0.1.3/Cargo.toml:181`). A `Number` is its text (serde_json/src/number.rs:21, 73): a parsed `1.50` prints `1.50` again and is not equal to `json!(1.5)`, and `json!(1.0) != json!(1)`. A float inside a type that you `Deserialize` with `#[serde(flatten)]`, `untagged` or `tag` arrives as a map and the parse fails (serde_json/src/de.rs:127). UNVERIFIED by a test. Serializing with `flatten` works (verified.md 11.3).
9. PHP `/` and `%` by zero throw, a 500. Rust integer division panics, but `f64` division gives `inf` or `NaN`, and serde_json prints `null`. Keep the PHP guard. Where PHP has none: `TODO(port)`.
10. `laravel::now()`, `laravel::time::today()`, `laravel::config()` and the `Dates` methods that read the clock (`is_past`, `is_future`, `is_today`) panic outside the application: in a bare `tokio::spawn`, and in a test without the `app` argument (core/src/clock.rs:35, core/src/time/dates.rs:34, core/src/config/mod.rs:167). `format` panics on a bad directive and on one the value lacks, such as `%H` on a `Date` (core/src/time/dates.rs:137).
11. `Dates` and `Str` methods need `use laravel::prelude::*`, or `use laravel::time::Dates` and `use laravel::str::Str`. Without it, `format` does not exist on `Timestamp`. With the prelude, `.keys()` on a `Vec<Model>` is the list of model keys (`ModelList`).
12. The `Str` methods that cut (`take`, `before_last`, `after`) return a `&str` borrowed from the input. Call `.to_string()` before the input goes out of scope.

## 15. Decisions applied (`DECISIONS.md`)

| Id | Topic | Decision |
|---|---|---|
| D1 | Shared helpers | `rust/src/support/php.rs` with the section 2 functions and golden tests from section 13. The coordinator writes it first. No inline copies |
| D2 | `DomainActionException` and its 10 subclasses (`catch (DirectoryActionException $e)` at 11 sites, `catch (DomainActionException $e)` at 3) | One struct `crate::exceptions::domain_action_exception::DomainActionException { class: &'static str, kind: &'static str, message: String, context: Map<String, Value>, status: u16 }`. The status comes from the kind. A subclass file is a module with the constants and the constructors. A subclass catch checks `class`. One renderer (`core.md`) |
| D3 | `Str::slug`, `Str::ascii` | `php::str_slug`, `php::ascii` with PHP's transliteration. Stored slugs and URLs depend on it (`TransitAdminService.php:289`, `CivicEditor.php:42`, `ArabicPersonName.php:161`, `ExternalDataController.php:142`) |
| D4 | Lookaround and backreferences | Rewritten by hand, each with a `PORT NOTE`. No `fancy-regex` |
| D5 | Data files for `resource_path` | `rust/resources/data` is a link to the PHP `resources/data`, as `rust/public` is |
| D6 | `Carbon::parse` | `php::parse_date` with the formats of section 2. A feed prints `published_at` in UTC |
| D7 | Hijri dates (`IntlDateFormatter`, `RoznamaToday.php`) | `icu_calendar` and a hand-written table of month names |
| D8 | PCRE `$` and classes | `$` is `\n?\z`. A class without the `u` flag is ASCII: `(?-u:\d)` |

## 16. Worked example: `app/Services/Places/PlaceUrls.php` to `rust/src/services/places/place_urls.rs`

The PHP class has only static methods, so it becomes a module (section 12). Rows used: section 6 (`mb_strlen`, `mb_substr($s, 0, $n)`, `trim($s, '-')`, `rawurlencode`, `rawurldecode`), section 7 (`LazyLock<Regex>`, `$` as `\n?\z`, captures, an optional group), section 5 (`(int) $string`). It passes the PORTING.md `rustfmt` check. No compiler ran.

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

use crate::support::php;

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
  let tail = if slug.is_empty() {
    String::new()
  } else {
    format!("-{}", utf8_percent_encode(&slug, RAWURLENCODE))
  };

  format!("/mishwar/{id}{tail}")
}

/// The id and decoded slug of a /mishwar/{segment} segment, or None when
/// the segment does not start with a place id.
pub fn parse(segment: &str) -> Option<(i64, String)> {
  // PHP's preg_match with /u fails on invalid UTF-8, so a decode error is the same `null`.
  let segment = percent_decode_str(segment).decode_utf8().ok()?;
  let m = SEGMENT.captures(&segment)?;

  Some((php::to_int(&m[1]), m.get(2).map_or("", |g| g.as_str()).to_string()))
}

// PORT STATUS
//   source:     app/Services/Places/PlaceUrls.php (58 lines)
//   confidence: high
//   todos:      0
//   notes:      a class with only static methods is a module; calls crate::support::php::to_int
```

Behavior checks for the test unit (PHP probe of the PHP class): `path(216, "محطة")` is `/mishwar/216-%D9%85%D8%AD%D8%B7%D8%A9`, `path(5, "!!!")` is `/mishwar/5`. `parse("216")` is `Some((216, ""))`. `parse("216-abc%0A")` is `Some((216, "abc"))`. `parse("216-a%0Ab")`, `parse("0")`, `parse("12345678901")` and `parse("%FF")` are `None`.
