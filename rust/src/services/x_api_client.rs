//! PORT NOTE: the class holds no state, so it is a module of free functions (services.md, "Class or module"): call
//! `crate::services::x_api_client::create_post(..)`, never `Inject<XApiClient>`. The four exception classes are the
//! one `XApiException` struct, built by the constructor of each subclass file
//! (src/exceptions/x_api_exception.rs). A caller tells them apart with `instance_of`.
//!
//! PORT NOTE: league/oauth1-client has no crate here (crates.md 3.2). `authorization_header` is its
//! `getHeaders()` by hand: OAuth 1.0a with HMAC-SHA1 and no body parameters. The nonce and the timestamp change on
//! every call, so a test checks the shape of the header, never its bytes.

use std::collections::BTreeMap;
use std::time::Duration;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use hmac::{Hmac, KeyInit, Mac};
use laravel::http::client::{self, Attachment, PendingRequest};
use laravel::prelude::*;
use percent_encoding::percent_decode_str;
use serde_json::{Value, json};
use sha1::Sha1;
use url::Url;

use crate::config::services::Services;
use crate::exceptions::{x_ambiguous_exception, x_configuration_exception, x_permanent_exception, x_transient_exception};
use crate::support::php;

/// PORT NOTE: PHP defaulted `$mediaIds` to `[]`. Rust has no default argument: a caller without media passes `&[]`.
pub async fn create_post(text: &str, media_ids: &[String]) -> laravel::Result<String> {
  if !is_configured() {
    return Err(x_configuration_exception::new("X automation credentials are incomplete", None).into());
  }

  // verify_expected_user() is not called here: it is an extra authenticated
  // request per post against a quota-limited API, and a transient failure
  // of the check would fail a post that would otherwise succeed. Each
  // caller that posts runs it once before posting.
  let mut body = json!({ "text": text });
  if !media_ids.is_empty() {
    body["media"] = json!({ "media_ids": media_ids });
  }

  let url = format!("{}/2/tweets", settings().x_tierlist_base_url.trim_end_matches('/'));
  let response = match request("POST", &url)?.post(&url).json(&body).await {
    Ok(response) => response,
    Err(client::Error::Connection(_)) => {
      return Err(x_ambiguous_exception::new("X create-post request ended without a response", None).into());
    }
    Err(error) => return Err(error.into()),
  };

  if response.status() == 201 {
    if let Some(post_id) = data_id(&response).filter(|post_id| !post_id.is_empty()) {
      return Ok(post_id);
    }

    return Err(x_ambiguous_exception::new("X API accepted the request without a post ID", Some(201)).into());
  }

  if response.status() == 429 {
    return Err(x_transient_exception::new("X API rate limited the post", Some(429)).into());
  }

  // 402 means the developer account is out of API credits or over its
  // usage cap. No post was created, so retrying is safe, and it starts
  // succeeding again the moment the allowance returns.
  if response.status() == 402 {
    return Err(x_transient_exception::new("X API is out of posting credits", Some(402)).into());
  }

  if response.server_error() {
    return Err(x_ambiguous_exception::new("X API returned an ambiguous server response", status(&response)).into());
  }

  Err(x_permanent_exception::new("X API rejected the post", status(&response)).into())
}

// Uploads one image and returns its media ID for create_post. Retrying an
// upload is harmless (no post exists yet), so connection failures and
// server errors are transient rather than ambiguous.
//
// PORT NOTE: PHP defaulted `$filename` to 'card.png'. Rust has no default argument: every caller passes it.
pub async fn upload_media(contents: Vec<u8>, filename: &str) -> laravel::Result<String> {
  if !is_configured() {
    return Err(x_configuration_exception::new("X automation credentials are incomplete", None).into());
  }

  let url = format!("{}/2/media/upload", settings().x_tierlist_base_url.trim_end_matches('/'));
  let connect_timeout = settings().x_tierlist_connect_timeout;
  // TODO(port): `attach` with `form` (a multipart body with one file and one field) and `configure_transport` for
  // `connectTimeout` are not in verified.md (client pending.rs:389, 446, 515).
  let sent = client::post(&url)
    .accept_json()
    .configure_transport(move |transport| transport.connect_timeout(Duration::from_secs(connect_timeout)))
    .timeout(30.seconds())
    .header("Authorization", authorization_header("POST", &url)?)
    .attach("media", Attachment::from_data(contents, filename))
    .form([("media_category", "tweet_image")])
    .await;
  let response = match sent {
    Ok(response) => response,
    Err(client::Error::Connection(_)) => {
      return Err(x_transient_exception::new("X media upload ended without a response", None).into());
    }
    Err(error) => return Err(error.into()),
  };

  if response.successful() {
    if let Some(media_id) = data_id(&response).filter(|media_id| !media_id.is_empty()) {
      return Ok(media_id);
    }

    return Err(x_ambiguous_exception::new("X API accepted the upload without a media ID", status(&response)).into());
  }

  if response.status() == 429 || response.status() == 402 || response.server_error() {
    return Err(x_transient_exception::new("X media upload is temporarily unavailable", status(&response)).into());
  }

  Err(x_permanent_exception::new("X API rejected the media upload", status(&response)).into())
}

