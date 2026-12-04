//! The latest items of an allowlisted RSS 2.0 or Atom feed.
//!
//! PORT NOTE: the class has no constructor parameter and no property, so it is a module of free functions
//! (DECISIONS.md, Structure). `$feeds->latest($source)` is `feed_service::latest(&source).await`.

use std::sync::LazyLock;

use laravel::cache;
use laravel::http::client;
use laravel::time::ToSpan;
use regex::Regex;
use roxmltree::{Document, Node, ParsingOptions};
use serde_json::{Value, json};

use crate::exceptions::upstream_unavailable::UpstreamUnavailable;
use crate::support::php;

// Server-side RSS/Atom proxy, same shape as WeatherController and for the same
// reason: a browser cannot fetch a third-party feed cross-origin, and none of
// these publishers send CORS headers.
//
// The url is never accepted from the client. An open proxy would mean SSRF
// hardening, redirect handling, and an unbounded cache keyspace; a fixed
// allowlist gets all three for free.
//
// PORT NOTE: the PHP map `key => [url, label]` is a slice of pairs in the same order. FeedRules reads the keys.
pub const SOURCES: &[(&str, [&str; 2])] = &[
  ("jard", ["https://news.jard.chat/rss", "موجز أخبار سوريا"]),
  ("sana", ["https://sana.sy/feed/", "سانا"]),
  ("halab-today", ["https://halabtodaytv.net/feed", "حلب اليوم"]),
  ("syrian-observer", ["https://syrianobserver.com/feed", "ذا سيريان أوبزرفر"]),
];

const TTL: i64 = 600;

const MAX_ITEMS: usize = 15;

// A feed page is tens of kilobytes. Anything past this is either broken or
// hostile, and we refuse to hand it to the xml parser.
const MAX_BYTES: usize = 2 * 1024 * 1024;

const ATOM_NS: &str = "http://www.w3.org/2005/Atom";

static SPACES: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/\s+/u"));

/// The latest items of one allowlisted feed, normalized from RSS 2.0 or
/// Atom and cached for ten minutes.
///
/// `source` is a key of `SOURCES`. The payload is `{source, title, items}`, each item `{title, link, published_at}`
/// with `link` and `published_at` a string or null.
///
/// Returns `UpstreamUnavailable` when the feed fails, is oversized or is not
/// usable xml (never cached).
///
/// PORT NOTE: the PHP array is a `serde_json::Value`, the shape that the cache holds (foundation.md section 5).
/// PORT NOTE: PHP `new UpstreamUnavailable('feed', previous: $e)` loses `previous` (upstream_unavailable.rs).
pub async fn latest(source: &str) -> laravel::Result<Value> {
  let key = format!("feed:v2:{source}");
  let cached = cache::get::<Value>(&key).await?;
  if let Some(cached) = cached.filter(|cached| cached.is_array() || cached.is_object()) {
    return Ok(cached);
  }

  // PORT NOTE: PHP raised "Undefined array key" (an ErrorException, a 500) for a key outside SOURCES. The handler
  // validated the key, so no request reaches this.
  let Some(&(_, [url, label])) = SOURCES.iter().find(|(name, _)| *name == source) else {
    return Err(laravel::Error::msg(format!("Undefined array key \"{source}\"")));
  };

  let response = match client::get(url)
    .timeout(5.seconds())
    .header("Accept", "application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.8")
    .await
  {
    Ok(response) => response,
    Err(_) => {
      return Err(UpstreamUnavailable { message: "feed".to_owned() }.into());
    }
  };

  let body: &[u8] = if response.successful() { &response.bytes()[..] } else { b"" };
  if body.is_empty() || body.len() > MAX_BYTES {
    return Err(UpstreamUnavailable { message: "feed".to_owned() }.into());
  }

  let Some(payload) = parse(source, label, body) else {
    return Err(UpstreamUnavailable { message: "feed".to_owned() }.into());
  };

  cache::put(&key, &payload, TTL.seconds()).await?;

  Ok(payload)
}

