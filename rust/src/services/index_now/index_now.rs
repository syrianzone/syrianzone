//! Queues canonical public URLs in cache and submits them to IndexNow in batches.
//!
//! Active only when explicitly enabled, a key is configured, and the app is
//! running in production, so local/staging/test writes never ping search engines.

use std::collections::HashSet;
use std::sync::LazyLock;

use laravel::cache;
use laravel::http::client;
use laravel::prelude::*;
use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, percent_decode_str, percent_encode};
use regex::Regex;
use serde_json::{Value, json};

use crate::config::seo::Seo;
use crate::support::php;

pub const CACHE_KEY: &str = "indexnow:pending_urls";

const LOCK_KEY: &str = "indexnow:pending_urls:lock";

pub const MAX_BATCH_SIZE: usize = 10000;

const QUEUE_TTL_DAYS: i64 = 7;

/// PHP `rawurlencode`: every byte but letters, digits and `-_.~`.
const RAWURLENCODE: &AsciiSet = &NON_ALPHANUMERIC.remove(b'-').remove(b'.').remove(b'_').remove(b'~');

/// PORT NOTE: the PHP array `array{submitted: int, kept: int, batches: int}`, with its keys as fields in that order.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FlushResult {
  pub submitted: usize,
  pub kept: usize,
  pub batches: usize,
}

pub fn is_enabled() -> bool {
  let config = laravel::config();
  if !config.app.env.is_production() {
    return false;
  }

  if !config.section::<Seo>().indexnow_enabled {
    return false;
  }

  !key().is_empty()
}

pub fn key() -> String {
  let config = laravel::config();

  php::trim(config.section::<Seo>().indexnow_key.as_deref().unwrap_or_default()).to_owned()
}

/// Queue one or more paths or canonical URLs for the next flush.
///
/// PORT NOTE: PHP took `string|array` and cast it with `(array)`. Here it is one iterator, so a single path is
/// `[path]`.
pub async fn queue(paths: impl IntoIterator<Item = impl AsRef<str>>) -> laravel::Result<()> {
  if !is_enabled() {
    return Ok(());
  }

  let urls = normalize_many(paths);
  if urls.is_empty() {
    return Ok(());
  }

  with_lock(async move || {
    let existing = read_queue().await?;
    let merged = array_unique(existing.into_iter().chain(urls).collect());
    write_queue(&merged).await
  })
  .await
}

/// Current queued canonical URLs awaiting submission.
pub async fn pending() -> laravel::Result<Vec<String>> {
  read_queue().await
}