pub fn is_configured() -> bool {
  settings().x_tierlist_enabled && has_credentials()
}

pub fn has_credentials() -> bool {
  let services = settings();
  for value in [
    &services.x_tierlist_api_key,
    &services.x_tierlist_api_secret,
    &services.x_tierlist_access_token,
    &services.x_tierlist_access_token_secret,
    &services.x_tierlist_expected_user_id,
  ] {
    if value.as_deref().is_none_or(|value| php::trim(value).is_empty()) {
      return false;
    }
  }

  true
}

pub async fn verify_expected_user() -> laravel::Result<String> {
  if !has_credentials() {
    return Err(x_configuration_exception::new("X credentials are incomplete", None).into());
  }

  let url = format!("{}/2/users/me", settings().x_tierlist_base_url.trim_end_matches('/'));

  let response = match request("GET", &url)?.get(&url).await {
    Ok(response) => response,
    Err(client::Error::Connection(_)) => {
      return Err(x_transient_exception::new("X account verification ended without a response", None).into());
    }
    Err(error) => return Err(error.into()),
  };

  if response.status() == 429 || response.server_error() {
    return Err(x_transient_exception::new("X account verification is temporarily unavailable", status(&response)).into());
  }

  if !response.successful() {
    return Err(x_permanent_exception::new("X API rejected account verification", status(&response)).into());
  }

  let actual_user_id = data_id(&response);
  let expected_user_id = settings().x_tierlist_expected_user_id.unwrap_or_default();
  let Some(actual_user_id) = actual_user_id.filter(|actual_user_id| php::hash_equals(&expected_user_id, actual_user_id)) else {
    return Err(x_permanent_exception::new("X credentials belong to an unexpected account", status(&response)).into());
  };

  Ok(actual_user_id)
}

/// PORT NOTE: a template request without a URL, as PHP's `PendingRequest` was until `post($url)` or `get($url)`
/// started it (client pending.rs:190, 200). `asJson()` is the `Content-Type` header here and the `.json(..)` body
/// of the POST, which replaces the header with the same value.
// TODO(port): `PendingRequest::new()` as a template, `configure_transport` on it, and the call sites
// `.post(&url).json(&body)` in `create_post` and `.get(&url)` in `verify_expected_user` are from the client source
// (pending.rs:61, 190, 200, 375, 515), not from verified.md. Check with `client::fake()` that both requests carry
// `Authorization`, `Accept` and `Content-Type: application/json`, and that the POST body is the JSON.
fn request(method: &str, url: &str) -> laravel::Result<PendingRequest> {
  let services = settings();
  let connect_timeout = services.x_tierlist_connect_timeout;

  Ok(
    PendingRequest::new()
      .accept_json()
      .header("Content-Type", "application/json")
      .configure_transport(move |transport| transport.connect_timeout(Duration::from_secs(connect_timeout)))
      .timeout(services.x_tierlist_timeout.seconds())
      .header("Authorization", authorization_header(method, url)?),
  )
}

/// `(new X([..]))->getHeaders($token, $method, $url)['Authorization']`: league's `protocolHeader` and
/// `normalizeProtocolParameters`, the parameters in league's order.
fn authorization_header(method: &str, url: &str) -> laravel::Result<String> {
  let services = settings();
  let consumer_key = services.x_tierlist_api_key.as_deref().unwrap_or_default();
  let consumer_secret = services.x_tierlist_api_secret.as_deref().unwrap_or_default();
  let token = services.x_tierlist_access_token.as_deref().unwrap_or_default();
  let token_secret = services.x_tierlist_access_token_secret.as_deref().unwrap_or_default();
  // `getHeaders` upper-cases the method.
  let method = method.to_uppercase();

  // PORT NOTE: the nonce is 32 letters and digits, as league's `nonce()`. The timestamp is the application clock,
  // which a test can freeze; PHP read the system clock.
  let mut parameters: Vec<(&str, String)> = vec![
    ("oauth_consumer_key", consumer_key.to_owned()),
    ("oauth_nonce", laravel::str::random(32)),
    ("oauth_signature_method", "HMAC-SHA1".to_owned()),
    ("oauth_timestamp", laravel::now().timestamp().as_second().to_string()),
    ("oauth_version", "1.0".to_owned()),
    ("oauth_token", token.to_owned()),
  ];
  let signature = sign(url, &parameters, &method, consumer_secret, token_secret)?;
  parameters.push(("oauth_signature", signature));

  let fields: Vec<String> = parameters
    .iter()
    .map(|(key, value)| format!("{}=\"{}\"", php::rawurlencode(key), php::rawurlencode(value)))
    .collect();

  Ok(format!("OAuth {}", fields.join(", ")))
}