/// Normalize RSS 2.0 or Atom into one shape. Returns `None` if the body is not
/// usable xml, which the caller turns into a 502.
fn parse(source: &str, label: &str, body: &[u8]) -> Option<Value> {
  // PORT NOTE: `libxml_use_internal_errors` and `libxml_clear_errors` have no counterpart: roxmltree returns its
  // error, which is the PHP `catch` that returns null. LIBXML_NOCDATA is how roxmltree reads CDATA anyway, as text.
  // LIBXML_NONET holds: roxmltree loads nothing. `allow_dtd` reads a DOCTYPE as libxml did: internal entities
  // expand, an external DTD is never loaded (the same options as transit_kml_import_service.rs).
  // PORT NOTE: libxml read the encoding that the XML declaration names. roxmltree reads UTF-8 only, so a feed in
  // another encoding with a byte outside ASCII is a 502 here. The four sources send UTF-8.
  // TODO(port): libxml kept a document with an undeclared namespace prefix (a namespace warning). roxmltree refuses
  // it with `UnknownNamespace` (roxmltree-0.21.2/src/parse.rs), so such a feed is a 502 here where PHP served it.
  let text = std::str::from_utf8(body).ok()?;
  let options = ParsingOptions {
    allow_dtd: true,
    ..ParsingOptions::default()
  };
  let document = Document::parse_with_options(text, options).ok()?;
  let xml = document.root_element();

  // PHP: `$atom = $xml->children(self::ATOM_NS); $isAtom = isset($atom->entry);`
  let is_atom = elements(xml, Some(ATOM_NS), "entry").next().is_some();

  let (title, nodes): (String, Vec<Node<'_, '_>>) = if is_atom {
    (
      string(elements(xml, Some(ATOM_NS), "title").next()),
      elements(xml, Some(ATOM_NS), "entry").collect(),
    )
  } else if let Some(channel) = elements(xml, None, "channel").next() {
    (string(elements(channel, None, "title").next()), elements(channel, None, "item").collect())
  } else {
    return None;
  };
  let title = clean(&title);

  let mut items = Vec::new();
  for node in nodes {
    if items.len() >= MAX_ITEMS {
      break;
    }

    let item = if is_atom { atom_item(node) } else { rss_item(node) };
    if let Some(item) = item {
      items.push(item);
    }
  }

  let title = if !title.is_empty() { title } else { label.to_owned() };

  Some(json!({
    "source": source,
    "title": title,
    "items": items,
  }))
}

/// `{title, link, published_at}`, or `None` for an item without a title.
fn rss_item(node: Node<'_, '_>) -> Option<Value> {
  let title = clean(&string(elements(node, None, "title").next()));
  if title.is_empty() {
    return None;
  }

  Some(json!({
    "title": title,
    "link": link(&string(elements(node, None, "link").next())),
    "published_at": timestamp(&string(elements(node, None, "pubDate").next())),
  }))
}

/// `{title, link, published_at}`, or `None` for an entry without a title.
fn atom_item(node: Node<'_, '_>) -> Option<Value> {
  // PHP: `$entry = $node->children(self::ATOM_NS);`, so every child below is read in the Atom namespace.
  let title = clean(&string(elements(node, Some(ATOM_NS), "title").next()));
  if title.is_empty() {
    return None;
  }

  // Atom puts the url in an attribute and may list several; the alternate link
  // is the human-readable one, so prefer it and fall back to the first.
  // attributes() with no namespace is required here: reading $link['href']
  // straight off a node reached through children(ATOM_NS) looks the attribute
  // up in that namespace, where it does not exist, and yields null.
  let mut href = String::new();
  for link in elements(node, Some(ATOM_NS), "link") {
    let rel = attribute(link, "rel");
    if href.is_empty() || rel == "alternate" {
      href = attribute(link, "href").to_owned();
    }
    if rel == "alternate" {
      break;
    }
  }

  let updated = string(elements(node, Some(ATOM_NS), "updated").next());
  let date = if !updated.is_empty() {
    updated
  } else {
    string(elements(node, Some(ATOM_NS), "published").next())
  };

  Some(json!({
    "title": title,
    "link": link(&href),
    "published_at": timestamp(&date),
  }))
}

fn clean(value: &str) -> String {
  let text = php::html_entity_decode(&php::strip_tags(value));

  php::trim(&php::preg_replace(&SPACES, &text, " ")).to_owned()
}

// Only http(s) survives, so a feed cannot hand the widget a javascript: href.
fn link(value: &str) -> Option<String> {
  let url = php::trim(value);
  if url.is_empty() {
    return None;
  }

  let scheme = php::parse_url(url)
    .and_then(|parts| parts.scheme)
    .unwrap_or_default()
    .to_ascii_lowercase();

  ["http", "https"].contains(&scheme.as_str()).then(|| url.to_owned())
}

