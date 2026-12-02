//! PHP behaviors that the Rust standard library and Laravel Rust do not reproduce. Every helper is checked against
//! values that PHP 8.4 and Laravel 13 printed (`porting/golden/*.php` writes `tests/fixtures/golden/*.json`).
//!
//! Import the module and call through it: `use crate::support::php;` then `php::trim(&s)`. The code is in
//! `support/php/`, and this file is the one name for all of it.
//!
//! The table has every PHP function that `app/`, `database/`, `routes/` and `config/` call. A row without `php::`
//! means that the Rust form behaves as PHP does, apart from the trap in the last column. `Value` is
//! `serde_json::Value`, and `s.method()` rows from the framework need `use laravel::prelude::*;`.
//!
//! # Strings
//!
//! | PHP | Rust | Trap |
//! |---|---|---|
//! | `trim($s)`, `ltrim($s)`, `rtrim($s)` | `php::trim(&s)`, `php::ltrim(&s)`, `php::rtrim(&s)` | `str::trim` also strips U+00A0 and every Unicode space, and keeps NUL |
//! | `trim($s, '/')`, `rtrim($s, '-')`, `ltrim($s, '/\\')` | `s.trim_matches('/')`, `s.trim_end_matches('-')`, `s.trim_start_matches(['/', '\\'])` | only for a list of ASCII characters. `ltrim($s, 'public/')` strips the characters, not the word |
//! | `rtrim($s, '.، ')`, any list with a non-ASCII character | `php::rtrim_chars(&s, ".، ")`, `php::trim_chars`, `php::ltrim_chars` | PHP strips bytes: `،` is two bytes, and a letter that ends with one of them loses it. The helper drops that letter whole |
//! | `strlen($s)` | `s.len()` | bytes in both |
//! | `mb_strlen($s)` | `s.chars().count()` | |
//! | `substr($s, $i, $n)` | `php::substr(&s, i, Some(n))`, `php::substr(&s, i, None)` | `&s[a..b]` panics on a short string and inside a character. After a `str_starts_with` check: `s.strip_prefix(p)` |
//! | `mb_substr($s, $i, $n)` | `php::mb_substr(&s, i, Some(n))`, or `s.take(n)` for `mb_substr($s, 0, $n)` | `take` returns a `&str`, the helper a `String` |
//! | `mb_strimwidth($s, 0, $w, '…')` | `php::mb_strimwidth(&s, w, "…")` | the marker counts toward the width, and a CJK character or an emoji counts 2 |
//! | `mb_strrpos($s, ' ')` | `php::mb_strrpos(&s, " ")` | `rfind` gives a byte offset |
//! | `strpos`, `strrpos` | `s.find(x)`, `s.rfind(x)` | byte offsets in both. `false` is `None` |
//! | `stripos($s, $x) !== false` | `s.to_ascii_lowercase().contains(&x.to_ascii_lowercase())` | ASCII case only, as in PHP |
//! | `mb_strtolower($s)`, `Str::lower($s)` | `s.to_lowercase()` | equal for every character of the Latin, Greek, Cyrillic and Arabic blocks (test `case_mapping_matches_mbstring`). Rust knows 97 newer case pairs of Unicode 17 |
//! | `mb_strtoupper($s)` | `s.to_uppercase()` | the same test |
//! | `strtolower($s)`, `strtoupper($s)` | `s.to_ascii_lowercase()`, `s.to_ascii_uppercase()` | PHP 8 changes ASCII letters only: `strtolower('ÀB')` is `Àb` |
//! | `ucfirst($s)` | `php::ucfirst(&s)` | `upper_first()` of the framework also changes `é` |
//! | `str_pad($s, 5, '0', STR_PAD_LEFT)` | `php::str_pad(&s, 5, "0", php::Pad::Left)` | PHP counts bytes, `format!("{s:0>5}")` counts characters. For ASCII text they agree |
//! | `str_contains`, `str_starts_with`, `str_ends_with` | `s.contains(x)`, `s.starts_with(x)`, `s.ends_with(x)` | an empty needle is true in both |
//! | `Str::startsWith($s, ['http://', 'https://'])` | `["http://", "https://"].iter().any(\|p\| s.starts_with(p))` | |
//! | `str_replace('a', 'b', $s)` | `s.replace("a", "b")` | |
//! | `str_replace([$a, $b], [$x, $y], $s)` | `s.replace(a, x).replace(b, y)` | PHP runs the pairs in order, each over the result of the one before |
//! | `strtr($s, $map)` | `s.swap(&[(from, to), ..])` | one pass, longest key first, in both |
//! | `str_repeat($s, $n)` | `s.repeat(n)` | |
//! | `implode(',', $list)` | `list.join(",")` | a float in the list prints as `php::float_str` prints it |
//! | `explode(',', $s)` | `s.split(',').collect::<Vec<_>>()` | `explode(',', '')` is `[""]` in both. With a limit: `s.splitn(n, ',')` |
//! | `strcmp($a, $b)` | `a.cmp(b)` | byte order in both |
//! | `strcasecmp($a, $b) === 0` | `a.eq_ignore_ascii_case(b)` | |
//! | `strncmp($a, $b, $n) === 0` | `a.as_bytes().iter().take(n).eq(b.as_bytes().iter().take(n))` | |
//! | `strtok($s, '?')` (first token) | `s.split('?').find(\|part\| !part.is_empty())` | `false` is `None` |
//! | `strval($x)`, `(string) $x` | `x.to_string()`, `php::float_str(x)` for a float, `php::value_to_string(&v)` for a `Value` | `(string) 0.1 + 0.2` is `0.3` and `(string) 1e15` is `1.0E+15`. `(string) true` is `1`, `(string) false` and `(string) null` are empty |
//! | `sprintf('%s %d', $a, $n)` | `format!("{a} {n}")` | a float under `%s` prints as `php::float_str`. `%d` of a float truncates |
//! | `sprintf('%.1f', $x)`, `'%02d'` | `format!("{x:.1}")`, `format!("{n:02}")` | the same rounding in both (120,000 values compared): `%.2f` of 0.285 is `0.28` |
//! | `sprintf('%-28s', $s)` | `format!("{s:<28}")` | PHP pads to 28 bytes, Rust to 28 characters |
//! | `addcslashes($q, '%_\\')` | `php::addcslashes(&q, "%_\\")` | a plain list of ASCII characters only |
//! | `ctype_digit($s)` | `!s.is_empty() && s.bytes().all(\|b\| b.is_ascii_digit())` | false for `""`, as in PHP |
//! | `ord($s)` | `s.as_bytes()[0]` | the first byte |
//! | `Str::slug($s)`, `Str::slug($s, '_')` | `php::str_slug(&s)`, `php::str_slug_with(&s, "_")` | never `s.slug()`: it keeps Arabic letters. PHP gives `dmshk` for `دمشق`, and `""` for a text of unknown letters |
//! | `Str::ascii($s)` | `php::ascii(&s)` | never `s.ascii()`: another table. PHP removes `ة`, `ى`, U+00A0, CJK and emoji |
//! | `Str::snake($s)` | `s.snake()` | equal on the golden set |
//! | `Str::of($class)->snake(' ')` | `class.snake().replace('_', " ")` | only for a name without `_`: PHP keeps an underscore that the text already has |
//! | `Str::title($s)` | `s.title()` | PHP also capitalizes a letter after a digit (`1st` gives `1St`) and does not start a word after a dot (`a.b` gives `A.b`) |
//! | `Str::after`, `Str::before`, `->beforeLast($x)` | `s.after(x)`, `s.before(x)`, `s.before_last(x)` | a `&str` borrowed from `s`. The whole string when `x` is missing or empty, in both |
//! | `Str::replaceFirst($x, $y, $s)` | `s.replacen(x, y, 1)` | for an empty `$x` PHP returns `$s`, and `replacen` inserts `y` at the start |
//! | `Str::random($n)`, `str()->random($n)` | `laravel::str::random(n)` | letters and digits in both |
//! | `Str::uuid()`, `Str::ulid()` | `laravel::str::uuid()`, `laravel::str::ulid()` | `.to_string()` for the text. A `HasUuids` key is version 7: `eloquent::new_unique_id()` |
//! | `class_basename($x)` | the name as a literal | |
//! | `preg_match('/^(\d+)$/', $s, $m)` | `static RE: LazyLock<Regex> = LazyLock::new(\|\| php::preg(r"/^(\d+)$/"));` then `RE.captures(&s)`, `RE.is_match(&s)` | pass the PHP literal with its delimiters and flags. By hand, `$` does not match before a final `\n` and `\d`, `\s`, `\w`, `\b` are Unicode. `php::preg` panics for a lookaround or a backreference: rewrite those by hand |
//! | `preg_replace($p, $r, $s)` | `php::preg_replace(&RE, &s, r)` | the replacement keeps the PHP syntax (`$1`, `\1`). `Regex::replace_all` reads `$1x` as the group `1x` |
//! | `preg_split($p, $s)`, `preg_quote($s)` | `RE.split(&s).collect::<Vec<_>>()`, `regex::escape(&s)` | |
//! | `Str::trim($s)`, a string that the `TrimStrings` middleware trimmed | `php::str_trim(&s)` | also strips U+00A0, U+200B, U+FEFF and the other invisible characters |
//! | `str_getcsv($line)`, `fgetcsv($handle)` | `php::str_getcsv(&line)`, `php::csv_rows(&text)` | |
//!
//! # HTML and URLs
//!
//! | PHP | Rust | Trap |
//! |---|---|---|
//! | `e($s)`, `{{ $s }}` in Blade | `php::e(&s)` | `'` is `&#039;`. A MiniJinja template escapes by itself, with other entities |
//! | `htmlspecialchars($s, ENT_XML1 \| ENT_QUOTES, 'UTF-8')` | `php::xml_escape(&s)` | `'` is `&apos;` |
//! | `html_entity_decode($s, ENT_QUOTES \| ENT_HTML5, 'UTF-8')` | `php::html_entity_decode(&s)` | an entity needs its `;` |
//! | `strip_tags($s)` | `php::strip_tags(&s)` | |
//! | `rawurlencode($s)` | `php::rawurlencode(&s)` | |
//! | `urlencode($s)` | `php::urlencode(&s)` | a space is `+`, and `~` is `%7E` |
//! | `rawurldecode($s)` | `percent_encoding::percent_decode_str(&s).decode_utf8()` | an `Err` for bytes that are not UTF-8, where PHP returns the bytes |
//! | `http_build_query($a)` | `php::http_build_query(&value, php::QueryEncoding::Rfc1738)` | `null` and `[]` are left out, a list is `k%5B0%5D=v` |
//! | `Arr::query($a)` | `php::http_build_query(&value, php::QueryEncoding::Rfc3986)` | |
//! | `parse_str($q, $out)`, `$_GET` | `crate::support::validation::strict_query::parse_query(q)` | |
//! | `parse_url($u)`, `parse_url($u, PHP_URL_HOST)` | `php::parse_url(&u)` gives `Option<php::UrlParts>`, `php::parse_url(&u).and_then(\|parts\| parts.host)` | never `url::Url::parse` for it: that crate lowercases the host, writes an Arabic host as punycode, percent-encodes the path, reads `\` as `/`, and fails without a scheme |
//! | `filter_var($u, FILTER_VALIDATE_URL)` | `crates.md` section 5 | |
//! | `base64_encode($b)`, `bin2hex($b)` | `STANDARD.encode(b)`, `hex::encode(b)` | `use base64::Engine; use base64::engine::general_purpose::STANDARD;` |
//!
//! # Hashes
//!
//! | PHP | Rust | Trap |
//! |---|---|---|
//! | `md5($s)`, `md5_file($path)` | `php::md5_hex(s)` | pass the bytes of the file |
//! | `sha1($s)` | `php::sha1_hex(s)` | |
//! | `hash('sha256', $s)` | `php::sha256_hex(s)` | |
//! | `hash_hmac('sha256', $message, $key)` | `php::hmac_sha256_hex(key, message)` | the key comes first. `config('app.key')` is the text with `base64:` |
//! | `hash('crc32b', $s)` | `format!("{:08x}", php::crc32(s))` | |
//! | `crc32($s)` | `php::crc32(s)` | a `u32`. Do `%` in `i64`: `i64::from(php::crc32(s)) % n` |
//! | `hash_equals($known, $user)` | `php::hash_equals(known, user)` | |
//! | `hash('xxh128', ..)` | `php::sha256_hex(..)` cut to the same length | `DECISIONS.md`: the once-prop key is a truncated SHA-256 |
//! | `random_bytes($n)` | `let mut bytes = [0u8; N]; getrandom::fill(&mut bytes)?;` | |
//!
//! # JSON
//!
//! | PHP | Rust | Trap |
//! |---|---|---|
//! | `json_encode($x)` that is hashed, stored, measured or sent by hand | `php::json_encode(&value, php::JsonFlags::NONE)` | `serde_json::to_string` keeps `/` and Arabic text as they are, and prints `1.0` for the float 1 |
//! | `json_encode($x, JSON_UNESCAPED_UNICODE \| JSON_UNESCAPED_SLASHES)` | `php::json_encode(&value, php::JsonFlags::UNESCAPED_UNICODE \| php::JsonFlags::UNESCAPED_SLASHES)` | equal to `serde_json::to_string` when the value has no float, no U+2028 and no U+2029 |
//! | `JSON_PRETTY_PRINT` | `php::JsonFlags::PRETTY_PRINT` | 4 spaces. `to_string_pretty` uses 2 |
//! | `@json($x)` in Blade | `php::json_encode(&value, php::JsonFlags::BLADE)` | |
//! | `json_decode($s, true)` | `serde_json::from_str::<Value>(&s).ok()` | PHP gives `null` for bad JSON |
//! | `JsonMap::of($map)`, `(object) $map` | `crate::support::json_map::of(value)` for a `Value` | `[]` is `{}` and `["a"]` is `{"0":"a"}`. A `Map`, an `IndexMap` and a struct need no call |
//! | a float in a `json!` map or a response struct | `php::num(x)` | `36.0` must print `36` |
//! | `response()->json($x)`, Inertia props | `Json(x)`, `inertia::render` | parsed JSON is equal, bytes are not |
//!
//! # Numbers and casts
//!
//! | PHP | Rust | Trap |
//! |---|---|---|
//! | `(bool) $s`, `empty($s)`, `$s ?: $d`, `if ($s)` | `php::truthy_str(&s)` | `"0"` is false, `"0.0"` and `" "` are true |
//! | the same on a decoded JSON value | `php::truthy(&value)` | `[]` and `{}` are false |
//! | `blank($s)`, `filled($s)` | `php::blank_str(&s)`, `!php::blank_str(&s)` | `blank($value)`: `php::blank(&value)`. `blank(0)` and `blank(false)` are false |
//! | `(int) $s` | `php::to_int(&s)` | `"12abc"` is 12, `"3.9"` is 3, `"1e3"` is 1000. `s.parse::<i64>()` fails on all three |
//! | `(float) $s` | `php::to_float(&s)` | |
//! | `(int) $value`, `(float) $value` on a decoded JSON value | `php::value_to_int(&v)`, `php::value_to_float(&v)` | |
//! | `(int) $float` | `x as i64` | both truncate. Outside the integer range PHP wraps around: `php::float_to_int(x)` |
//! | `is_numeric($s)` | `php::is_numeric(&s)`, `php::value_is_numeric(&v)` | `" 1"`, `"1 "` and `"1e5"` are numeric |
//! | `filter_var($s, FILTER_VALIDATE_BOOLEAN)`, the same with `FILTER_NULL_ON_FAILURE` | `php::filter_bool(&s).unwrap_or(false)`, `php::filter_bool(&s)` | `" Yes "` and `ON` are true, `"2"` is `None`, and `""` is false, not `None` |
//! | `filter_var($s, FILTER_VALIDATE_INT)` | `php::filter_int(&s)` | `None` is PHP `false`. `" 5 "` and `+5` are 5, `05`, `5.0` and `1e3` are `None` |
//! | a float that goes into the database | `php::db_float(x)` | PDO sends a float as text with 14 significant digits: `33.51380712345678` is stored as `33.513807123457` |
//! | `is_int`, `is_float`, `is_string`, `is_bool`, `is_array` on a decoded JSON value | `v.is_i64()`, `v.is_f64()`, `v.is_string()`, `v.is_boolean()`, `v.is_array() \|\| v.is_object()` | PHP `is_float(1.0)` is true, and JSON text `1.0` decodes as a float in both |
//! | `is_scalar($v)` | `v.is_string() \|\| v.is_number() \|\| v.is_boolean()` | `null` is not scalar |
//! | `round($x, $n)`, `round($x)` | `php::round(x, n)`, `php::round(x, 0)` | `(x * 100.0).round() / 100.0` gives 0.28 for 0.285, PHP gives 0.29. `f64::round` agrees with PHP only for `round($x)` of a value below 2^52 |
//! | `number_format($x, $d)`, `number_format($x, $d, '.', '')` | `php::number_format(x, d, ".", ",")`, `php::number_format(x, d, ".", "")` | |
//! | `intdiv($a, $b)`, `(int) ($a / $b)` | `a / b` on `i64` | both truncate toward zero. Division by zero panics in Rust, PHP throws `DivisionByZeroError` |
//! | `$a / $b` | `a as f64 / b as f64` | PHP gives a float unless the division is exact: `7 / 2` is 3.5 |
//! | `$a % $b`, `fmod($a, $b)` | `a % b` on `i64`, `a % b` on `f64` | the sign follows the dividend in both |
//! | `floor`, `ceil`, `abs`, `sqrt`, `sin`, `cos`, `asin`, `atan2($y, $x)`, `hypot($a, $b)` | `x.floor()`, `x.ceil()`, `x.abs()`, `x.sqrt()`, `x.sin()`, `x.cos()`, `x.asin()`, `y.atan2(x)`, `a.hypot(b)` | `floor` and `ceil` return floats in PHP too |
//! | `deg2rad($x)`, `rad2deg($x)` | `x.to_radians()`, `x.to_degrees()` | |
//! | `is_finite($x)` | `x.is_finite()` | |
//! | `max($a, $b)`, `min($a, $b)` | `a.max(b)`, `a.min(b)` | on mixed int and float, compare as `f64` |
//! | `max($list)`, `min($list)` | `list.iter().copied().max()`, `.fold(f64::NEG_INFINITY, f64::max)` for floats | PHP throws on an empty list. Rust gives `None` |
//! | `array_sum($list)` | `list.iter().sum::<i64>()` or `::<f64>()` | |
//!
//! # Arrays (`php-to-rust.md` sections 3 and 8 have the long form)
//!
//! | PHP | Rust | Trap |
//! |---|---|---|
//! | `count($a)` | `a.len()` | |
//! | `in_array($x, $list, true)` | `list.contains(&x)` | 6 calls are loose (`"1" == 1`): compare one type |
//! | `array_key_exists($k, $a)` | `map.contains_key(k)` | `isset($a[$k])` is false for a `null` value: `map.get(k).is_some_and(\|v\| !v.is_null())` |
//! | `array_keys`, `array_values`, `array_key_first`, `array_key_last` | `map.keys()`, `map.values()`, `map.keys().next()`, `map.keys().next_back()` | `array_values` on a list after a filter is a no-op in Rust |
//! | `array_map`, `array_filter($a, $fn)`, `array_walk_recursive` | `.iter().map(f)`, `.filter(f)`, a recursive function | `array_filter($a)` without a callback keeps truthy values: `.filter(\|s\| php::truthy_str(s))` |
//! | `array_filter`, `array_unique`, `array_diff`, `array_intersect` WITHOUT `array_values`, when the result goes to JSON | an `IndexMap<usize, T>` of the kept items under their old indexes, or a `Vec` with a `PORT NOTE` | PHP keeps the keys, so a list that lost an item before its end is a JSON object: `json_encode(array_filter(['a', '', 'b']))` is `{"0":"a","2":"b"}`. A `Vec` always prints a list |
//! | `array_merge` on lists, on maps | `a.extend(b)`, `a.extend(b)` on an `IndexMap` or `Map` | an existing key keeps its place and takes the new value, in both |
//! | `array_replace`, `$a + $b` | `a.extend(b)`, `for (k, v) in b { a.entry(k).or_insert(v); }` | |
//! | `array_unique` | `let mut seen = HashSet::new(); v.retain(\|x\| seen.insert(x.clone()));` | the first of each stays, in both |
//! | `array_diff`, `array_intersect`, `array_diff_key`, `array_intersect_key`, `array_diff_assoc` | `.filter(\|x\| !b.contains(x))`, `.filter(\|x\| b.contains(x))`, the same on keys | PHP compares values as strings |
//! | `array_column($rows, 'k')`, `array_column($rows, 'v', 'k')` | `.map(\|r\| r.k.clone())`, `.map(\|r\| (r.k.clone(), r.v.clone())).collect::<IndexMap<_, _>>()` | |
//! | `array_combine`, `array_flip`, `array_fill_keys`, `array_fill`, `array_pad` | `keys.zip(values).collect::<IndexMap<_, _>>()`, swapped pairs, `vec![x; n]`, `v.resize(n, x)` | |
//! | `array_slice`, `array_chunk`, `array_search`, `array_count_values` | `.skip(o).take(n)`, `.chunks(n)`, `.position(\|x\| *x == needle)`, a counting `IndexMap` | `false` is `None` |
//! | `array_push`, `array_pop`, `array_unshift`, `array_shift`, `reset` | `v.push(x)`, `v.pop()`, `v.insert(0, x)`, `v.remove(0)`, `v.first()` | `v.remove(0)` panics on an empty list, PHP gives `null` |
//! | `array_is_list($a)` | `value.is_array()` | the JSON decoder decided |
//! | `usort`, `uksort`, `ksort`, `arsort` | `sort_by`, `sort_by` on keys, `sort_keys()`, `sort_by(\|_, a, _, b\| b.cmp(a))` | all stable in both. `ksort` on numeric string keys compares numbers |
//! | `compact('a', 'b')` | a struct or `json!({ "a": a, "b": b })` | |
//!
//! # Dates, files, and the rest
//!
//! | PHP | Rust | Trap |
//! |---|---|---|
//! | `Carbon::parse($s)`, `CarbonImmutable::parse($s, $zone)` | `php::parse_date(&s)?`, `php::parse_date_in(&s, zone)?` | `Y-m-d`, `Y/m/d`, `m/d/Y`, each with an optional time and offset, and RFC 2822. An offset in the text wins over `$zone`. `Carbon::parse('')` and `Carbon::parse(null)` are the current time: branch to `laravel::now()` before the call. `tomorrow` and `1 December 2026` are errors here |
//! | `->format('Y-m-d')`, `date('o-W', $ts)` | `php::date_format(&value, "Y-m-d")` | or `value.format("%Y-%m-%d")` with the strftime form |
//! | `->toIso8601String()`, `->toAtomString()`, `->format(DATE_ATOM)` | `php::to_iso8601_string(&value)` | `2026-12-01T10:20:30+00:00`. `Timestamp::to_string()` gives `...30Z` |
//! | `->toDateString()`, `->toDateTimeString()`, `->toJSON()` | `php::to_date_string`, `php::to_date_time_string`, `php::to_json` | |
//! | `->getTimestamp()`, `->timestamp`, `time()` | `value.timestamp().as_second()`, `laravel::now().timestamp().as_second()` | a `Timestamp` has `as_second()` itself |
//! | `strtotime($s)` | `php::parse_date(&s).ok().map(\|at\| at.as_second())` | `None` is PHP `false`. Never `?`: PHP code computes with the `false` (`-strtotime($s)` is 0, `date('o-W', false)` is 1970), so write what the PHP line does with it, for example `.unwrap_or(0)` |
//! | `microtime(true)`, `hrtime(true)` for a duration | `std::time::Instant::now()` and `.elapsed()` | |
//! | `usleep($micro)` | `tokio::time::sleep(Duration::from_micros(micro)).await` | |
//! | `timezone_identifiers_list()` | `laravel::time::tz::TimeZone::get(&name).is_ok()` | |
//! | `file_get_contents`, `file_put_contents`, `is_file`, `is_dir`, `filesize`, `filemtime`, `unlink`, `fopen`, `fclose` | `tokio::fs::read_to_string`, `write`, `metadata(..).is_file()`, `.is_dir()`, `.len()`, `.modified()`, `remove_file`, a `File` | `services.md` for a disk |
//! | `basename`, `dirname`, `pathinfo`, `realpath`, `sys_get_temp_dir`, `tempnam` | `Path::file_name`, `Path::parent`, `Path::extension` and `file_stem`, `fs::canonicalize`, `std::env::temp_dir()` | `pathinfo('.hidden', PATHINFO_FILENAME)` is `""`, `file_stem` gives `.hidden` |
//! | `getimagesizefromstring`, `imagecreatefromstring`, the other `image*` functions | the `image` crate, `crates.md` section 3.1 | |
//! | `simplexml_load_string`, `libxml_*` | `roxmltree`, `crates.md` section 3.4 | |
//! | `dns_get_record`, `gethostbynamel`, `inet_pton` | `tokio::net::lookup_host`, `std::net::IpAddr`, `crates.md` section 3.3 | |
//! | `function_exists`, `class_exists`, `defined`, `is_subclass_of`, `is_resource`, `ini_get`, `memory_get_usage`, `ob_start`, `ob_get_clean` | nothing: the port has no such check | drop the branch with a `PORT NOTE` |