/// `HmacSha1Signature::sign($uri, $parameters, $method)`: the base string of `EncodesUrl::baseString`, signed with
/// `rawurlencode($consumerSecret).'&'.rawurlencode($tokenSecret)`.
///
/// PORT NOTE: the query of the URL is read with `query_pairs`, where PHP used `parse_str`, which also renames keys
/// with dots or brackets. No URL of this client has a query.
fn sign(uri: &str, parameters: &[(&str, String)], method: &str, consumer_secret: &str, token_secret: &str) -> laravel::Result<String> {
  let url = Url::parse(uri)?;
  // `Uri::fromParts` of the scheme, the host, the port and the path. `port()` is `None` for the default port, which
  // Guzzle also leaves out.
  let port = url.port().map(|port| format!(":{port}")).unwrap_or_default();
  let scheme_host_path = format!("{}://{}{port}{}", url.scheme(), url.host_str().unwrap_or_default(), url.path());

  // `array_merge($query, $parameters)`, `normalizeArray` and `ksort`: every key and value encoded, sorted by the
  // encoded key, and a parameter replaces a query key of the same name.
  let mut data: BTreeMap<String, String> = BTreeMap::new();
  for (key, value) in url.query_pairs() {
    data.insert(normalize(&key), normalize(&value));
  }
  for (key, value) in parameters {
    data.insert(normalize(key), normalize(value));
  }

  // `queryStringFromData`: each `key=value` encoded once more, joined with an encoded `&`.
  let query: Vec<String> = data.iter().map(|(key, value)| php::rawurlencode(&format!("{key}={value}"))).collect();
  let base_string = format!(
    "{}&{}&{}",
    php::rawurlencode(method),
    php::rawurlencode(&scheme_host_path),
    query.join("%26")
  );

  let key = format!("{}&{}", php::rawurlencode(consumer_secret), php::rawurlencode(token_secret));
  let mut mac = Hmac::<Sha1>::new_from_slice(key.as_bytes()).expect("HMAC accepts keys of any length");
  mac.update(base_string.as_bytes());

  Ok(STANDARD.encode(mac.finalize().into_bytes()))
}

// ***** config and response reads (no PHP source) *****

/// `config('services.x_tierlist')`. PHP read each key when it was used, so a test that changed the config saw it.
fn settings() -> Services {
  let config = laravel::config();
  config.section::<Services>().clone()
}

/// `$response->json('data.id')` when it is a string. PHP read `null` from a body that is not JSON.
fn data_id(response: &client::Response) -> Option<String> {
  let json = response.json::<Value>().ok()?;

  json.pointer("/data/id").and_then(Value::as_str).map(str::to_owned)
}

/// `$response->status()` as the `statusCode` of an exception.
fn status(response: &client::Response) -> Option<i64> {
  Some(i64::from(response.status().as_u16()))
}

/// `rawurlencode(rawurldecode($value))` of league's `normalizeArray`.
fn normalize(value: &str) -> String {
  php::rawurlencode(&percent_decode_str(value).decode_utf8_lossy())
}

// PORT STATUS
//   source:     app/Services/XApiClient.php (174 lines)
//   confidence: medium
//   todos:      2
//   notes:      module of free fns: create_post(&str, &[String]) -> laravel::Result<String>, upload_media(Vec<u8>, &str) -> laravel::Result<String>, verify_expected_user() -> laravel::Result<String> (all async), is_configured() and has_credentials() -> bool (sync); errors are XApiException built by the subclass constructors (x_*_exception::new(message, Option<i64>)) and converted with .into(); PHP catch (ConnectionException) is Err(client::Error::Connection(_)), which also holds timeouts (client error.rs); the OAuth 1.0a header is hand-written over the hmac, sha1, base64, percent-encoding and url crates of Cargo.toml (crates.md 3.2); config is the Services section of config/services.rs, cloned on each read; TODOs: the request() template with its two call sites, and attach with form in upload_media; also not from verified.md: response.status() == u16, server_error(), Option::is_none_or, Url::parse with `?`
//   review:     1 fixed, 0 rejected