/// Submit queued URLs to IndexNow in chunks of up to 10,000.
///
/// URLs are kept in the queue on 5xx responses, 429 rate-limits, or
/// connection failures so the next scheduled run can retry them.
pub async fn flush() -> laravel::Result<FlushResult> {
  if !is_enabled() {
    return Ok(FlushResult {
      submitted: 0,
      kept: 0,
      batches: 0,
    });
  }

  let urls: Vec<String> = with_lock(async || {
    let queued = read_queue().await?;
    if !queued.is_empty() {
      cache::forget(CACHE_KEY).await?;
    }

    Ok::<_, laravel::Error>(queued)
  })
  .await?;

  if urls.is_empty() {
    return Ok(FlushResult {
      submitted: 0,
      kept: 0,
      batches: 0,
    });
  }

  let config = laravel::config();
  let endpoint = php::trim(&config.section::<Seo>().indexnow_endpoint).to_owned();
  let base_url = base_url();
  let host = canonical_host(&base_url);
  let key = key();

  if host.is_empty() || endpoint.is_empty() {
    requeue(&urls).await?;

    return Ok(FlushResult {
      submitted: 0,
      kept: urls.len(),
      batches: 0,
    });
  }

  let key_location = format!("{base_url}/{}.txt", php::rawurlencode(&key));

  let mut submitted = 0;
  let mut kept: Vec<String> = Vec::new();
  let mut batches = 0;
  let chunks: Vec<&[String]> = urls.chunks(MAX_BATCH_SIZE).collect();

  for (index, chunk) in chunks.iter().enumerate() {
    batches += 1;

    // PORT NOTE: the PHP `try` around the request is the `match` on its result. A 4xx or 5xx is `Ok`, as in PHP.
    let response = client::post(endpoint.as_str())
      .timeout(15.seconds())
      .accept_json()
      .json(json!({
        "host": host,
        "key": key,
        "keyLocation": key_location,
        "urlList": chunk,
      }))
      .await;

    match response {
      Ok(response) => {
        let status = response.status().as_u16();

        if response.successful() {
          submitted += chunk.len();
          tracing::info!(status = status, count = chunk.len(), "IndexNow batch submitted");

          continue;
        }

        if status == 429 || status >= 500 {
          tracing::warn!(status = status, count = chunk.len(), "IndexNow batch deferred for retry");

          for remaining_chunk in &chunks[index..] {
            kept.extend_from_slice(remaining_chunk);
          }

          break;
        }

        tracing::warn!(
          status = status,
          count = chunk.len(),
          body = %php::mb_substr(&response.text(), 0, Some(500)),
          "IndexNow batch rejected"
        );
      }
      // PHP `catch (ConnectionException $e)`. Any other client error propagates, as any other PHP exception did.
      Err(client::Error::Connection(e)) => {
        tracing::warn!(error = %e, count = chunk.len(), "IndexNow batch connection failed, keeping URLs");

        for remaining_chunk in &chunks[index..] {
          kept.extend_from_slice(remaining_chunk);
        }

        break;
      }
      Err(error) => return Err(error.into()),
    }
  }

  if !kept.is_empty() {
    requeue(&kept).await?;
  }

  Ok(FlushResult {
    submitted,
    kept: kept.len(),
    batches,
  })
}

/// Normalize a relative path or absolute URL into a canonical URL on the
/// configured SEO host, or null if blank/foreign.
pub fn canonical_url(path: &str) -> Option<String> {
  static SCHEME: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^https?://#i"));

  let trimmed = php::trim(path);
  if trimmed.is_empty() {
    return None;
  }

  let base_url = base_url();
  let canonical_host = canonical_host(&base_url).to_ascii_lowercase();

  if SCHEME.is_match(trimmed) {
    let parsed_host = php::parse_url(trimmed)
      .and_then(|parts| parts.host)
      .unwrap_or_default()
      .to_ascii_lowercase();
    if parsed_host.is_empty() || parsed_host != canonical_host {
      return None;
    }

    return Some(trimmed.to_owned());
  }

  let normalized_path = format!("/{}", trimmed.trim_start_matches('/'));
  if normalized_path == "/" {
    return Some(format!("{base_url}/"));
  }

  Some(format!("{base_url}{}", encode_path(&normalized_path)))
}

// PORT NOTE: PHP skipped an item that `is_string` refused. The item type is a string here.
fn normalize_many(paths: impl IntoIterator<Item = impl AsRef<str>>) -> Vec<String> {
  let mut normalized = Vec::new();

  for path in paths {
    let url = canonical_url(path.as_ref());
    if let Some(url) = url {
      normalized.push(url);
    }
  }

  array_unique(normalized)
}

fn base_url() -> String {
  let config = laravel::config();

  config.section::<Seo>().base_url.trim_end_matches('/').to_owned()
}

fn canonical_host(base_url: &str) -> String {
  let host = php::parse_url(base_url).and_then(|parts| parts.host).unwrap_or_default();
  let port = php::parse_url(base_url).and_then(|parts| parts.port);

  // PHP tested `$port` for truth, so a port 0 is no port.
  match port {
    Some(port) if port != 0 => format!("{host}:{port}"),
    _ => host,
  }
}

fn encode_path(path: &str) -> String {
  // PORT NOTE: `rawurldecode` can give bytes that are not UTF-8, and `rawurlencode` encodes them as they are. So the
  // segment stays bytes from the decode to the encode, in place of `php::rawurlencode`, which takes a `&str`.
  path
    .split('/')
    .map(|segment| percent_encode(&percent_decode_str(segment).collect::<Vec<u8>>(), RAWURLENCODE).to_string())
    .collect::<Vec<_>>()
    .join("/")
}

