use std::net::{IpAddr, SocketAddr};
use std::sync::LazyLock;
use std::time::Duration;

use indexmap::IndexMap;
use laravel::console::{Console, command};
use laravel::http::client::{self, reqwest};
use laravel::model::update;
use laravel::prelude::*;
use regex::Regex;

use crate::models::abroad_resource::AbroadResource;
use crate::support::php;
use crate::support::security::safe_remote_image_fetcher::SafeRemoteImageFetcher;

const BLOCKED: [i64; 4] = [401, 403, 429, 503];

const USER_AGENT: &str = "Mozilla/5.0 (compatible; SyrianZoneLinkCheck/1.0; +https://syrian.zone/abroad)";

/// Check that every link in the Syrians-abroad directory still answers
///
/// Opens every active resource of the Syrians-abroad directory and records
/// whether its link still answers. Scheduled monthly (console/schedule.rs).
///
/// - ok:      the page answered (2xx after redirects).
/// - blocked: the site refuses automated requests (401, 403, 429, 503: bot
///   walls such as Cloudflare). A person opens it in a browser.
/// - broken:      the site answered with an error (404, 410, 500, ...).
/// - unreachable: no answer at all (timeout, DNS, TLS). Some government sites
///   answer browsers but not this server; a person checks them.
///
/// It records, it never hides: a resource stays public until an editor acts on
/// the result in the admin queue.
#[command("abroad:check-links")]
pub async fn handle(
  /// Check only these resources
  // PORT NOTE: PHP `{--slug=*}` takes a bare `--slug` and reads `[null]`, so `whereIn('slug', [null])` matched no
  // resource. clap asks for a value and exits 2.
  #[arg(long)]
  slug: Vec<String>,
  console: &mut Console,
) -> laravel::Result<u8> {
  let mut query = AbroadResource::query()
    .filter(AbroadResource::scope_active())
    .scope(AbroadResource::scope_ordered);
  let slugs = slug;
  if !slugs.is_empty() {
    query = query.filter(AbroadResource::slug.is_in(slugs));
  }

  let mut counts: IndexMap<&str, i64> = IndexMap::from([("ok", 0), ("blocked", 0), ("broken", 0), ("unreachable", 0)]);

  for mut resource in query.get().await? {
    let (status, code) = check(&resource.url).await?;
    update!(resource {
      link_status: status,
      link_http_status: code,
      link_checked_at: laravel::now(),
    })
    .await?;

    if let Some(count) = counts.get_mut(status) {
      *count += 1;
    }
    if status != "ok" {
      console.line(format!(
        "{:<11} {} {}",
        status,
        code.map_or_else(|| "---".to_owned(), |code| code.to_string()),
        resource.url
      ));
    }
  }

  console.info(format!(
    "ok: {}, blocked: {}, broken: {}, unreachable: {}",
    counts["ok"], counts["blocked"], counts["broken"], counts["unreachable"],
  ));

  Ok(0)
}

