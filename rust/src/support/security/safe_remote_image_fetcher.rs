//! SSRF-hardened remote image fetcher for server-side logo/avatar/portrait ingestion.
//!
//! Enforces HTTPS-only URLs, resolves DNS and rejects every non-public IPv4 and
//! IPv6 address, pins the request to the addresses that passed the check (so a
//! second DNS answer cannot point the connection somewhere else), disables HTTP
//! redirects, bounds timeouts and body size, and validates the downloaded
//! payload's raster image header and pixel count.

use std::net::{IpAddr, SocketAddr};
use std::time::Duration;

use laravel::container::singleton;
use laravel::http::client::{self, reqwest};
use laravel::prelude::*;
use laravel::stream::TryStreamExt;

use crate::support::php;
use crate::support::validation::dimensions;

pub const MAX_BYTES: usize = 8 * 1024 * 1024;

pub const MAX_PIXELS: u64 = 24_000_000;

/// Special-purpose ranges that PHP's FILTER_FLAG_NO_PRIV_RANGE and
/// FILTER_FLAG_NO_RES_RANGE let through, and that are not safe to fetch:
/// shared/CGNAT space (also used by overlay networks such as Tailscale),
/// benchmarking, documentation, multicast, and the IPv6 forms that embed
/// or translate an IPv4 address (IPv4-compatible, NAT64, 6to4, Teredo).
const BLOCKED_CIDRS: [&str; 15] = [
  "100.64.0.0/10",
  "192.0.0.0/24",
  "192.0.2.0/24",
  "198.18.0.0/15",
  "198.51.100.0/24",
  "203.0.113.0/24",
  "224.0.0.0/4",
  "::/96",
  "64:ff9b::/96",
  "64:ff9b:1::/48",
  "100::/64",
  "2001::/32",
  "2001:db8::/32",
  "2002::/16",
  "ff00::/8",
];

// The values of the PHP constants, the index 2 of getimagesizefromstring().
const IMAGETYPE_GIF: i64 = 1;
const IMAGETYPE_JPEG: i64 = 2;
const IMAGETYPE_PNG: i64 = 3;
const IMAGETYPE_BMP: i64 = 6;
const IMAGETYPE_WEBP: i64 = 18;

const ALLOWED_TYPES: [i64; 4] = [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP, IMAGETYPE_GIF];

/// PORT NOTE: the PHP array `{url, host, port, ips, resolve}` of resolvePublicHttpTarget().
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PublicHttpTarget {
  pub url: String,
  pub host: String,
  pub port: u16,
  pub ips: Vec<String>,
  pub resolve: Option<String>,
}

/// PORT NOTE: the PHP array `{url, host, ips}` of safeTarget().
struct SafeTarget {
  url: String,
  host: String,
  ips: Vec<String>,
}

/// PORT NOTE: a `#[singleton]` struct because tests swap it (DECISIONS.md, Structure). The Pest test overrides the
/// protected `resolveHostIps` in an anonymous subclass. Rust has no subclass, so `resolved` holds the fixed DNS
/// answers of a test: `app.swap(SafeRemoteImageFetcher::resolving(["93.184.215.14"]))`. It is `None` in the app.
/// PHP `new SafeRemoteImageFetcher` is `SafeRemoteImageFetcher::default()`.
///
/// TODO(port): `resolving` fixes the DNS answers only. DirectoryToolsTest mocks `fetch` itself and returns
/// 'fake-png-bytes', which `is_valid_image_bytes` refuses. Its port must answer the request with a real image body
/// through `client::fake()`, or this struct needs a test constructor with a fixed `fetch` answer.
#[derive(Debug, Default)]
pub struct SafeRemoteImageFetcher {
  resolved: Option<Vec<String>>,
}

// TODO(port): a `#[singleton]` function without arguments and `app.swap` are not in verified.md. The framework's own
// test has the form (laravel-rust-0.1.3/tests/container_discovery.rs:57), and `swap` is at src/testing.rs:198.
#[singleton]
async fn safe_remote_image_fetcher() -> laravel::Result<SafeRemoteImageFetcher> {
  Ok(SafeRemoteImageFetcher::default())
}

impl SafeRemoteImageFetcher {
  /// A fetcher whose DNS answers are fixed by the test.
  pub fn resolving(ips: impl IntoIterator<Item = impl Into<String>>) -> Self {
    Self {
      resolved: Some(ips.into_iter().map(Into::into).collect()),
    }
  }

