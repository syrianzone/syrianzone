use std::collections::HashSet;
use std::sync::LazyLock;

use laravel::config::Section;
use laravel::container::singleton;
use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, percent_decode_str, percent_encode};
use regex::Regex;

use crate::config::seo::Seo;
use crate::services::sitemap::image_sitemap_url::ImageSitemapUrl;
use crate::support::php;

/// The bytes that `rawurlencode` keeps: letters, digits and `-_.~`.
const RAWURLENCODE: &AsciiSet = &NON_ALPHANUMERIC.remove(b'-').remove(b'_').remove(b'.').remove(b'~');

// PORT NOTE: `#^https?://#i` has no `u` flag, so PCRE folds ASCII letters only. `php::preg` keeps `i` as `(?i)`, which
// folds with Unicode rules in `regex` (`s` also matches U+017F), so this pattern is built here with `-u`.
static ABSOLUTE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i-u)^https?://").unwrap());

/// Renders ImageSitemapUrl objects into a Google Image Sitemap XML document.
/// Holds no domain knowledge and touches no database.
///
/// PORT NOTE: a constructor with a body, so a plain struct with a `#[singleton]` function (core.md section 10). A
/// handler takes `Inject<ImageSitemapWriter>`, and a test builds one with `ImageSitemapWriter::new(..)`.
#[derive(Debug)]
pub struct ImageSitemapWriter {
  base_url: String,
}

#[singleton]
async fn image_sitemap_writer(seo: Section<Seo>) -> laravel::Result<ImageSitemapWriter> {
  Ok(ImageSitemapWriter::new(Some(seo.base_url.as_str())))
}

impl ImageSitemapWriter {
  pub const MAX_IMAGES_PER_URL: usize = 1000;

  pub fn new(base_url: Option<&str>) -> Self {
    let base_url = match base_url {
      Some(base_url) => base_url.to_owned(),
      None => {
        let config = laravel::config();
        config.section::<Seo>().base_url.clone()
      }
    };

    Self {
      base_url: base_url.trim_end_matches('/').to_owned(),
    }
  }

  pub fn render(&self, urls: &[ImageSitemapUrl]) -> String {
    let mut body = String::new();
    for url in urls {
      body.push_str(&self.render_url(url));
    }

    format!(
      "{}\n{}{}\n{}{}\n",
      r#"<?xml version="1.0" encoding="UTF-8"?>"#,
      r#"<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9""#,
      r#" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">"#,
      body,
      "</urlset>"
    )
  }

  fn render_url(&self, url: &ImageSitemapUrl) -> String {
    let images = self.prepare_images(&url.images);
    if images.is_empty() {
      return String::new();
    }

    let loc = self.absolute_url(&url.path);

    let mut xml = String::from("  <url>\n");
    xml.push_str(&format!("    <loc>{}</loc>\n", self.escape_xml(&loc)));

    for image_loc in &images {
      xml.push_str("    <image:image>\n");
      xml.push_str(&format!("      <image:loc>{}</image:loc>\n", self.escape_xml(image_loc)));
      xml.push_str("    </image:image>\n");
    }

    xml.push_str("  </url>\n");

    xml
  }

  fn prepare_images(&self, images: &[String]) -> Vec<String> {
    let mut resolved = Vec::new();

    for image in images {
      let trimmed = php::trim(image);
      if trimmed.is_empty() {
        continue;
      }

      let absolute = self.absolute_url(trimmed);
      if !absolute.is_empty() {
        resolved.push(absolute);
      }
    }

    // `array_unique`: the first of each stays.
    let mut seen = HashSet::new();
    resolved.retain(|image| seen.insert(image.clone()));
    resolved.truncate(Self::MAX_IMAGES_PER_URL);

    resolved
  }

  fn absolute_url(&self, path_or_url: &str) -> String {
    if path_or_url.starts_with("//") {
      return format!("https:{path_or_url}");
    }

    if ABSOLUTE.is_match(path_or_url) {
      return path_or_url.to_owned();
    }

    let mut path = format!("/{}", path_or_url.trim_start_matches('/'));
    if path == "/" {
      return format!("{}/", self.base_url);
    }

    let mut query = String::new();
    let q_pos = path.find('?');
    if let Some(q_pos) = q_pos {
      query = path[q_pos..].to_owned();
      path.truncate(q_pos);
    }

    format!("{}{}{}", self.base_url, self.encode_path(&path), query)
  }

  fn encode_path(&self, path: &str) -> String {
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

  fn escape_xml(&self, value: &str) -> String {
    php::xml_escape(value)
  }
}

// PORT STATUS
//   source:     app/Services/Sitemap/ImageSitemapWriter.php (120 lines)
//   confidence: high
//   todos:      0
//   notes:      a plain struct with a private `#[singleton] async fn image_sitemap_writer(seo: Section<Seo>)` (the form of verified.md 14.1): a handler takes Inject<ImageSitemapWriter>, a test calls ImageSitemapWriter::new(Some("https://syrian.zone")); MAX_IMAGES_PER_URL is an associated const (usize); render(&self, &[ImageSitemapUrl]) -> String is sync; encode_path and escape_xml take &self and do not read it, as in PHP (clippy `unused_self` is pedantic, off by default); not from verified.md: percent_encoding 2 (in Cargo.toml) with a const AsciiSet built by `NON_ALPHANUMERIC.remove(..)`, percent_decode_str(..).decode_utf8() and percent_encode(..).to_string(), a static `Regex::new(r"(?i-u)^https?://")` in place of php::preg, for the ASCII-only case folding of PCRE without the `u` flag (regex accepts `-u` in a &str pattern that cannot match invalid UTF-8), an associated const used as Self::MAX_IMAGES_PER_URL
//   review:     1 fixed, 0 rejected