/// Validate and pin each hop to public IPs only (no SSRF via private/reserved
/// addresses or redirects to internal services).
///
/// Returns one of 'ok', 'blocked', 'broken', 'unreachable', and the HTTP status or None.
async fn check(url: &str) -> laravel::Result<(&'static str, Option<i64>)> {
  let guard = laravel::resolve::<SafeRemoteImageFetcher>().await?;
  let mut current = url.to_owned();

  for hop in 0..=6 {
    let Some(target) = guard.resolve_public_http_target(&current).await else {
      return Ok(("unreachable", None));
    };

    // PORT NOTE: no PHP counterpart. `resolve_public_http_target` reads the host as PHP `parse_url` does, and the
    // client reads the same text again with the `url` crate, which can read another host (a `\`, a tab, a percent
    // escape). The client would then connect to a name that nothing checked or pinned, so such a URL is unreachable
    // here. This is the check of `SafeRemoteImageFetcher::fetch`, which that file asks of this caller. PHP sent
    // `target.url` as it was, and Guzzle and curl refused most of these URLs, not all of them.
    // TODO(port): a non-ASCII host is punycode for the `url` crate and raw text for `parse_url`, so it is unreachable
    // here. Whether PHP resolved such a host (`dns_get_record` on raw UTF-8) was not run. A host with a last dot and
    // an uppercase host read the same on both sides.
    let Ok(request_url) = reqwest::Url::parse(&target.url) else {
      return Ok(("unreachable", None));
    };
    let Some(request_host) = request_url.host_str().map(|host| host.trim_matches(['[', ']']).to_owned()) else {
      return Ok(("unreachable", None));
    };
    let same_host = match (request_host.parse::<IpAddr>(), target.host.parse::<IpAddr>()) {
      (Ok(request_ip), Ok(target_ip)) => request_ip == target_ip,
      // The `url` crate writes a numeric host (`16843009`, `0x01010101`) as its IPv4 address. PHP kept the text and
      // the resolver read it as that address, which `target.ips` then holds, checked as public.
      (Ok(request_ip), Err(_)) => target.ips.iter().any(|ip| ip.parse::<IpAddr>().is_ok_and(|ip| ip == request_ip)),
      _ => request_host == target.host.to_ascii_lowercase(),
    };
    if !same_host || request_url.port_or_known_default() != Some(target.port) {
      return Ok(("unreachable", None));
    }

    // PORT NOTE: PHP passes the CURLOPT_RESOLVE entry `target.resolve`, the text "host:port:addr[,addr]". reqwest
    // takes the same pin as socket addresses, built from `target.ips` and `target.port`, when `resolve` is set. The
    // `defined('CURLOPT_RESOLVE')` guard is dropped.
    // TODO(port): reqwest looks the pin up by the host name that the connector gets. Whether that name keeps the
    // last dot of `example.com.` is not checked (the same TODO as in safe_remote_image_fetcher.rs).
    let pin: Option<Vec<SocketAddr>> = target.resolve.as_ref().map(|_| {
      target
        .ips
        .iter()
        .filter_map(|ip| ip.parse::<IpAddr>().ok())
        .map(|ip| SocketAddr::new(ip, target.port))
        .collect()
    });
    let host = request_host;

    // TODO(port): `headers` and `configure_transport` are not in verified.md (client pending.rs:274, 515). A request
    // that a fake answers builds no transport, so a test cannot see the pin, the connect timeout or the redirect
    // policy. The client itself follows no redirect (no code for it in client pending.rs or service.rs), so a fake
    // 3xx answer reaches the loop below as it is. No CI run has shown that yet.
    let response = client::get(target.url.as_str())
      .headers([("User-Agent", USER_AGENT), ("Accept-Language", "ar,en;q=0.8")])
      .timeout(20.seconds())
      .configure_transport(move |transport| {
        let transport = transport
          .connect_timeout(Duration::from_secs(10))
          .redirect(reqwest::redirect::Policy::none());

        match &pin {
          Some(addresses) => transport.resolve_to_addrs(&host, addresses),
          None => transport,
        }
      })
      .await;
    let Ok(response) = response else {
      return Ok(("unreachable", None));
    };

    let code = i64::from(response.status().as_u16());

    if (300..400).contains(&code) && hop < 6 {
      // `response.header(..)` gives None for a value that is not visible ASCII, and only the first value. PHP read
      // `getHeaderLine`: the raw bytes of every value, joined with ", ".
      let location = response
        .headers()
        .get_all("location")
        .iter()
        .map(|value| String::from_utf8_lossy(value.as_bytes()).into_owned())
        .collect::<Vec<_>>()
        .join(", ");
      let location = php::trim(&location).to_owned();
      if location.is_empty() {
        return Ok(("broken", Some(code)));
      }
      let Some(next) = resolve_redirect_url(&target.url, &location) else {
        return Ok(("unreachable", None));
      };
      current = next;

      continue;
    }

    return Ok(if response.successful() {
      ("ok", Some(code))
    } else if BLOCKED.contains(&code) {
      ("blocked", Some(code))
    } else {
      ("broken", Some(code))
    });
  }

  Ok(("unreachable", None))
}

fn resolve_redirect_url(base_url: &str, location: &str) -> Option<String> {
  static ABSOLUTE: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/^https?:\/\//i"));
  if ABSOLUTE.is_match(location) {
    return Some(location.to_owned());
  }

  let base = php::parse_url(base_url)?;
  let scheme = base.scheme.filter(|scheme| php::truthy_str(scheme))?;
  let host = base.host.filter(|host| php::truthy_str(host))?;

  let origin = format!("{scheme}://{host}{}", base.port.map(|port| format!(":{port}")).unwrap_or_default());

  if location.starts_with("//") {
    return Some(format!("{scheme}:{location}"));
  }

  if location.starts_with('/') {
    return Some(format!("{origin}{location}"));
  }

  let base_path = base.path.unwrap_or_else(|| "/".to_owned());
  // `(int) strrpos(..) + 1`: a path without a slash gives `(int) false + 1`, which is 1.
  let length = base_path.rfind('/').unwrap_or(0) + 1;
  let dir = php::rtrim_chars(php::substr(&base_path, 0, Some(i64::try_from(length).unwrap_or(i64::MAX))), "/");

  Some(format!("{origin}{dir}/{location}"))
}

// PORT STATUS
//   source:     app/Console/Commands/CheckAbroadLinks.php (153 lines)
//   confidence: medium
//   todos:      3
//   notes:      check is async and returns laravel::Result<(&'static str, Option<i64>)> (the Err is only a failed resolve of the singleton); it calls the real SafeRemoteImageFetcher::resolve_public_http_target (async, Option<PublicHttpTarget>) through laravel::resolve, as PHP app(..) inside check, and adds the host comparison that the fetcher's TODO asks of this caller; update! on a `for mut` binding writes link_status from a &str into Option<String>, Option<i64> and laravel::now() into Option<Timestamp> (database model/write.rs FillValue impls) and sets updated_at as forceFill()->save() did; not from verified.md: .scope(fn) then .filter (as abroad_directory.rs:206), is_in(Vec<String>), client .headers([..]), configure_transport with connect_timeout, redirect Policy::none and resolve_to_addrs (as safe_remote_image_fetcher.rs), reqwest::Url, response.header, IndexMap index by &str; the Location is read from response.headers() (client response.rs:84, an http HeaderMap: get_all, HeaderValue::as_bytes), not from verified.md; a numeric IPv4 host passes the host check through target.ips; a bare --slug exits 2 where PHP matched no resource
//   review:     5 fixed, 0 rejected