  /// Fetch a remote HTTPS image and return its validated raw bytes, or None if
  /// the URL is disallowed, unreachable, too large, or not a supported raster image.
  pub async fn fetch(&self, url: &str) -> Option<Vec<u8>> {
    // PORT NOTE: the `function_exists('curl_init')` guard is dropped. The client is always there.
    let target = self.safe_target(php::trim(url)).await?;

    // PORT NOTE: `safe_target` reads the host as PHP `parse_url` does, and the client reads the same text again with
    // the `url` crate (pending.rs:120), which reads `\` as `/`, drops a tab or a newline, decodes a percent escape
    // and writes a non-ASCII host as punycode. When the two hosts differ, the client connects to a name that nothing
    // checked or pinned. Guzzle and curl refused such a URL, and the PHP `catch (\Throwable)` made it null.
    let request_url = reqwest::Url::parse(&target.url).ok()?;
    let request_host = request_url.host_str()?.trim_matches(['[', ']']).to_owned();
    let same_host = match (request_host.parse::<IpAddr>(), target.host.parse::<IpAddr>()) {
      (Ok(request_ip), Ok(target_ip)) => request_ip == target_ip,
      _ => request_host == target.host.to_ascii_lowercase(),
    };
    if !same_host || request_url.port_or_known_default() != Some(443) {
      return None;
    }

    // Connect only to the addresses validated above. Without
    // this, the client resolves the host again and a rebinding DNS
    // server can answer with an internal address the second
    // time. The Host header and TLS SNI still use the name.
    // An IP-literal URL involves no DNS, so it needs no pin.
    let pin = if self.is_ip_literal(&target.host) {
      None
    } else {
      Some(self.resolve_entry(&target))
    };
    // TODO(port): reqwest looks the pin up by the host name that the connector gets (reqwest-0.13.5
    // dns/resolve.rs:150). Whether that name keeps the last dot of `example.com.` is not checked. If it does not,
    // the pin does not apply to such a host, and the client resolves it again.
    let host = request_host;

    // TODO(port): `configure_transport`, `stream()` and `chunks()` are not in verified.md. A request that a fake
    // answers builds no transport (pending.rs:515), so a test cannot see the pin or the redirect policy.
    let request = client::get(target.url.as_str())
      .timeout(8.seconds())
      .user_agent("Mozilla/5.0 (compatible; SyrianZoneBot/1.0)")
      .configure_transport(move |transport| {
        let transport = transport
          .connect_timeout(Duration::from_secs(3))
          .redirect(reqwest::redirect::Policy::none());

        match &pin {
          Some(addresses) => transport.resolve_to_addrs(&host, addresses),
          None => transport,
        }
      });

    // PORT NOTE: the curl `progress` callback that throws above MAX_BYTES is a byte count over the streamed body,
    // and its `$total` is the Content-Length header. While streaming, `timeout` limits each wait for the body, so
    // `task::timeout` keeps the PHP limit of 8 seconds for the whole download. Every failure is `None`, as the PHP
    // `catch (\Throwable)`.
    let download = async move {
      let response = request.stream().await.ok()?;

      if response
        .header("content-length")
        .and_then(|total| total.parse::<usize>().ok())
        .is_some_and(|total| total > MAX_BYTES)
      {
        return None;
      }

      if !response.successful() {
        return None;
      }

      let mut bytes: Vec<u8> = Vec::new();
      let mut chunks = response.chunks();
      while let Some(chunk) = chunks.try_next().await.ok()? {
        bytes.extend_from_slice(&chunk);
        if bytes.len() > MAX_BYTES {
          return None;
        }
      }

      Some(bytes)
    };
    let bytes = laravel::task::timeout(8.seconds(), download).await.ok().flatten()?;

    if bytes.is_empty() || bytes.len() > MAX_BYTES {
      return None;
    }

    if self.is_valid_image_bytes(&bytes) { Some(bytes) } else { None }
  }

  pub async fn is_safe_url(&self, url: &str) -> bool {
    self.safe_target(php::trim(url)).await.is_some()
  }

