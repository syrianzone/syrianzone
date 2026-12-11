# Third-party crates and PHP extensions

Appendix for `PORTING.md`. It says which PHP package or extension the app uses, how often, and what replaces it in Rust.

Rules for this file:

- `DECISIONS.md` wins over this file. Section 8 lists the decisions that touch crates.
- Prefer a crate already in `rust/Cargo.lock`. Its locked version is named. A new crate is marked **new**.
- `D:` means `laravel-rust-0.1.3/docs/`. `S:` means the cargo registry `src/` folder. `X:` means the crates.io tarball of the named version, read from `/tmp/crate-src` (not in the registry copy).
- PHP counts come from `grep` on `app/`. "Golden" means the behavior was run on PHP 8.4.24 (ICU 76.1) in the `sz-php-cli` image.
- UNVERIFIED means no compiled code proves the row (`verified.md` does not cover it). The source was read, but write `TODO(port): UNVERIFIED <what>` at the use site. NO EQUIVALENT means the framework has nothing.
- `php::` helpers live in one file, `rust/src/support/php.rs` (DECISIONS "Shared files"). Their signatures are `php-to-rust.md` section 2. Section 4 here gives the bodies that need a crate.
- Disk calls (`Storage::`) are in `services.md` section 11. This file covers only the crate wiring.

## 1. Replacement table

