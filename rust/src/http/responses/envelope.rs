//! The API's success envelope.
//!
//! ```text
//! { "data": <the resource the URL names>,
//!   "included": { <related records the client should refresh> },
//!   "meta": { <counts, pagination, filters> } }
//! ```
//!
//! `included` and `meta` appear only when they have something in them. Errors keep their own shape
//! (`{message, code, errors?}`).
//!
//! PORT NOTE: PHP `make($data, $status, $included, $meta)` took named arguments and built the response at once. Here
//! they are builder methods (`core.md` section 2), and the body is put together in `into_response`:
//! `Envelope::make($d, 201, meta: [..])` is `Envelope::make(d).status(201).meta(json!({ .. }))`.

use laravel::http::IntoStatusCode;
use laravel::pagination::Paginator;
use laravel::prelude::*;
use serde::Serialize;
use serde_json::{Map, Value, json};

/// PERF(port): each part goes through a `serde_json::Value` before the bytes. PHP encoded its array once.
#[must_use = "an envelope does nothing unless it's returned"]
pub struct Envelope {
  data: Value,
  status: StatusCode,
  included: Map<String, Value>,
  meta: Map<String, Value>,
  // PORT NOTE: `make` returns the envelope, not a `Result`. A value that does not serialize is kept here and the
  // response is a 500, as `response()->json()` threw in PHP.
  failure: Option<laravel::Error>,
}

impl Envelope {
  pub fn make(data: impl Serialize) -> Self {
    let mut envelope = Self {
      data: Value::Null,
      status: StatusCode::OK,
      included: Map::new(),
      meta: Map::new(),
      failure: None,
    };
    envelope.data = envelope.value(data);

    envelope
  }

  /// PHP `int $status = 200`. A number that is not a status panics here, as `with_status` does.
  #[track_caller]
  pub fn status(mut self, status: u16) -> Self {
    self.status = status.into_status_code();
    self
  }

  /// PHP `array<string, mixed> $included = []`.
  pub fn included(mut self, included: impl Serialize) -> Self {
    self.included = self.map(included);
    self
  }

  /// PHP `array<string, mixed> $meta = []`.
  ///
  /// PORT NOTE: PHP `make` assigned `$meta` once, and `paginated` passed `['pagination' => ..] + $meta`. Here every
  /// call merges with that `+`, so `paginated(..).meta(..)` keeps PHP's key order and winner: a key that is already
  /// set stays and the new keys follow it. A second `.meta(..)` does not replace the first, while `.included(..)`
  /// does. Call each once, as PHP passed each argument once.
  pub fn meta(mut self, meta: impl Serialize) -> Self {
    for (key, value) in self.map(meta) {
      self.meta.entry(key).or_insert(value);
    }
    self
  }

  /// A page of a list: the rows are `data` and the position is `meta.pagination` (not Laravel's top-level paginator
  /// keys). PHP `paginated($page, $included, $meta)`: chain `.included(..)` and `.meta(..)` after it.
  pub fn paginated<T: Serialize>(page: &Paginator<T>) -> Self {
    Self::make(page.items()).meta(json!({
      "pagination": {
        "current_page": page.current_page(),
        "last_page": page.last_page(),
        "per_page": page.per_page(),
        "total": page.total(),
      },
    }))
  }

  /// The status and the body bytes, PHP `getStatusCode()` and `getContent()`. `cached_json` hashes the bytes for the
  /// ETag.
  pub fn into_parts(self) -> laravel::Result<(StatusCode, Vec<u8>)> {
    let status = self.status;

    Ok((status, serde_json::to_vec(&self.body()?)?))
  }

  /// PHP `$body`: `data`, then `included` and `meta` when they are not `[]`.
  fn body(self) -> laravel::Result<Value> {
    if let Some(error) = self.failure {
      return Err(error);
    }

    let mut body = Map::new();
    body.insert("data".to_owned(), self.data);

    if !self.included.is_empty() {
      body.insert("included".to_owned(), Value::Object(self.included));
    }

    if !self.meta.is_empty() {
      body.insert("meta".to_owned(), Value::Object(self.meta));
    }

    Ok(Value::Object(body))
  }

  /// A PHP `array<string, mixed>`: a map. An empty list is PHP `[]` and adds nothing.
  ///
  /// PORT NOTE: PHP sent a non-empty list as it was and threw a `TypeError` on a value that is not an array. A `Map`
  /// cannot hold a list, so any value but a map or `[]` is a 500 here, never a key that goes missing without a word.
  /// Every PHP caller passes a string-keyed array.
  fn map(&mut self, value: impl Serialize) -> Map<String, Value> {
    match self.value(value) {
      Value::Object(map) => map,
      Value::Array(list) if list.is_empty() => Map::new(),
      _ => {
        // A value that did not serialize is already the failure.
        if self.failure.is_none() {
          self.failure = Some(laravel::Error::msg("Envelope included and meta take a map, PHP array<string, mixed>"));
        }
        Map::new()
      }
    }
  }

  fn value(&mut self, value: impl Serialize) -> Value {
    serde_json::to_value(value).unwrap_or_else(|error| {
      self.failure = Some(error.into());
      Value::Null
    })
  }
}

impl IntoResponse for Envelope {
  fn into_response(self) -> Response {
    let status = self.status;
    match self.body() {
      Ok(body) => Json(body).with_status(status),
      Err(error) => error.into_response(),
    }
  }
}

// PORT STATUS
//   source:     app/Http/Responses/Envelope.php (63 lines)
//   confidence: high
//   todos:      0
//   notes:      builder struct per core.md section 2; into_parts feeds cached_json; IntoStatusCode, Error::into_response are from framework source; a non-map included or meta is a 500
//   review:     4 fixed, 0 rejected
