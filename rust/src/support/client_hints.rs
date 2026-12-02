//! What the browser will render with, as far as the request can tell the server.
//!
//! The page is rendered twice: once on the server (SSR) and once in the browser when React hydrates it. Anything
//! that only the browser knows (the visitor's platform, the theme and font they picked, stored in localStorage) used
//! to be a fixed guess on the server, so the server HTML showed the guess (Ctrl K, the default theme swatch) and the
//! browser swapped in the real value right after hydration: a visible blink on every full page load.
//!
//! These are the facts the request does carry: the platform and whether it is a phone from the user agent (or its
//! client hints), and the theme and font from cookies that Lib/theme.ts, Lib/font.ts and the pre-paint script in
//! app.blade.php mirror from localStorage. The frontend uses them as the server snapshot of the hooks that read the
//! same values (Lib/clientHints.tsx), so SSR renders what the browser renders. The browser's own reading still wins
//! once hydrated; a hint that is wrong (no cookie yet, a spoofed user agent) costs the old blink and nothing more.
//!
//! PORT NOTE: `request.header(..)` is `None` for a value that is not visible ASCII, where PHP returned the bytes.
//! Such a value matched none of the tests below in PHP either, except `str_contains` on a user agent with a
//! non-ASCII byte next to `Macintosh` or `Mobi`.

use laravel::http::Request;
use serde::Serialize;
use serde_json::Value;

use crate::support::facts;
use crate::support::php;

/// PORT NOTE: the PHP `array{platform: 'mac'|'other', mobile: bool, theme: string, font: string, syrianIp: bool}`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct ClientHints {
  pub platform: &'static str,
  pub mobile: bool,
  pub theme: String,
  pub font: String,
  #[serde(rename = "syrianIp")]
  pub syrian_ip: bool,
}

/// PORT NOTE: returns `laravel::Result`, because `facts::themes` can fail where PHP threw.
pub fn from_request(request: &Request) -> laravel::Result<ClientHints> {
  let facts = facts::themes()?;
  let syrian_ip = is_syrian_ip(request);

  Ok(ClientHints {
    platform: if is_mac(request) { "mac" } else { "other" },
    mobile: is_mobile(request),
    theme: theme(request, facts),
    font: font(request, facts, syrian_ip),
    syrian_ip,
  })
}

/// The visitor's country is Syria, per the edge (Cloudflare) or proxy header.
/// Picks the default font cohort.
pub fn is_syrian_ip(request: &Request) -> bool {
  // PORT NOTE: PHP `$request->server('HTTP_CF_IPCOUNTRY')` is the `CF-IPCountry` header again: there is no server
  // array here, so the third read is the same header.
  let country = [
    request.header("cf-ipcountry"),
    request.header("x-country-code"),
    request.header("cf-ipcountry"),
  ]
  .into_iter()
  .flatten()
  .find(|country| php::truthy_str(country))
  .unwrap_or("");

  country.to_ascii_uppercase() == "SY"
}

/// Mirrors Lib/platform.ts, which tests `navigator.platform` for "Mac".
/// Chromium sends the platform as a client hint; every other browser has it
/// in the user agent. "Macintosh" rather than "Mac": an iPhone's user agent
/// says "like Mac OS X" but its `navigator.platform` is "iPhone", while an
/// iPad in desktop mode reports "Macintosh" and "MacIntel" alike.
pub fn is_mac(request: &Request) -> bool {
  let platform = request.header("sec-ch-ua-platform").unwrap_or("").trim_matches(['"', ' ', '\t']);
  if !platform.is_empty() {
    return platform.eq_ignore_ascii_case("macOS");
  }

  request.header("user-agent").unwrap_or("").contains("Macintosh")
}

/// A phone, the best guess the server has at a narrow viewport (Lib/useIsMobile).
/// Chromium says so in a client hint; elsewhere "Mobi" in the user agent is
/// the conventional test (tablets leave it out).
pub fn is_mobile(request: &Request) -> bool {
  let hint = php::trim(request.header("sec-ch-ua-mobile").unwrap_or(""));
  if !hint.is_empty() {
    return hint == "?1";
  }

  request.header("user-agent").unwrap_or("").contains("Mobi")
}

/// The stored theme preference (`system` or a registry id).
fn theme(request: &Request, facts: &Value) -> String {
  let system = php::value_to_string(&facts["theme"]["system"]);
  // PORT NOTE: `request.cookie` is an `Option<String>`, so `is_string` is `Some`. PHP could also see an array
  // cookie (`sz_theme[]=x`), which took the same early return.
  let Some(value) = request.cookie(&php::value_to_string(&facts["theme"]["cookie"])) else {
    return system;
  };

  let ids = values(&facts["themes"]).into_iter().map(|theme| &theme["id"]);

  if in_array(&value, ids) { value } else { system }
}

/// The stored font preference, or the visitor's cohort default.
fn font(request: &Request, facts: &Value, syrian_ip: bool) -> String {
  let defaults = &facts["font"]["defaults"];
  let value = request.cookie(&php::value_to_string(&facts["font"]["cookie"]));

  if let Some(value) = value
    && in_array(&value, values(defaults).into_iter())
  {
    return value;
  }

  php::value_to_string(if syrian_ip { &defaults["syrian"] } else { &defaults["other"] })
}

// ***** PHP array idioms over a decoded file (no PHP source) *****

/// What a PHP `foreach`, `array_map` or `array_values` visits: the items of a list, or the values of a map.
fn values(value: &Value) -> Vec<&Value> {
  match value {
    Value::Array(items) => items.iter().collect(),
    Value::Object(map) => map.values().collect(),
    _ => Vec::new(),
  }
}

/// PHP `in_array($needle, $haystack, true)` for a string needle: only a string item can be identical.
fn in_array<'a>(needle: &str, mut haystack: impl Iterator<Item = &'a Value>) -> bool {
  haystack.any(|item| item.as_str() == Some(needle))
}

// PORT STATUS
//   source:     app/Support/ClientHints.php (125 lines)
//   confidence: medium
//   todos:      0
//   notes:      from_request returns laravel::Result<ClientHints> (a Serialize struct, key syrianIp), so handle_inertia_requests writes client_hints::from_request(request)?; request.cookie is from the framework source, not verified.md; app.rs must replace EncryptCookies with EncryptCookies::except(["sz_theme", "sz_font"]) or both cookies read as None