async fn requeue(urls: &[String]) -> laravel::Result<()> {
  if urls.is_empty() {
    return Ok(());
  }

  with_lock(async || {
    let existing = read_queue().await?;
    let merged = array_unique(urls.iter().cloned().chain(existing).collect());
    write_queue(&merged).await
  })
  .await
}

async fn read_queue() -> laravel::Result<Vec<String>> {
  let cached = cache::get::<Value>(CACHE_KEY).await?;
  // PORT NOTE: the cache holds JSON. A PHP array is a JSON list or a JSON object, and `is_array` took both. A missing
  // key is the `[]` default of the PHP call. A row that is not JSON at all is an error, as in PHP, where the warning of
  // a failed `unserialize` was an `ErrorException` (HandleExceptions::handleError).
  let cached: Vec<Value> = match cached {
    None => Vec::new(),
    Some(Value::Array(items)) => items,
    Some(Value::Object(items)) => items.into_values().collect(),
    Some(_) => return Ok(Vec::new()),
  };

  Ok(
    cached
      .into_iter()
      .filter_map(|item| match item {
        Value::String(item) if !item.is_empty() => Some(item),
        _ => None,
      })
      .collect(),
  )
}

async fn write_queue(urls: &[String]) -> laravel::Result<()> {
  if urls.is_empty() {
    cache::forget(CACHE_KEY).await?;

    return Ok(());
  }

  cache::put(CACHE_KEY, urls, QUEUE_TTL_DAYS.days()).await
}

// PORT NOTE: a lock timeout is a 423 error, not reported. PHP threw `LockTimeoutException` here and did not catch it
// either.
async fn with_lock<T, F, Fut>(callback: F) -> laravel::Result<T>
where
  F: FnOnce() -> Fut,
  Fut: Future<Output = laravel::Result<T>>,
{
  let lock = cache::lock(LOCK_KEY, 5.seconds())?;

  lock.block(5.seconds()).get(callback).await
}

/// PORT NOTE: PHP `array_values(array_unique($urls))`, written once for its three calls. The first of equal strings
/// stays, as in PHP.
fn array_unique(mut urls: Vec<String>) -> Vec<String> {
  let mut seen = HashSet::new();
  urls.retain(|url| seen.insert(url.clone()));

  urls
}

// PORT STATUS
//   source:     app/Services/IndexNow/IndexNow.php (319 lines)
//   confidence: high
//   todos:      0
//   notes:      a module of free functions (no constructor, no state, no test mocks it); queue takes `impl IntoIterator<Item = impl AsRef<str>>` for PHP string|array, so a caller with one path (CityObserver, PollObserver, PlacePhotoObserver) writes `[path]`; flush returns `FlushResult { submitted, kept, batches }`; every cache-touching function is async and returns laravel::Result; not in verified.md, each read in the 0.1.3 source: `cache::lock(..)?` (cache crate src/cache.rs:552), `.block(..).get(callback)` with `F: FnOnce() -> Fut` (src/cache/lock.rs:407), which takes the `async move ||` of queue that consumes `urls`, as laravel-rust tests/database.rs:1888 passes such a closure to the same bound of `db::after_commit` (core src/db/callbacks.rs:417); `cache::put(key, impl Serialize, ttl)` (src/cache.rs:399) with `QUEUE_TTL_DAYS.days()` (jiff ToSpan on i64, in the prelude); `client::post` (client crate src/http/client.rs:106), `.accept_json()`, `.json(impl Serialize)`, `.timeout(..)` (client/pending.rs:290, 375, 466), the await gives `Result<Response, client::Error>` (pending.rs:686), `client::Error::Connection(ConnectionError)` (client/error.rs:41), `response.text()` is a `Cow<str>` (client/response.rs:99); `AsciiSet::remove`, `percent_encode` (uppercase hex, as rawurlencode) and `percent_decode_str` from percent-encoding 2.3.2 of Cargo.lock
//   review:     2 fixed, 2 rejected
