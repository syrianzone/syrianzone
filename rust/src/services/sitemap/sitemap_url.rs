use laravel::time::Timestamp;

/// One entry in the sitemap. `path` is site-relative, the writer is what knows
/// the canonical host, and `lastmod` is null for pages whose freshness cannot
/// be derived from content.
///
/// PORT NOTE: PHP defaults `lastmod` to null. A caller that leaves it out passes `None`.
/// PORT NOTE: `lastmod` is a `Timestamp`, an instant without a zone. A PHP Carbon kept its offset, which
/// `SitemapWriter` prints with `toAtomString()`. The app timezone is UTC, so the writer prints `+00:00`.
#[derive(Debug, Clone)]
pub struct SitemapUrl {
  pub path: String,
  pub priority: f64,
  pub changefreq: String,
  pub lastmod: Option<Timestamp>,
}

impl SitemapUrl {
  pub fn new(path: impl Into<String>, priority: f64, changefreq: impl Into<String>, lastmod: Option<Timestamp>) -> Self {
    Self {
      path: path.into(),
      priority,
      changefreq: changefreq.into(),
      lastmod,
    }
  }
}

// PORT STATUS
//   source:     app/Services/Sitemap/SitemapUrl.php (20 lines)
//   confidence: high
//   todos:      0
//   notes:      plain value struct with SitemapUrl::new(path, priority, changefreq, lastmod); lastmod is Option<Timestamp> (UTC instant), so a caller with a ZonedDateTime passes .timestamp() and a lastmod in another zone loses its offset (the app timezone is UTC and no sitemap code changes the zone, so SitemapWriter prints +00:00 as PHP did)
//   review:     0 fixed, 2 rejected
