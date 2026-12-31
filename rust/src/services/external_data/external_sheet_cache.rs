//! The cache entries of the Google-Sheet-backed pages (/party, /sites).
//!
//! Each sheet is stored as a pair: the parsed rows under its key and the moment
//! they were fetched under `{key}_fetched_at`. Both share one TTL, so they are
//! read and written here as one thing, and the sitemap asks this module for the
//! fetch time instead of knowing the companion key.
//!
//! PORT NOTE: a module of free functions (the PHP class is static only). The cached rows are `serde_json::Value`
//! maps (foundation.md section 5), and `read` returns them as the `Value` the cache holds, as PHP `Cache::get` did.

use indexmap::IndexMap;
use laravel::cache;
use laravel::http::client;
use laravel::time::ToSpan;
use serde_json::Value;

use crate::support::php;

pub const PARTY: &str = "external_party_data";

pub const SITES: &str = "external_sites_data";

/// A failed or empty fetch is never cached, so this is only the happy path.
pub const TTL_SECONDS: i64 = 600;

/// The cached rows of one sheet and when they were fetched.
pub async fn read(sheet: &str) -> laravel::Result<(Option<Value>, Option<String>)> {
  Ok((cache::get::<Value>(sheet).await?, cache::get::<String>(&fetched_at_key(sheet)).await?))
}

/// Store one fetch result together with its timestamp. Returns the stored fetch time.
pub async fn write(sheet: &str, rows: &[Value]) -> laravel::Result<String> {
  let fetched_at = php::to_iso8601_string(&laravel::now());

  cache::put(sheet, rows, TTL_SECONDS.seconds()).await?;
  cache::put(&fetched_at_key(sheet), &fetched_at, TTL_SECONDS.seconds()).await?;

  Ok(fetched_at)
}

/// When the sheet was last fetched, or `None` when it is not cached.
pub async fn fetched_at(sheet: &str) -> laravel::Result<Option<String>> {
  cache::get::<String>(&fetched_at_key(sheet)).await
}

/// Fetch one CSV sheet, check its header row, and return its rows keyed by
/// header. Empty when anything failed (a non-2xx response, an unreachable
/// host, a header the sheet no longer carries, or a body with no row), so a
/// caller never caches an outage.
///
/// Both sheets share this body: the fetch, the retry budget and the CSV loop
/// must not exist twice, or a change to one silently leaves the other behind.
/// Each caller keeps only its own row to array mapping.
///
/// `required_headers` are the cells a usable sheet must carry. `lowercase_headers`: the party sheet arrives mixed-case
/// and is matched case-insensitively.
///
/// PORT NOTE: PHP's `$lowercaseHeaders = false` default has no Rust form, so the sites caller passes `false`.
pub async fn rows(sheet: &str, url: &str, required_headers: &[&str], lowercase_headers: bool) -> Vec<IndexMap<String, String>> {
  // PORT NOTE: `retry(2, ..)` makes two attempts in both stacks and turns a final non-2xx answer into an error, as
  // PHP threw a RequestException there, so a 4xx or 5xx takes the "fetch failed" branch in both. Rust also does so for
  // a final 3xx, which PHP logged in the HTTP branch below, and it honors a `Retry-After` header, which PHP ignored.
  // So the HTTP branch below never runs here (`retry` calls `ensure_successful`, client pending.rs:554). It stays as
  // the PHP line.
  let response = match client::get(url).timeout(8.seconds()).retry(2, 500.milliseconds()).await {
    Ok(response) => response,
    Err(e) => {
      tracing::warn!(error = %e, "External sheet {}: fetch failed", sheet);

      return Vec::new();
    }
  };

  if !response.successful() {
    tracing::warn!("External sheet {}: HTTP {}", sheet, response.status().as_u16());

    return Vec::new();
  }

  // PORT NOTE: PHP split the raw bytes. `text()` replaces invalid UTF-8 with U+FFFD. Google sends UTF-8.
  let body = response.text();
  let lines: Vec<&str> = php::trim(&body).split('\n').collect();
  if lines.len() < 2 {
    return Vec::new();
  }

  let headers: Vec<String> = php::str_getcsv(lines[0])
    .iter()
    .map(|header| {
      if lowercase_headers {
        php::trim(header).to_ascii_lowercase()
      } else {
        php::trim(header).to_owned()
      }
    })
    .collect();

  // A renamed column must fail loudly, not silently drop every row.
  for required in required_headers {
    if !headers.iter().any(|header| header.as_str() == *required) {
      tracing::warn!(headers = ?headers, "External sheet {} is missing a required header", sheet);

      return Vec::new();
    }
  }

  let mut rows = Vec::new();
  for line in &lines[1..] {
    if php::trim(line).is_empty() {
      continue;
    }

    let values = php::str_getcsv(line);
    let mut row = IndexMap::new();
    for (index, header) in headers.iter().enumerate() {
      if let Some(value) = values.get(index) {
        row.insert(header.clone(), value.clone());
      }
    }
    rows.push(row);
  }

  rows
}

fn fetched_at_key(sheet: &str) -> String {
  format!("{sheet}_fetched_at")
}

// PORT STATUS
//   source:     app/Services/ExternalData/ExternalSheetCache.php (133 lines)
//   confidence: high
//   todos:      0
//   notes:      a module of free functions; read() returns (Option<Value>, Option<String>), write() takes &[Value] rows and returns the fetch time (+00:00), rows() is async and infallible (PHP caught every exception) and returns Vec<IndexMap<String, String>> in header order; strtolower is to_ascii_lowercase; not from verified.md: .retry(2, 500.milliseconds()) (client pending.rs:549, services.md 5.1), response.text() (client response.rs:99), tracing::warn! with a ?field and positional format args (V14.8 has the % form), returning cache::get(..).await directly (the cache crate's Result is laravel::Result, cache.rs:24); response.text() also compiled in transit_kml_import_service.rs (pilot); the `!response.successful()` branch is dead after retry (PORT NOTE), kept as the PHP line
//   review:     0 fixed, 1 rejected