mod ascii;
mod ascii_table;
mod csv;
mod date;
mod entity_table;
mod hash;
mod json;
mod number;
mod preg;
mod text;
mod url;
mod width_table;

pub use self::ascii::{ascii, str_slug, str_slug_with};
pub use self::csv::{csv_rows, str_getcsv};
pub use self::date::{
  PhpDate, date_format, parse_date, parse_date_in, to_atom_string, to_date_string, to_date_time_string, to_iso8601_string, to_json,
};
pub use self::hash::{crc32, hash_equals, hmac_sha256_hex, md5_hex, sha1_hex, sha256_hex};
pub use self::json::{JsonFlags, json_encode};
pub use self::number::{
  blank, blank_str, db_float, filter_bool, filter_int, float_str, float_to_int, is_numeric, num, number_format, round, to_float, to_int, truthy,
  truthy_str, value_is_numeric, value_to_float, value_to_int, value_to_string, whole_floats_as_integers,
};
pub use self::preg::{preg, preg_pattern, preg_replace};
pub use self::text::{
  Pad, addcslashes, e, html_entity_decode, ltrim, ltrim_chars, mb_strimwidth, mb_strrpos, mb_strwidth, mb_substr, rtrim, rtrim_chars, str_pad,
  str_trim, strip_tags, substr, trim, trim_chars, ucfirst, xml_escape,
};
pub use self::url::{QueryEncoding, UrlParts, http_build_query, parse_url, rawurlencode, urlencode};
