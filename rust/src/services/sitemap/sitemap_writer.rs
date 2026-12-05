use laravel::config::Section;
use laravel::container::singleton;
use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, percent_decode_str, percent_encode};

use crate::config::seo::Seo;
use crate::services::sitemap::sitemap_url::SitemapUrl;
use crate::support::php;

/// The bytes that `rawurlencode` keeps: letters, digits and `-_.~`.
const RAWURLENCODE: &AsciiSet = &NON_ALPHANUMERIC.remove(b'-').remove(b'_').remove(b'.').remove(b'~');

/// Renders SitemapUrl objects into a sitemaps.org urlset document. Holds no
/// domain knowledge and touches no database, so it is testable on its own.
///
/// PORT NOTE: a constructor with a body, so a plain struct with a `#[singleton]` function (core.md section 10). A
/// handler takes `Inject<SitemapWriter>`, and a test builds one with `SitemapWriter::new(..)`.
#[derive(Debug)]
pub struct SitemapWriter {
  base_url: String,
}

#[singleton]
async fn sitemap_writer(seo: Section<Seo>) -> laravel::Result<SitemapWriter> {
  Ok(SitemapWriter::new(Some(seo.base_url.as_str())))
}

impl SitemapWriter {
  /// The base URL is a constructor argument so tests can pin it, but defaults
  /// to the canonical host every other SEO surface reads (`config('seo.base_url')`,
  /// overridable with SEO_BASE_URL): staging answers on a different hostname,
  /// and a sitemap built from the request host would advertise a duplicate site.
  pub fn new(base_url: Option<&str>) -> Self {
    let base_url = match base_url {
      Some(base_url) => base_url.to_owned(),
      None => {
        let config = laravel::config();
        config.section::<Seo>().base_url.clone()
      }
    };

    Self { base_url }
  }

  pub fn render(&self, urls: &[SitemapUrl]) -> String {
    let mut body = String::new();
    for url in urls {
      body.push_str(&self.render_url(url));
    }

    format!(
      "{}\n{}\n{}{}\n",
      r#"<?xml version="1.0" encoding="UTF-8"?>"#, r#"<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">"#, body, "</urlset>"
    )
  }

  fn render_url(&self, url: &SitemapUrl) -> String {
    let loc = format!("{}{}", self.base_url, Self::encode_path(&url.path));

    let mut xml = String::from("  <url>\n");
    xml.push_str(&format!("    <loc>{}</loc>\n", php::xml_escape(&loc)));

    if let Some(lastmod) = &url.lastmod {
      xml.push_str(&format!("    <lastmod>{}</lastmod>\n", php::to_atom_string(lastmod)));
    }

    xml.push_str(&format!("    <changefreq>{}</changefreq>\n", url.changefreq));
    xml.push_str(&format!("    <priority>{}</priority>\n", php::number_format(url.priority, 1, ".", ",")));
    xml.push_str("  </url>\n");

    xml
  }

  /// Percent-encode each path segment. Slugs and city ids come from the
  /// database, and one holding a space or non-ASCII character would otherwise
  /// produce an invalid <loc>.
  fn encode_path(path: &str) -> String {
    path
      .split('/')
      .map(|segment| match percent_decode_str(segment).decode_utf8() {
        Ok(decoded) => php::rawurlencode(&decoded),
        // Decoded bytes that are not UTF-8: PHP encodes the bytes, and `php::rawurlencode` takes a `&str`.
        Err(_) => percent_encode(&percent_decode_str(segment).collect::<Vec<u8>>(), RAWURLENCODE).to_string(),
      })
      .collect::<Vec<_>>()
      .join("/")
  }
}

// PORT STATUS
//   source:     app/Services/Sitemap/SitemapWriter.php (70 lines)
//   confidence: high
//   todos:      0
//   notes:      a plain struct with a private `#[singleton] async fn sitemap_writer(seo: Section<Seo>)` (the form of verified.md 14.1): a handler takes Inject<SitemapWriter>, a test calls SitemapWriter::new(Some("https://example.test")) or new(None), which reads laravel::config(); render(&self, &[SitemapUrl]) -> String is sync; lastmod is a Timestamp, so php::to_atom_string prints +00:00 (sitemap_url.rs); not from verified.md: percent_encoding 2 (in Cargo.toml) with a const AsciiSet built by `NON_ALPHANUMERIC.remove(..)`, percent_decode_str(..).decode_utf8() and percent_encode(..).to_string() for a segment whose decoded bytes are not UTF-8
//   review:     0 fixed, 0 rejected