  /// Resolve an HTTP or HTTPS URL on standard ports (80/443) for server-side
  /// link checking, rejecting credentials, non-standard ports, and any
  /// non-public IPv4/IPv6 address.
  ///
  /// TODO(port): the caller (CheckAbroadLinks) must compare `host` with the host that `reqwest::Url::parse(url)`
  /// reads, as `fetch` does, before it pins `resolve` and sends the request. This function returns the PHP array
  /// unchanged, so it does not refuse a URL whose two hosts differ.
  pub async fn resolve_public_http_target(&self, url: &str) -> Option<PublicHttpTarget> {
    let url = php::trim(url);
    if url.is_empty() {
      return None;
    }

    let parts = php::parse_url(url)?;

    let scheme = parts.scheme.as_deref().unwrap_or("").to_ascii_lowercase();
    let host = parts.host.clone().unwrap_or_default();
    if !["http", "https"].contains(&scheme.as_str()) || host.is_empty() {
      return None;
    }

    if parts.user.is_some() || parts.pass.is_some() {
      return None;
    }

    let default_port: u16 = if scheme == "https" { 443 } else { 80 };
    let port = parts.port.unwrap_or(default_port);
    if port != default_port {
      return None;
    }

    let ips = self.resolve_host_ips(&host).await;
    if ips.is_empty() {
      return None;
    }

    for ip in &ips {
      if !self.is_public_ip(ip) {
        return None;
      }
    }

    let clean_host = host.trim_matches(['[', ']']).to_owned();
    let mut resolve = None;
    if !self.is_ip_literal(&clean_host) {
      let formatted: Vec<String> = ips
        .iter()
        .map(|ip| if ip.contains(':') { format!("[{ip}]") } else { ip.clone() })
        .collect();
      resolve = Some(format!("{clean_host}:{port}:{}", formatted.join(",")));
    }

    Some(PublicHttpTarget {
      url: url.to_owned(),
      host: clean_host,
      port,
      ips,
      resolve,
    })
  }

  /// The URL, its host and every address it resolves to, or None when the URL
  /// is not HTTPS on 443, carries credentials, or any address is not public.
  async fn safe_target(&self, url: &str) -> Option<SafeTarget> {
    if url.is_empty() {
      return None;
    }

    let parts = php::parse_url(url)?;

    let scheme = parts.scheme.as_deref().unwrap_or("").to_ascii_lowercase();
    let host = parts.host.clone().unwrap_or_default();
    if scheme != "https" || host.is_empty() {
      return None;
    }

    if parts.user.is_some() || parts.pass.is_some() {
      return None;
    }

    if parts.port.is_some_and(|port| port != 443) {
      return None;
    }

    let ips = self.resolve_host_ips(&host).await;
    if ips.is_empty() {
      return None;
    }

    for ip in &ips {
      if !self.is_public_ip(ip) {
        return None;
      }
    }

    Some(SafeTarget {
      url: url.to_owned(),
      host: host.trim_matches(['[', ']']).to_owned(),
      ips,
    })
  }

  /// PORT NOTE: `filter_var($host, FILTER_VALIDATE_IP)` is the parser of `std::net`. PHP 8.4.24 refuses a leading
  /// zero, a scope id, brackets and a short form such as `127.1`, and `std::net` documents the same. The two were
  /// not run against each other.
  fn is_ip_literal(&self, host: &str) -> bool {
    host.parse::<IpAddr>().is_ok()
  }

  /// The addresses that pin the host to its validated addresses, on port 443.
  ///
  /// PORT NOTE: PHP returns a CURLOPT_RESOLVE entry, the text "host:443:addr[,addr]" with IPv6 addresses in
  /// brackets. reqwest takes the same pin as socket addresses (`resolve_to_addrs`), and the host goes in apart.
  fn resolve_entry(&self, target: &SafeTarget) -> Vec<SocketAddr> {
    target
      .ips
      .iter()
      .filter_map(|ip| ip.parse::<IpAddr>().ok())
      .map(|ip| SocketAddr::new(ip, 443))
      .collect()
  }

  pub fn is_valid_image_bytes(&self, bytes: &[u8]) -> bool {
    let info = dimensions::image_size(bytes).zip(image_type(bytes));
    let Some(((width, height), kind)) = info else {
      return false;
    };
    if !ALLOWED_TYPES.contains(&kind) {
      return false;
    }

    width > 0 && height > 0 && (u64::from(width) * u64::from(height)) <= MAX_PIXELS
  }

  /// PORT NOTE: `dns_get_record(A | AAAA)` with its `gethostbynamel` fallback is one `lookup_host` call
  /// (getaddrinfo). It reads `/etc/hosts` first, which `dns_get_record` did not (PHP read it only in the
  /// `gethostbynamel` fallback, and that gave IPv4 only), and the order of the addresses is the system's, not
  /// "A records, then AAAA". Every address is checked and the pin is made from the same list, so a host from
  /// `/etc/hosts` passes only with public addresses.
  async fn resolve_host_ips(&self, host: &str) -> Vec<String> {
    if let Some(resolved) = &self.resolved {
      return resolved.clone();
    }

    let clean_host = host.trim_matches(['[', ']']);

    if clean_host.parse::<IpAddr>().is_ok() {
      return vec![clean_host.to_owned()];
    }

    let mut ips: Vec<String> = Vec::new();

    // TODO(port): `tokio::net::lookup_host` is not in verified.md. It needs the `net` feature of tokio, which
    // rust/Cargo.toml does not name. laravel-rust 0.1.3 and its client turn it on for the one tokio of the build.
    if let Ok(records) = tokio::net::lookup_host((clean_host, 443)).await {
      for record in records {
        let ip = record.ip().to_string();
        if !ips.contains(&ip) {
          ips.push(ip);
        }
      }
    }

    ips
  }