| PHP side | Use in this app | Rust replacement | Calls to write | Risk |
|---|---|---|---|---|
| intervention/image 4.3.2 (GD driver) | 4 files: `AvatarService` (cover 256, WebP q80), `PlaceImageService` (master q90, display 1600 q80, thumb cover 400 q75, rotate), `GovtOfficialEditor` (portrait q85 through `ImageSanitizer`), `Support/Images/ImageSanitizer` (scaleDown, orient) | **new** `image` 0.25.10 and **new** `webp` 0.3.1 | 3.1 | UNVERIFIED (verified.md 18: images not probed). Pixels and bytes differ from GD. `image` writes only lossless WebP (X:image-0.25.10/src/codecs/webp/encoder.rs:33), so lossy WebP needs `webp` (libwebp, C code). |
| ext-gd, called directly | `SquareWebpImageService` (200 px square, q85, transparent fill, JPEG/PNG/WebP/GIF in, `MAX_PIXELS` 24 000 000), `CardImages` (JPEG q86 data URI), `NodeCardRenderer` (JPEG q84), `getimagesizefromstring` x4 | same two crates | `image::load_from_memory`, `imageops::overlay`, `header` (3.1) | Drop the `function_exists('imagewebp')` guards with a PORT NOTE. |
| ext-exif | none called; Intervention `orient()` reads it | `ImageDecoder::orientation()` inside `image` | no `kamadak-exif` | JPEG and WebP decoders report it (X:image-0.25.10/src/codecs/jpeg/decoder.rs:140, codecs/webp/decoder.rs:95). |
| laravel/scout 11.6.1 | `Searchable` on `Route`, `Stop`; no Scout `::search()` call; driver `collection` | none | DECISIONS: `Route` and `Stop` lose the trait. Do not port `toSearchableArray`. No `search` feature. | none |
| laravel/socialite 5.x | `AuthController`, Google only, 2 calls | `laravel::auth::social` (D:social-login.md) | `social::redirect(Provider::GOOGLE)` returns `laravel::Result<Redirect>` (sync, no `.await`). PHP catches the callback failure, so no `?`: `let Ok(google) = social::user(Provider::GOOGLE).await else { return Ok(Redirect::to("/?error=auth_failed")) };`. Then `.id` (`String`), `.name`, `.avatar` (`Option<String>`), `.email.as_ref().map(\|e\| e.address.as_str())`, not `verified_email()` (S:laravel-rust-0.1.3/src/auth/social/mod.rs:187-219, 308, 463) | UNVERIFIED (verified.md 18: social login not probed). DECISIONS: `GOOGLE_REDIRECT_URI` stays unset, the default equals the PHP route. PHP ignores `email_verified`; port as is. |
| laravel/reverb 1.x | Server: s6 service `artisan reverb:start`. One event `GuessWhoStateEvent` (`ShouldBroadcastNow`). Custom Pusher auth body in `GuessWhoController:110-127` | Publishing: framework broadcasting (D:broadcasting.md, `BROADCAST_CONNECTION=reverb`). Auth body: `php::hmac_sha256_hex` | `{ "auth": "{key}:{sig}", "channel_data": .. }`. `php::hmac_sha256_hex(secret, &format!("{socket_id}:{channel}:{channel_data}"))`: key first, unlike `hash_hmac`. Sign the exact `channel_data` string you return. Key and secret come from the framework `Reverb` section (S:laravel-rust-core-0.1.3/src/config/broadcasting.rs:127-135) | DECISIONS: the Rust app publishes to Reverb; the WebSocket server is a deployment choice outside this port. UNVERIFIED (verified.md 18: broadcasting not probed). |
| league/flysystem-aws-s3-v3 | Disks `s3`, `r2`, `r2-backups`. `Storage::` 26 calls in 16 files (`r2` 12, `public` 5 by name); `$disk->` calls: `put` 15, `exists` 8, `delete` 8, `url` 6, `get` 3, `putFileAs` 3, `files` 1, `listContents` 1 | `laravel-rust` feature `s3` (D:filesystem.md#s3-compatible-disks) | `S3Disk::new(bucket, "auto").credentials(k, s).endpoint(e).path_style().public_url(u)` in the app's `src/config/filesystems.rs` (S:laravel-rust-core-0.1.3/src/config/filesystems.rs:243-279). `storage::disk("r2")?.put(path, bytes).await?` (verified.md 14.4). `url` is async: `disk.url(p).await?` (S:laravel-rust-http-0.1.3/src/storage/web.rs:186). `listContents`/`files`: `disk.all_files(prefix).try_collect::<Vec<String>>().await?` with `laravel::stream::TryStreamExt` (paths only; S:laravel-rust-http-0.1.3/src/storage/disk.rs:14, 704; DECISIONS: list with `all_files`, slice in memory) | UNVERIFIED for S3 and `url` (verified.md 18). No ACL argument: `put($p, $c, 'public')` has no twin. `put` returns `Result`, so `put(..) !== true` becomes `.await.is_err()`. ETag (`UploadStaticMedia.php:200`): `Metadata` has no ETag (S:laravel-rust-http-0.1.3/src/storage/disk.rs:17-25), so write `TODO(port): no ETag on Metadata` and compare sizes only. |
| league/oauth1-client 1.11.0 | `XApiClient::authorizationHeader` (X API v2, JSON and multipart bodies, `getHeaders` without body params) | hand-written 3.2 over locked `hmac`, `sha1`, `base64`, `percent-encoding` | `authorization_header((key, secret), (token, token_secret), "POST", &url)`, then `.header("authorization", h)` | Nonce and timestamp differ per call by design. Test the signature with a fixed nonce and time. |
| promphp/prometheus_client_php 2.15.1 | `MetricsController` only. The app registers no metric; the registry still adds the default `php_info` gauge (vendor/promphp/prometheus_client_php/src/Prometheus/CollectorRegistry.php:374-382) | none | Token check with `php::hash_equals`. 200 with `Content-Type: text/plain; version=0.0.4` and one info gauge (DECISIONS): `# HELP php_info Information about the PHP environment.\n# TYPE php_info gauge\nphp_info{version="<v>"} 1\n` | `TODO(port): value of the version label` (PHP printed `PHP_VERSION`). The 503 branch goes with the PDO store. |
| sentry/sentry-laravel 4.27.0 | `bootstrap/app.php:130`, log channel `sentry_logs`, env `SENTRY_LARAVEL_DSN`, `SENTRY_TRACES_SAMPLE_RATE` | `laravel-rust` feature `opentelemetry` (D:tracing.md:22). DECISIONS: no Sentry crate | No code. Deploy sets `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` and `OTEL_EXPORTER_OTLP_TRACES_HEADERS` (Sentry OTLP, D:tracing.md:61-62), `OTEL_TRACES_SAMPLER=parentbased_traceidratio` and `OTEL_TRACES_SAMPLER_ARG` for the sample rate (D:tracing.md:73-79) | `sentry_logs` and the Sentry meta tags are dropped (DECISIONS). UNVERIFIED: nothing compiled with the feature. |
| spatie/laravel-backup 10.3.2 | `config/backup.php`; schedule `backup:run --only-db` every 6 h and `backup:clean` daily; Discord notices; R2 copy | hand-written commands (DECISIONS) | `laravel::process` (D:processes.md): `Process::new(["mysqldump", ..]).env("MYSQL_PWD", pw).run().await?.ensure_successful()?`, then `gzip` the same way, then `storage::disk("r2-backups")?.put(name, tokio::fs::read(path).await?).await?`. No compression crate. | `PORT NOTE: PHP wrote a zip`. UNVERIFIED: `process` not probed, and `mysqldump` and `gzip` must be in the image. `config/backup.php:14` dumps `env('DB_CONNECTION', 'pgsql')`; production is MySQL. |
| dedoc/scramble 0.13 (dev) | 15 files in `Support/ApiDocs`, `ApiDocumentationServiceProvider`, doc attributes in 5 other files, committed `docs/reference/openapi.json` | NO EQUIVALENT | DECISIONS: not ported; `docs/reference/openapi.json` stays frozen and its contract test is ported against it (`mcp.md`) | |
| fakerphp/faker (dev) | 13 factories, 38 `fake()` calls | `laravel::model::Faker` (D:factories.md#fake-data, S:laravel-rust-database-0.1.3/src/model/faker.rs:164-523) | `name()`, `word()`, `company()`, `city()`, `url()`, `paragraph()` keep their names. `sentence(6)` is `fake.sentence()` (no count; 4 to 10 words). `numberBetween(a, b)` is `fake.number(a..=b)`. `words(2, true)` is `fake.words(2)` (a `String`). `randomFloat(7, a, b)` is `php::round(fake.float(a..=b), 7)`. `randomElement([..])` is `fake.pick(&[..]).to_string()` (`pick` returns `&T`; a list with `null` uses `Option<&str>` items). `unique()->slug(2)` is `fake.unique().slug()` (3 words), `unique()->safeEmail` is `fake.unique().email()` | NO EQUIVALENT for `jobTitle` (`CandidateFactory`) and `imageUrl` (`ContributorFactory`): write `fake.words(2)` and `fake.url()` with a PORT NOTE. No locale option. |
| `Hash::make` and the `hashed` cast | 3 calls, 2 files; `User` cast | `laravel::hash::make(&str).await?` (S:laravel-rust-core-0.1.3/src/hash/mod.rs:58) | D:hashing.md. It returns `PasswordHash`: the model field is `laravel::hash::PasswordHash` (verified.md 12.1) | bcrypt reads 72 bytes at most; `make` returns a 422 above that (hash/mod.rs:62). |
| ext-intl | One `IntlDateFormatter` in `RoznamaToday::hijriLabel`. No `NumberFormatter`, `Collator`, `Normalizer`, `Transliterator`, `grapheme_*` | **new** `icu_calendar` 2.4.0 plus a 12-name table (DECISIONS) | 3.5 | UNVERIFIED: ICU4X output against ICU 76.1. Golden in 3.5. |
| ext-mbstring | 90 calls: `mb_strlen` 37, `mb_substr` 27, `mb_strtolower` 22, `mb_strrpos` 3, `mb_strimwidth` 1 | std and `php::` | Rows in `php-to-rust.md` section 6: `s.chars().count()`, `php::mb_substr`, `s.to_lowercase()`. The one `mb_strimwidth($d, 0, 120, '…')` (`GovernorateDataService.php:951`) is `php::mb_strimwidth(&d, 120, "…")` | `mb_strrpos` counts characters, `str::rfind` counts bytes. `mb_strimwidth` counts a wide (CJK, emoji) character as 2. UNVERIFIED for wide characters; Arabic text is exact. `to_lowercase` matched `mb_strtolower` on a test set with final sigma, dotted I and capital sharp S. |
| ext-xml (SimpleXML, libxml) | `TransitKmlImportService::parseKml` (XPath with the KML namespace), `FeedService::parse` (RSS 2.0 and Atom). XML output is string concatenation | **new** `roxmltree` 0.21.2 | 3.4 | UNVERIFIED: not compiled. |
| ext-zip | `TransitKmlImportService::extractKmlFromKmz`, read only | **new** `zip` 9.9.0 | 3.4 | UNVERIFIED: not compiled. |
| ext-curl | `function_exists('curl_init')` guard; `CURLOPT_RESOLVE` pin and size-cap callback in `SafeRemoteImageFetcher`, `CardImages` | `laravel::http::client` with `configure_transport`; locked `ipnet` 2.12.3 | 3.3 | UNVERIFIED: `configure_transport` and `stream()` not probed. |
| ext-hash, openssl, random | `sha1` 13, `hash('sha256')` 5, `hash_hmac` 5, `hash_equals` 4, `md5` 3 plus 1 `md5_file`, `crc32` 2, `random_bytes` 3, `base64_encode` 3, `bin2hex` 1, `hash('xxh128')` 1 | locked `sha1` 0.11.0, `sha2` 0.11.3, `hmac` 0.13.0, `md-5` 0.11.0, `crc` 3.4.0, `subtle` 2.6.1, `hex` 0.4.3, `base64` 0.23.1, `getrandom` 0.4 | Section 4: `php::sha1_hex`, `sha256_hex`, `md5_hex`, `hmac_sha256_hex`, `crc32`, `hash_equals`. `md5_file` is `php::md5_hex(tokio::fs::read(path).await?)`. `random_bytes` and `base64_encode`: `php-to-rust.md` section 11. CSP nonce is `laravel::str::random(32)` (D:templates.md:506): PORT NOTE, no test reads its format | `xxh128` (`HandleInertiaRequests.php:87`, the once-prop key): DECISIONS says truncated SHA-256, `php::sha256_hex(..)[..12]` (`inertia.md`). No `xxhash-rust`. |
| `Str::uuid`, `random`, `ulid`, `slug` | uuid 19, random 10, slug 17, ulid 1 | `laravel::str::{uuid, random, ulid}` (S:laravel-rust-core-0.1.3/src/str/random.rs:23, 99, 142) | `laravel::str::uuid().to_string()`, `laravel::str::random(6).to_lowercase()`, `php::str_slug(&s)` | Never `s.slug()` alone: it keeps Arabic letters, PHP transliterates them (S:laravel-rust-core-0.1.3/src/str/case.rs:43). DECISIONS. |
| `strip_tags`, `html_entity_decode`, `htmlspecialchars` | `FeedService::clean`; `SitemapWriter`, `ImageSitemapWriter` (`ENT_XML1 \| ENT_QUOTES`) | **new** `html-escape` 0.3.1 and `php::strip_tags`, `php::xml_escape` | `html_escape::decode_html_entities(&s)` returns `Cow<str>` (X:html-escape-0.3.1/src/decode/html_entity/mod.rs:276) | Only `;`-terminated entities decode, as in PHP on the tested set. |
| PHP core helpers | `number_format` 6, `round` 69, `parse_url` 24, `filter_var` 11, `ctype_digit` 9, `http_build_query` 1, `inet_pton` 2 | locked `bigdecimal` 0.4.11, `url` 2.5.9, `ipnet`, std | `php::number_format(x, d, ".", ",")`; `php::round(x, n)`; `url::Url::parse`; `!s.is_empty() && s.bytes().all(\|b\| b.is_ascii_digit())`; `url::form_urlencoded::Serializer::new(String::new()).extend_pairs(..).finish()`; `inet_pton` plus CIDR math is `IpNet::contains` (3.3) | Section 5. `form_urlencoded` leaves `*` raw, PHP writes `%2A`. |
| `App\Support` helpers | `ArabicSearch`, `ArabicPersonName` (regex and strings), `SearchFold` (SQL, see `queries.md`), `JsonMap` (41 calls), `ClientHints` (headers, see `core.md`), `Images` (3.1) | locked `regex` 1.13.2; std | Section 7 for `ArabicSearch`; `json_map` in section 4 | Lookaround: section 5. |
| First-party and dev tools | sanctum, mcp, inertia, tinker, pail, pint, sail, pest, phpunit, mockery, collision | other appendices (`auth.md`, `mcp.md`, `inertia.md`, `testing.md`) | none | |
| ext-bcmath, iconv, gettext, Imagick | 0 uses | none | none | |

## 2. Cargo.toml changes

The coordinator applies them. `rust/Cargo.toml` already declares `base64`, `crc`, `getrandom`, `hex`, `hmac`, `indexmap`, `md-5`, `percent-encoding`, `regex`, `serde_urlencoded`, `sha1`, `sha2`, `subtle`, `thiserror`, `tokio`, `tracing`. The features follow DECISIONS "Services". `s3` and `opentelemetry` add `aws-sdk-s3`, `aws-smithy-http-client`, `opentelemetry*` and `tracing-opentelemetry` (S:laravel-rust-0.1.3/Cargo.toml `[features]`), so `Cargo.lock` changes.

```toml
[dependencies]
laravel-rust = { version = "0.1.3", features = ["database-mysql", "database-sqlite", "s3", "opentelemetry"] }
# "net" is on already through laravel-rust; naming it keeps tokio::net::lookup_host honest.
tokio = { version = "1", features = ["fs", "io-util", "macros", "net"] }

# Already in Cargo.lock. Declaring them makes them importable; no version moves.
bigdecimal = "0.4"         # 0.4.11
deunicode = "1"            # 1.6.2
ipnet = "2"                # 2.12.3
url = "2"                  # 2.5.9

# New to Cargo.lock.
html-escape = "0.3"        # 0.3.1
icu_calendar = "2.4"       # 2.4.0, default features: compiled_data adds icu_calendar_data 2.4
image = { version = "0.25", default-features = false, features = ["jpeg", "png", "webp", "gif"] } # 0.25.10
roxmltree = "0.21"         # 0.21.2
webp = { version = "0.3", default-features = false } # 0.3.1
zip = { version = "9", default-features = false, features = ["deflate-flate2-zlib-rs"] } # 9.9.0
```

| New crate | Why it earns its place |
|---|---|
| `image` | Decode, EXIF orientation, resize, JPEG encode. `default-features = false` drops `rayon` and unused formats (X:image-0.25.10/Cargo.toml `[features]`). |
| `webp` | The only lossy WebP encoder. Builds libwebp with the locked `cc` 1.12.0. Its default `img` feature is off: no second `image` (X:webp-0.3.1/Cargo.toml). |
| `roxmltree` | A namespace-aware tree for KML and feeds. No dependencies. Refuses a DTD by default (X:roxmltree-0.21.2/src/parse.rs:375). |
| `zip` | KMZ is a ZIP. `deflate-flate2-zlib-rs` is deflate without C code (it adds `flate2` 1.1 and `zlib-rs`). |
| `html-escape` | The HTML5 entity table, no dependencies. |
| `icu_calendar` | Holds the Umm al-Qura table. Other `icu_*` 2.4.0 crates are already locked. |

Dropped by DECISIONS: `sentry` and `tracing-subscriber` (OTLP instead), `xxhash-rust` (once-prop key is SHA-256). Hand-written code is smaller than a crate for the OAuth 1.0a header (3.2), `strip_tags`, `xml_escape` and `trim`.

## 3. API shapes

### 3.1 Images (GD and Intervention)

Run each whole pipeline in `laravel::task::spawn_blocking(move || ..)` with `Vec<u8>` in and out (D:tasks.md#blocking-work). It returns Tokio's `JoinHandle` (S:laravel-rust-core-0.1.3/src/task.rs:236), so a closure that returns a `Result` needs two `?`: `spawn_blocking(move || encode(bytes)).await??`. Any error type converts into `laravel::Error` with `?` (S:laravel-rust-core-0.1.3/src/error.rs:452).

| Intervention | Rust |
|---|---|
| `decodeBinary($b)` | `ImageReader::new(Cursor::new(bytes)).with_guessed_format()?.decode()?` |
| `->scaleDown(width: E, height: E)` | `if w > E \|\| h > E { img = img.resize(E, E, FilterType::Lanczos3) }`: `resize` keeps the ratio and also enlarges |
| `->cover(W, H)` | `img.resize_to_fill(W, H, FilterType::Lanczos3)` (X:image-0.25.10/src/images/dynimage.rs:943) |
| `->rotate(-90)` (`PlaceImageService::rotateClockwise`) | `img.rotate270()` (90 degrees counter-clockwise) plus `PORT NOTE: source looks wrong, Intervention 4 rotate(-90) turns counter-clockwise`. Intervention 4 documents `rotate` as clockwise and calls `imagerotate($img, $angle * -1)` (vendor/intervention/image/src/Drivers/Gd/Modifiers/RotateModifier.php:76-79); GD turns a positive angle counter-clockwise. The Pest test checks only the size. |
| `->orient()` | `img.apply_orientation(orientation)` (dynimage.rs:1161), with the orientation read from the decoder (`load` below) |
| `new WebpEncoder(quality: q)` | `encode_webp(&img, q as f32)` |
| `imagejpeg($c, null, q)` | `encode_jpeg(&img, q)` |

```rust
use std::io::Cursor;

use image::codecs::jpeg::JpegEncoder;
use image::imageops::{self, FilterType};
use image::{DynamicImage, ExtendedColorType, ImageDecoder, ImageFormat, ImageReader, Limits, Rgba, RgbaImage};

/// getimagesizefromstring(): header only. None when the bytes are not an image.
pub fn header(bytes: &[u8]) -> Option<(u32, u32, ImageFormat)> {
  let reader = ImageReader::new(Cursor::new(bytes)).with_guessed_format().ok()?;
  let format = reader.format()?;
  let (width, height) = reader.into_dimensions().ok()?;
  Some((width, height, format))
}

/// ImageSanitizer::load(): decode once, scale down, then apply the EXIF orientation.
pub fn load(bytes: &[u8], max_edge: u32) -> image::ImageResult<DynamicImage> {
  let mut reader = ImageReader::new(Cursor::new(bytes)).with_guessed_format()?;
  let mut limits = Limits::default(); // #[non_exhaustive]: assign fields, no struct literal
  limits.max_alloc = Some(256 * 1024 * 1024);
  reader.limits(limits);
  let mut decoder = reader.into_decoder()?;
  let orientation = decoder.orientation()?; // before from_decoder consumes the decoder
  let mut img = DynamicImage::from_decoder(decoder)?;
  if img.width() > max_edge || img.height() > max_edge {
    img = img.resize(max_edge, max_edge, FilterType::Lanczos3);
  }
  img.apply_orientation(orientation);
  Ok(img)
}

/// WebpEncoder(quality: $q). The image crate writes only lossless WebP, so lossy goes through libwebp.
pub fn encode_webp(img: &DynamicImage, quality: f32) -> laravel::Result<Vec<u8>> {
  let rgba = img.to_rgba8();
  let memory = webp::Encoder::from_rgba(rgba.as_raw(), rgba.width(), rgba.height())
    .encode_simple(false, quality)
    .map_err(|_| laravel::Error::msg("webp encode failed"))?;
  Ok(memory.to_vec()) // WebPMemory holds a raw pointer, so it is not Send: copy it out before any .await
}

/// imagejpeg($c, null, $q) after imagefill(white): blend onto white, then encode.
pub fn encode_jpeg(img: &DynamicImage, quality: u8) -> image::ImageResult<Vec<u8>> {
  let mut canvas = RgbaImage::from_pixel(img.width(), img.height(), Rgba([255, 255, 255, 255]));
  imageops::overlay(&mut canvas, &img.to_rgba8(), 0, 0);
  let rgb = DynamicImage::ImageRgba8(canvas).into_rgb8();
  let mut out = Vec::new();
  JpegEncoder::new_with_quality(&mut out, quality).encode(rgb.as_raw(), rgb.width(), rgb.height(), ExtendedColorType::Rgb8)?;
  Ok(out)
}
```

Sources: X:image-0.25.10/src/io/image_reader_type.rs:89-302, io/limits.rs:30-42, images/dynimage.rs:243, codecs/jpeg/encoder.rs:398, 479; X:webp-0.3.1/src/encoder.rs:50, 67.

`header()` also replaces the pixel-count and type checks in `SquareWebpImageService` and `SafeRemoteImageFetcher::isValidImageBytes`: require `width > 0 && height > 0`, compare `u64::from(w) * u64::from(h)` with `MAX_PIXELS`, and match `format` against `Jpeg | Png | WebP | Gif` before decoding. The `dimensions` rule of `AccountRules::avatar` has no framework twin (D:validation.md lists none): call `header()` in the handler.

### 3.2 OAuth 1.0a header for the X API

RFC 5849 with HMAC-SHA1, as league/oauth1-client builds it (vendor/league/oauth1-client/src/Server/Server.php:534-624, Signature/EncodesUrl.php:33-56). Call it once per request, because it signs the nonce and timestamp. UNVERIFIED: not compiled.

```rust
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use hmac::{Hmac, KeyInit, Mac};
use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, utf8_percent_encode};
use sha1::Sha1;

const RFC3986: &AsciiSet = &NON_ALPHANUMERIC.remove(b'-').remove(b'.').remove(b'_').remove(b'~');

/// rawurlencode()
fn enc(s: &str) -> String {
  utf8_percent_encode(s, RFC3986).to_string()
}

/// league/oauth1-client getHeaders() without body parameters: only the URL query is signed.
/// `consumer` and `token` are (key, secret) pairs. Header fields keep league's order.
pub fn authorization_header(consumer: (&str, &str), token: (&str, &str), method: &str, url: &url::Url) -> String {
  let mut params: Vec<(String, String)> = vec![
    ("oauth_consumer_key".into(), consumer.0.into()),
    ("oauth_nonce".into(), laravel::str::random(32)),
    ("oauth_signature_method".into(), "HMAC-SHA1".into()),
    ("oauth_timestamp".into(), laravel::now().timestamp().as_second().to_string()),
    ("oauth_version".into(), "1.0".into()),
    ("oauth_token".into(), token.0.into()),
  ];
  let query = url.query_pairs().map(|(k, v)| (k.into_owned(), v.into_owned()));
  let mut pairs: Vec<(String, String)> = query.chain(params.iter().cloned()).map(|(k, v)| (enc(&k), enc(&v))).collect();
  pairs.sort(); // by encoded name, then value (RFC 5849 section 3.4.1.3.2), not by the joined text
  let joined: Vec<_> = pairs.iter().map(|(k, v)| format!("{k}={v}")).collect();
  let mut base = url.clone();
  base.set_query(None);
  base.set_fragment(None);
  let message = format!("{}&{}&{}", method.to_uppercase(), enc(base.as_str()), enc(&joined.join("&")));
  let key = format!("{}&{}", enc(consumer.1), enc(token.1));
  let mut mac = <Hmac<Sha1> as KeyInit>::new_from_slice(key.as_bytes()).expect("HMAC accepts keys of any size");
  mac.update(message.as_bytes());
  params.push(("oauth_signature".into(), STANDARD.encode(mac.finalize().into_bytes())));
  let fields: Vec<_> = params.iter().map(|(k, v)| format!("{k}=\"{}\"", enc(v))).collect();
  format!("OAuth {}", fields.join(", "))
}
```

### 3.3 Safe remote fetch (SSRF)

DECISIONS makes `SafeRemoteImageFetcher` a `#[singleton]` struct: `pub struct SafeRemoteImageFetcher;` plus `#[singleton] async fn safe_remote_image_fetcher() -> laravel::Result<SafeRemoteImageFetcher>` (verified.md 14.1). Its methods call the private functions below. `TODO(port)`: the Pest test overrides the protected `resolveHostIps`; `testing.md` picks the seam.

`dns_get_record` and `gethostbynamel` become `tokio::net::lookup_host`. `CURLOPT_RESOLVE` becomes `resolve_to_addrs` (S:reqwest-0.13.5/src/async_impl/client.rs:2316), reached through `configure_transport`, which takes an `Fn` closure (S:laravel-rust-client-0.1.3/src/http/client/pending.rs:515). An IP-literal URL gets no pin (the Pest test asserts it). The curl `progress` callback becomes a byte count over `chunks()` of `.stream()` (pending.rs:627, stream.rs:114). Return `None` on any error, as PHP does. The CIDR list is the union of `BLOCKED_CIDRS` and the ranges PHP's `FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE` blocked in a golden run. It covers every address of `SafeRemoteImageFetcherTest`. UNVERIFIED: not compiled, and whether `client::fake()` runs the transport closure.

```rust
use std::net::{IpAddr, SocketAddr};
use std::sync::LazyLock;
use std::time::Duration;

use ipnet::IpNet;
use laravel::http::client::{self, reqwest};
use laravel::stream::TryStreamExt;
use laravel::time::ToSpan;

pub const MAX_BYTES: usize = 8 * 1024 * 1024;
#[rustfmt::skip]
const BLOCKED: [&str; 25] = [
  "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12", "192.0.0.0/24", "192.0.2.0/24",
  "192.168.0.0/16", "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "224.0.0.0/4", "240.0.0.0/4", "::/96", "::ffff:0:0/96",
  "64:ff9b::/96", "64:ff9b:1::/48", "100::/64", "2001::/32", "2001:db8::/32", "2002::/16", "fc00::/7", "fe80::/10", "ff00::/8",
];
static BLOCKED_NETS: LazyLock<Vec<IpNet>> = LazyLock::new(|| BLOCKED.iter().map(|cidr| cidr.parse().expect("valid CIDR")).collect());

fn is_public_ip(ip: IpAddr) -> bool {
  !BLOCKED_NETS.iter().any(|net| net.contains(&ip))
}

/// resolveHostIps(): an IP literal is its own answer; array_unique keeps the first of each address.
async fn resolve_host_ips(host: &str) -> Vec<IpAddr> {
  let host = host.trim_matches(|c| c == '[' || c == ']'); // trim($host, '[]'): lookup_host refuses "[::1]"
  if let Ok(ip) = host.parse::<IpAddr>() {
    return vec![ip];
  }
  let mut ips = Vec::new();
  if let Ok(addrs) = tokio::net::lookup_host((host, 443)).await {
    for addr in addrs {
      if !ips.contains(&addr.ip()) {
        ips.push(addr.ip());
      }
    }
  }
  ips
}

/// The request half of fetch(), after safeTarget() accepted the URL, its host and every address in `ips`.
async fn download(url: &str, host: &str, ips: &[IpAddr]) -> Option<Vec<u8>> {
  let addrs: Vec<SocketAddr> = ips.iter().map(|ip| SocketAddr::new(*ip, 443)).collect();
  let pin = host.parse::<IpAddr>().is_err().then(|| (host.to_owned(), addrs));
  let response = client::get(url)
    .user_agent("Mozilla/5.0 (compatible; SyrianZoneBot/1.0)")
    .timeout(8.seconds())
    .configure_transport(move |transport| {
      let transport = transport
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(3));
      match &pin {
        Some((name, addrs)) => transport.resolve_to_addrs(name, addrs),
        None => transport,
      }
    })
    .stream()
    .await
    .ok()?;
  if !response.successful() {
    return None;
  }
  let mut body = Vec::new();
  let mut chunks = response.chunks();
  while let Some(chunk) = chunks.try_next().await.ok()? {
    body.extend_from_slice(&chunk);
    if body.len() > MAX_BYTES {
      return None;
    }
  }
  // PHP: an empty body is refused, then isValidImageBytes() runs header() (3.1).
  (!body.is_empty()).then_some(body)
}
```

### 3.4 XML and ZIP

- `roxmltree::Document::parse(text)` refuses a DTD (X:roxmltree-0.21.2/src/parse.rs:375). Input must be a UTF-8 `&str`: `String::from_utf8(bytes)`. A feed with `<!DOCTYPE` parses in PHP and fails here: keep it refused, with a PORT NOTE.
- A plain `&str` in `has_tag_name("item")` matches the local name in any namespace. A pair `(NS, "entry")` matches one namespace (X:roxmltree-0.21.2/src/lib.rs:1023-1033). Atom uses `ATOM_NS`; RSS elements have none.
- `node.text()` on an element is only its first text child (lib.rs:1239). `attribute("href")` needs no namespace trick.
- SimpleXML `(string)$node`: `fn text(node: roxmltree::Node) -> String { node.children().filter_map(|c| c.text().filter(|_| c.is_text())).collect() }`.
- XPath `//k:Placemark//k:LineString/k:coordinates` with `const KML: &str = "http://www.opengis.net/kml/2.2";`: `doc.descendants().filter(|n| n.has_tag_name((KML, "Placemark")))`, then `pm.descendants().filter(|n| n.has_tag_name((KML, "coordinates")))`, then keep `c` when `c.parent().is_some_and(|p| p.has_tag_name((KML, "LineString")))`.

KMZ: `let mut archive = zip::ZipArchive::new(Cursor::new(bytes))?; for i in 0..archive.len() { let mut file = archive.by_index(i)?; .. }` (X:zip-9.9.0/src/read/zip_archive.rs:446, 514, 885). In 9.x `file.name()` returns `ZipResult<Cow<str>>` (src/read/zipfile.rs:97) and `file.size()` is the unpacked size (line 200). Check `size()` against `MAX_KML_BYTES`, then `use std::io::Read; (&mut file).take(MAX_KML_BYTES + 1).read_to_end(&mut buf)?` (`take` consumes its receiver, so borrow the file). Match the name with `name.to_lowercase().ends_with(".kml")` and return the first non-empty one, as PHP does.

Feeds (`FeedService::clean`): `php::strip_tags`, then `html_escape::decode_html_entities`, then collapse `\s+` to one space and `php::trim`.

Dates (`FeedService::timestamp`, `Carbon::parse($raw)->toIso8601String()`). DECISIONS: `published_at` prints in UTC. `php::parse_date` reads RFC 3339, `Y-m-d`, `Y-m-d H:i:s` and RFC 2822 (`php-to-rust.md` section 15, D6). A `Timestamp` prints `Z`, PHP printed `+00:00`, so format by hand.

```rust
fn timestamp(value: &str) -> Option<String> {
  let raw = php::trim(value);
  if raw.is_empty() {
    return None;
  }
  // TODO(port): Carbon::parse accepts more formats than php::parse_date; those give None here.
  let instant = php::parse_date(raw).ok()?;
  // PORT NOTE: printed in UTC (DECISIONS). Carbon kept the offset the feed wrote.
  Some(instant.strftime("%Y-%m-%dT%H:%M:%S+00:00").to_string())
}
```

`Timestamp::strftime` is jiff 1.0 (S:jiff-1.0.3/src/timestamp.rs:2183), re-exported as `laravel::time::Timestamp` (S:laravel-rust-core-0.1.3/src/time/mod.rs:4).

### 3.5 Hijri label

PHP formats the instant in `Asia/Damascus` with ICU's Umm al-Qura calendar, pattern `d MMMM y`, Latin digits, then appends ` هـ` (`RoznamaToday.php:59-84`). PHP returns `''` on any failure; so does this. UNVERIFIED: not compiled.

```rust
#[rustfmt::skip]
const HIJRI_MONTHS_AR: [&str; 12] = [
  "محرم", "صفر", "ربيع الأول", "ربيع الآخر", "جمادى الأولى", "جمادى الآخرة", "رجب", "شعبان", "رمضان", "شوال", "ذو القعدة", "ذو الحجة",
];

fn hijri_label(now: &laravel::time::ZonedDateTime, tz: &str) -> String {
  use icu_calendar::{Date, cal::Hijri};
  let Ok(local) = now.in_tz(tz) else { return String::new() };
  let day = local.date();
  let Ok(gregorian) = Date::try_new_gregorian(i32::from(day.year()), day.month() as u8, day.day() as u8) else {
    return String::new();
  };
  let hijri = gregorian.to_calendar(Hijri::new_umm_al_qura());
  let month = HIJRI_MONTHS_AR[usize::from(hijri.month().number() - 1)];
  format!("{} {} {} هـ", hijri.day_of_month().0, month, hijri.year().extended_year())
}
```

Sources: S:jiff-1.0.3/src/zoned.rs:677 (`in_tz`); X:icu_calendar-2.4.0/src/cal/gregorian.rs:139, cal/hijri.rs:455, date.rs:284-335, types.rs:310, 616, 783.

Golden from PHP (date at 12:00 Damascus time, then label): 2026-12-01 `21 جمادى الآخرة 1448`; 2026-12-30 `21 رجب 1448`; 2027-02-26 `19 رمضان 1448`; 2027-06-22 `17 محرم 1449`; 2027-11-14 `15 جمادى الآخرة 1449`. Add these as a test.

## 4. Shared helper module `rust/src/support/php.rs`

The coordinator writes this file once (DECISIONS "Shared files"). Nobody hand-rolls a copy. This block is the part that needs a crate; the helpers without one (`trim`, `truthy_str`, `to_int`, `mb_substr`, `mb_strimwidth`, `json_encode`, `parse_date` and the rest) follow `php-to-rust.md` section 2, and its section 13 holds the golden tests. It passed `rustfmt`; it has not been type-checked. `json_map` is `JsonMap::of`: an empty `Value::Object` already serializes as `{}`.

```rust
// PHP behaviors that std and the framework do not reproduce byte for byte.
use std::str::FromStr;

use bigdecimal::{BigDecimal, RoundingMode};
use hmac::{Hmac, KeyInit, Mac};
use laravel::str::Str;
use md5::Md5;
use sha1::Sha1;
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

const CRC32: crc::Crc<u32> = crc::Crc::<u32>::new(&crc::CRC_32_ISO_HDLC);

pub fn sha1_hex(s: impl AsRef<[u8]>) -> String {
  hex::encode(Sha1::digest(s))
}
pub fn sha256_hex(s: impl AsRef<[u8]>) -> String {
  hex::encode(Sha256::digest(s))
}
pub fn md5_hex(s: impl AsRef<[u8]>) -> String {
  hex::encode(Md5::digest(s))
}

/// hash_hmac('sha256', $message, $key). For app.key the key is the raw APP_KEY string, "base64:" included.
pub fn hmac_sha256_hex(key: &str, message: &str) -> String {
  let mut mac = <Hmac<Sha256> as KeyInit>::new_from_slice(key.as_bytes()).expect("HMAC accepts keys of any size");
  mac.update(message.as_bytes());
  hex::encode(mac.finalize().into_bytes())
}

/// hash_equals($known, $user): constant time. Slices of different length are unequal.
pub fn hash_equals(known: &str, user: &str) -> bool {
  bool::from(known.as_bytes().ct_eq(user.as_bytes()))
}

/// crc32(): an unsigned 32-bit value, as on 64-bit PHP.
pub fn crc32(s: &str) -> u32 {
  CRC32.checksum(s.as_bytes())
}

/// The shortest decimal text of `value`, rounded half away from zero, as PHP's round() and number_format() do.
fn round_text(value: f64, places: i64) -> String {
  BigDecimal::from_str(&value.to_string())
    .expect("finite float")
    .with_scale_round(places, RoundingMode::HalfUp)
    .to_plain_string()
}

/// round($value, $places). (x * 100.0).round() / 100.0 gives 0.28 for 0.285; PHP gives 0.29.
pub fn round(value: f64, places: i32) -> f64 {
  if !value.is_finite() {
    return value;
  }
  round_text(value, i64::from(places)).parse().expect("decimal text")
}

/// number_format($value, $decimals, $point, $sep). PHP's defaults are "." and ",".
pub fn number_format(value: f64, decimals: usize, point: &str, sep: &str) -> String {
  let rounded = round_text(value, decimals as i64);
  let (sign, digits) = rounded.strip_prefix('-').map_or(("", rounded.as_str()), |rest| ("-", rest));
  let (int, frac) = digits.split_once('.').map_or((digits, ""), |(int, frac)| (int, frac));
  let mut out = String::from(sign);
  for (i, c) in int.chars().enumerate() {
    if i > 0 && (int.len() - i) % 3 == 0 {
      out.push_str(sep);
    }
    out.push(c);
  }
  if !frac.is_empty() {
    out.push_str(point);
    out.push_str(frac);
  }
  out
}

/// strip_tags(): "<" before whitespace is text, and an unclosed tag swallows the rest.
pub fn strip_tags(s: &str) -> String {
  let (mut out, mut in_tag) = (String::with_capacity(s.len()), false);
  let mut chars = s.chars().peekable();
  while let Some(c) = chars.next() {
    if in_tag {
      in_tag = c != '>';
    } else if c == '<' && chars.peek().is_some_and(|next| !next.is_whitespace()) {
      in_tag = true;
    } else {
      out.push(c);
    }
  }
  out
}

/// htmlspecialchars($s, ENT_XML1 | ENT_QUOTES). "&" goes first, so "&amp;" becomes "&amp;amp;" as in PHP.
pub fn xml_escape(s: &str) -> String {
  s.replace('&', "&amp;")
    .replace('<', "&lt;")
    .replace('>', "&gt;")
    .replace('"', "&quot;")
    .replace('\'', "&apos;")
}

/// Str::ascii() for the Arabic block, as PHP's voku/portable-ascii spells it (golden). deunicode spells some letters
/// differently (for example ق), so Arabic goes through this table first.
pub fn ascii(s: &str) -> String {
  // One entry per letter, "letter=spelling"; an empty spelling drops the letter.
  const ARABIC: &str = "ء=aa آ=a أ=a ؤ=o إ=a ئ=y ا=a ب=b ة= ت=t ث=th ج=g ح=h خ=kh د=d ذ=th ر=r ز=z س=s ش=sh ص=s ض=d ط=t ظ=th ع=aa غ=gh \
    ف=f ق=k ك=k ل=l م=m ن=n ه=h و=o ى= ي=y ٱ= ـ= ٰ= ،=";
  let mut out = String::with_capacity(s.len());
  for c in s.chars() {
    match c {
      c if c.is_ascii() => out.push(c),
      '\u{064B}'..='\u{0652}' | '؟' => {}
      '٠'..='٩' => out.push(char::from(b'0' + (c as u32 - 0x0660) as u8)),
      _ => match ARABIC
        .split(' ')
        .filter_map(|entry| entry.split_once('='))
        .find(|(from, _)| from.starts_with(c))
      {
        Some((_, to)) => out.push_str(to),
        None => out.push_str(deunicode::deunicode_char(c).unwrap_or("")),
      },
    }
  }
  out
}

/// Str::slug($s): ASCII-fold first, as PHP does, then the framework slug (S:laravel-rust-core-0.1.3/src/str/mod.rs:289).
pub fn str_slug(s: &str) -> String {
  ascii(s).slug()
}

/// JsonMap::of(): a map is always a JSON object. A list becomes an object keyed by position.
pub fn json_map(value: serde_json::Value) -> serde_json::Value {
  match value {
    serde_json::Value::Array(items) => serde_json::Value::Object(items.into_iter().enumerate().map(|(i, v)| (i.to_string(), v)).collect()),
    other => other,
  }
}
```

## 5. Gotchas that break silently

| Trap | What happens | Do this |
|---|---|---|
| `str::trim` vs `trim()` | Rust strips NBSP, PHP does not (golden). `fold("\u{a0}x")` differs | `php::trim` (returns `&str`) |
| `\s` in `regex` vs PCRE `/u` | Same set except U+180E, which PCRE counts and Rust does not. Ignore it | none |
| PCRE `$`, classes without `/u` | DECISIONS: PCRE `$` also matches before a final `\n`; a class without `u` is ASCII | `$` is `\n?\z`; `\d` without `u` is `(?-u:\d)` |
| Lookaround | `regex` has no `(?=`, `(?!`, `(?<` and no backreferences. Sites: `ArabicPersonName.php:42` `(?=\s\|$)`, `UploadStaticMedia.php:56` `(?!\.)`, `CompassEditor.php:25` and `GuessWhoEditor.php:26` `(?!.*\.\.)`, `PollRules.php:91` `(?!\/\/)(?![A-Za-z]..:)`, `SiteSettingsRules.php:19, 25` `(?!/)` (validation rules, see `validation.md`). The two in `Support/ApiDocs` go with Scramble | Rewrite by hand as a consuming group or a second check, each with a PORT NOTE (DECISIONS). `(?!.*\.\.)` is `!s.contains("..")` before the match. `\z` works in Rust. |
| `array_filter` without callback | Drops `"0"` as well as `""` (`ArabicPersonName::tokens`) | `.filter(\|w\| !w.is_empty() && *w != "0")` |
| `slug()` | Keeps non-ASCII letters; `Str::slug` ASCII-folds first. Arabic differs from `deunicode` too: PHP gives `دمشق` as `dmshk`, `تحيا سوريا` as `thya-sorya` (golden) | `php::str_slug(&s)` (DECISIONS) |
| `number_format` (6), `round` (69) | PHP rounds the shortest decimal text half away from zero: 1.005 gives 1.01, 0.285 gives 0.29, 1.15 gives 1.2 (golden). `format!("{:.2}", 1.005)` gives 1.00. `Decimal::round` is half-even (S:laravel-rust-core-0.1.3/src/numeric.rs:185) | `php::number_format(x, d, ".", ",")` returns text; `php::round(x, n)` returns `f64`. Never use `number_format` for `round` |
| HMAC key | PHP keys with the raw `config('app.key')` string, `base64:` prefix included (DECISIONS) | `let config = laravel::config(); let key = config.app.key.as_deref().unwrap_or_default();`. Bind the config first (verified.md 0 trap 16). Never decode the key. (S:laravel-rust-core-0.1.3/src/config/app.rs:33-34) |
| `url::Url` vs `parse_url` | `Url::parse("//x.y/p")` fails; PHP gives host `x.y`. `host_str()` keeps `[]` on IPv6, like PHP. `FILTER_VALIDATE_URL` (golden): `ftp://x.y` ok, `mailto:a@b.c` ok, `javascript:alert(1)` no, `https://ex.com/ا` no, `http://exa mple.com` no | For a check, require `s.is_ascii()`, no whitespace, `Url::parse` ok, and a host when the scheme is `http` or `https` |
| Env names | Framework reads other names | `SENTRY_LARAVEL_DSN` and `SENTRY_TRACES_SAMPLE_RATE` become `OTEL_*` (section 1). `GOOGLE_REDIRECT_URL` is not renamed: `GOOGLE_REDIRECT_URI` stays unset (DECISIONS). `R2_*` stay; the app's `src/config/filesystems.rs` reads them into `S3Disk` |

## 6. Parity risks the tests cannot hide

| Behavior | PHP | Rust | Risk |
|---|---|---|---|
| Image bytes | GD resampler, libjpeg 4:2:0, libwebp via GD | Lanczos3, `image` JPEG encoder, libwebp via `webp` | Visual match, byte mismatch. Tests must assert type, size and decodability, not bytes. |
| Arabic transliteration | voku/portable-ascii table | `php::ascii` table for the Arabic block, `deunicode` for the rest | Letters outside the block (Persian `پ چ ژ ک گ ی` give `p ch zh k g y` in PHP) fall to `deunicode`. |
| Feed `published_at` | `Carbon::parse` takes almost any date text and keeps its offset | `php::parse_date`, printed in UTC (3.4, DECISIONS) | Another offset prints as the same instant in UTC. A format `parse_date` does not read yields `null`. |
| ETags, cache keys | `sha1(json_encode(..))` | `php::sha1_hex(php::json_encode(..))` | Equal only with `php::json_encode` and the same flags. `serde_json::to_string` does not escape `/` and non-ASCII; PHP does unless `JSON_UNESCAPED_UNICODE \| JSON_UNESCAPED_SLASHES` (`BootstrapController`, `PromisesPublicApiController`). A mismatch costs one cache miss. |

## 7. Worked example: `app/Support/ArabicSearch.php`

Target `rust/src/support/arabic_search.rs`. A class without state is a module of free functions (DECISIONS). Uses `regex` (locked) and `php::trim` (`php-to-rust.md` section 2). Shared golden cases live in `resources/data/search-fold.json`; the Rust test reads `concat!(env!("CARGO_MANIFEST_DIR"), "/../resources/data/search-fold.json")`.

```rust
// The one fold behind every Arabic text comparison: one spelling per letter, so "احمد" finds "أحمد".
use std::sync::LazyLock;

use regex::Regex;

use crate::support::php;

/// Latin transliteration letters, folded to the letter they stand for.
#[rustfmt::skip]
const LATIN: [(char, char); 11] = [
  ('ḥ', 'h'), ('ẖ', 'h'), ('ḫ', 'h'), ('ḩ', 'h'), ('ş', 's'), ('ṣ', 's'), ('ţ', 't'), ('ṭ', 't'), ('ā', 'a'), ('ū', 'u'), ('ī', 'i'),
];

static MARKS: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[\x{064B}-\x{065F}\x{0670}\x{0640}]").expect("valid regex"));
static DASHES: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[\-\x{2010}-\x{2015}]").expect("valid regex"));
static SPACES: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\s+").expect("valid regex"));

/// Fold `text` to its comparison form: lowercase, no diacritics or tatweel, one spelling per letter, Latin
/// transliteration without its diacritics, and single spaces. An empty or whitespace-only string folds to "".
pub fn fold(text: &str) -> String {
  // PORT NOTE: php::trim, because str::trim() also strips NBSP and PHP's trim() does not.
  let folded = php::trim(text).to_lowercase();
  if folded.is_empty() {
    return String::new();
  }

  // Arabic diacritics and tatweel carry no identity here.
  let folded = MARKS.replace_all(&folded, "");
  // The same letter typed with a different hamza, ta marbuta or alef maqsura.
  let folded: String = folded
    .chars()
    .map(|c| match c {
      'أ' | 'إ' | 'آ' | 'ٱ' => 'ا',
      'ة' => 'ه',
      'ى' | 'ئ' => 'ي',
      'ؤ' => 'و',
      other => other,
    })
    .collect();
  // Latin transliteration: the apostrophe and the dash are separators.
  let folded: String = folded.chars().filter(|&c| !matches!(c, '\'' | '`' | '\u{2019}' | '\u{2018}')).collect();
  let folded = DASHES.replace_all(&folded, " ");
  let folded: String = folded
    .chars()
    .map(|c| LATIN.iter().find(|(from, _)| *from == c).map_or(c, |(_, to)| *to))
    .collect();

  SPACES.replace_all(&folded, " ").into_owned()
}

// PORT STATUS
//   source:     app/Support/ArabicSearch.php (69 lines)
//   confidence: high
//   todos:      0
//   notes:      needs `regex = "1"` (declared) and crate::support::php::trim (php-to-rust.md section 2).
```

## 8. Decisions applied, and gaps

`DECISIONS.md` settled every open choice of this file: features (section 2), OTLP and no Sentry, Reverb publishing only, hand-written backups, frozen OpenAPI, one metrics gauge, `icu_calendar` for the Hijri label (3.5), feed dates in UTC (3.4), a SHA-256 once-prop key, `php::str_slug` and `php::ascii`, and `php.rs` written first by the coordinator. Each row above carries its consequence.

Gaps in Laravel Rust 0.1.3 that this app needs: image processing; a `dimensions` validation rule; OpenAPI generation; a backup package; a Prometheus client; XML, ZIP and intl helpers; `number_format`; a public HMAC or hash helper (`laravel_core::crypt::hmac` is `#[doc(hidden)]`, S:laravel-rust-core-0.1.3/src/crypt/mod.rs:1-2, and the facade does not re-export it); a public HTML escape (`laravel_core::html` is not re-exported by the facade).