/// PORT NOTE: `published_at` prints in UTC (DECISIONS.md, Services), where Carbon kept the offset of the text.
/// `php::parse_date` reads RFC 3339, and RFC 2822 with a numeric offset, `Z`, `UT`, `GMT` or a US zone (`EST` to
/// `PDT`): for those the instant is the one that Carbon gave.
/// TODO(port): two kinds of text differ from Carbon. An RFC 2822 date with any other zone name (`Mon, 20 Jul 2026
/// 16:07:29 EEST`) reads as UTC, because jiff maps every other alphabetic zone to UTC (jiff-1.0.3
/// src/fmt/rfc2822.rs:745), so `published_at` is hours off where Carbon applied the offset of the name (`EEST` is
/// +03:00). A text that only Carbon reads (`tomorrow`, `1 December 2026`, a date-time with a zone name such as
/// `2026-07-20 16:07:29 EET`, foundation.md section 4) is null here. The fix for both is in `php::parse_date`. The
/// date formats of the four sources were not checked; tests/Feature/FeedTest.php sends `+0000`.
fn timestamp(value: &str) -> Option<String> {
  let raw = php::trim(value);
  if raw.is_empty() {
    return None;
  }

  php::parse_date(raw).ok().map(|at| php::to_iso8601_string(&at))
}

// ***** SimpleXML reads over a roxmltree node (no PHP source) *****

/// SimpleXML `$node->children($ns)->name` with `Some(ns)`, and `$node->name` with `None`: the child elements of that
/// name. `Some(ns)` compares the namespace URI. `None` matches an element whose tag has no prefix, so one in no
/// namespace or in the default namespace, as `match_ns` in ext/simplexml does (`node->ns == NULL ||
/// node->ns->prefix == NULL`). A prefixed element does not match, also when its prefix names the default URI.
fn elements<'a, 'input>(node: Node<'a, 'input>, namespace: Option<&'static str>, name: &'static str) -> impl Iterator<Item = Node<'a, 'input>> {
  node.children().filter(move |child| {
    let tag = child.tag_name();
    child.is_element()
      && tag.name() == name
      && match namespace {
        Some(namespace) => tag.namespace() == Some(namespace),
        None => !has_prefix(*child),
      }
  })
}

/// Whether the start tag names the element with a prefix (`<a:link>`). roxmltree keeps the namespace URI of an element
/// and not its prefix, so this reads the qualified name in the source text. The range of an element starts at its `<`
/// in the document text, also for an element that an internal entity expands (roxmltree-0.21.2 src/parse.rs:733 and
/// 1083).
fn has_prefix(node: Node<'_, '_>) -> bool {
  node
    .document()
    .input_text()
    .get(node.range().start + 1..)
    .and_then(|tag| tag.split(|c: char| c.is_ascii_whitespace() || c == '/' || c == '>').next())
    .is_some_and(|qname| qname.contains(':'))
}

/// SimpleXML `(string) $node`: the direct text of the element, CDATA included, without the text of its child
/// elements. `""` when there is no element.
fn string(node: Option<Node<'_, '_>>) -> String {
  node
    .map(|node| {
      node
        .children()
        .filter(|child| child.is_text())
        .filter_map(|child| child.text())
        .collect::<String>()
    })
    .unwrap_or_default()
}

/// SimpleXML `(string) ($node->attributes()[$name] ?? '')`: an attribute without a namespace, or `""`.
fn attribute<'a>(node: Node<'a, '_>, name: &str) -> &'a str {
  node
    .attributes()
    .find(|attribute| attribute.namespace().is_none() && attribute.name() == name)
    .map_or("", |attribute| attribute.value())
}

// PORT STATUS
//   source:     app/Services/Feeds/FeedService.php (218 lines)
//   confidence: medium
//   todos:      2
//   notes:      module of free functions; latest(&str) -> laravel::Result<Value>, the handler catches e.is::<UpstreamUnavailable>() for its 502; SOURCES is &[(&str, [&str; 2])] in PHP order (feed_rules reads the keys); SimpleXML is emulated over roxmltree by elements/has_prefix/string/attribute (elements(.., None, ..) matches an element without a prefix, as match_ns; has_prefix reads the qname at Node::range in Document::input_text); published_at in UTC by DECISIONS; forms from the pilot: client::get + timeout + match, cache::get::<Value> / cache::put, UpstreamUnavailable{..}.into(), ParsingOptions{allow_dtd} + parse_with_options; not from verified.md and read in the 0.1.3 or roxmltree 0.21.2 source: &response.bytes()[..] as &[u8] (client response.rs:94), Node::children/is_text/text and ExpandedName::name/namespace, Node::document (lib.rs:986), Document::input_text (lib.rs:217), Node::range (lib.rs:1453, feature positions, on by default and Cargo.toml keeps the defaults), Attribute::namespace/name/value (lib.rs:520-554); todos: an undeclared namespace prefix is a 502, and php::parse_date reads an RFC 2822 zone name outside UT/GMT/Z/US zones as UTC and gives null for a Carbon-only text
//   review:     4 fixed, 0 rejected