  fn is_public_ip(&self, ip: &str) -> bool {
    if !filter_no_priv_no_res_range(ip) {
      return false;
    }

    for cidr in BLOCKED_CIDRS {
      if in_cidr(ip, cidr) {
        return false;
      }
    }

    true
  }
}

/// `filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) !== false`.
///
/// PORT NOTE: no PHP source line, this is the C filter. The ranges are what PHP 8.4.24 refused in a scan of every
/// IPv4 /24 and of the IPv6 hextets: 0/8, 10/8, 127/8, 169.254/16, 172.16/12, 192.168/16, 240/4, `::`, `::1`,
/// fc00::/7, fe80::/10 and the IPv4-mapped ::ffff:0:0/96. PHP also refuses every IPv6 text with a dotted IPv4 tail
/// (`2606:4700::1.2.3.4`) under these flags, and passes the same address in hex.
fn filter_no_priv_no_res_range(ip: &str) -> bool {
  match ip.parse::<IpAddr>() {
    Ok(IpAddr::V4(address)) => {
      let [a, b, _, _] = address.octets();

      !(a == 0 || a == 10 || a == 127 || (a == 169 && b == 254) || (a == 172 && (16..=31).contains(&b)) || (a == 192 && b == 168) || a >= 240)
    }
    Ok(IpAddr::V6(address)) => {
      if ip.contains('.') {
        return false;
      }
      let segments = address.segments();
      let zeros = |count: usize| segments[..count].iter().all(|segment| *segment == 0);

      !((zeros(7) && segments[7] <= 1)
        || (zeros(5) && segments[5] == 0xffff)
        || (0xfc00..=0xfdff).contains(&segments[0])
        || (0xfe80..=0xfebf).contains(&segments[0]))
    }
    Err(_) => false,
  }
}

/// PHP `inet_pton($ip)`: 4 or 16 bytes, or None for PHP `false`.
fn inet_pton(ip: &str) -> Option<Vec<u8>> {
  match ip.parse::<IpAddr>().ok()? {
    IpAddr::V4(address) => Some(address.octets().to_vec()),
    IpAddr::V6(address) => Some(address.octets().to_vec()),
  }
}

/// The type that `getimagesizefromstring()` names for the formats that `dimensions::image_size` reads, by the same
/// magic bytes.
fn image_type(bytes: &[u8]) -> Option<i64> {
  if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
    return Some(IMAGETYPE_PNG);
  }
  if bytes.starts_with(b"\xFF\xD8\xFF") {
    return Some(IMAGETYPE_JPEG);
  }
  if bytes.starts_with(b"GIF") {
    return Some(IMAGETYPE_GIF);
  }
  if bytes.starts_with(b"BM") {
    return Some(IMAGETYPE_BMP);
  }
  if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP".as_slice()) {
    return Some(IMAGETYPE_WEBP);
  }

  None
}

fn in_cidr(ip: &str, cidr: &str) -> bool {
  let Some((network, prefix)) = cidr.split_once('/') else {
    return false;
  };

  let (Some(address), Some(range)) = (inet_pton(ip), inet_pton(network)) else {
    return false;
  };
  if address.len() != range.len() {
    return false;
  }

  let bits = usize::try_from(php::to_int(prefix)).unwrap_or(0);
  let whole_bytes = bits / 8;
  if address[..whole_bytes] != range[..whole_bytes] {
    return false;
  }

  let remainder = bits % 8;
  if remainder == 0 {
    return true;
  }

  let mask = (0xFF_u32 << (8 - remainder)) & 0xFF;

  (u32::from(address[whole_bytes]) & mask) == (u32::from(range[whole_bytes]) & mask)
}

// PORT STATUS
//   source:     app/Support/Security/SafeRemoteImageFetcher.php (338 lines)
//   confidence: medium
//   todos:      6
//   notes:      fetch, is_safe_url and resolve_public_http_target are async and return Option, never a Result; fetch refuses a URL whose host differs between php::parse_url and reqwest::Url (PHP: Guzzle threw); CheckAbroadLinks must do the same check; tokio `net` comes from the features of laravel-rust (add it to rust/Cargo.toml only if CI says so); the client forms (configure_transport, stream, chunks, task::timeout), reqwest::Url, the zero-argument #[singleton] fn and app.swap are from the framework source, not verified.md; the pin for a host with a last dot is not checked; the DirectoryToolsTest port needs client::fake() with a real image body
//   review:     5 fixed, 0 rejected
