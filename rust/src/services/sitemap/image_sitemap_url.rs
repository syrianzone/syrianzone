/// One page entry in the image sitemap: a site-relative `path` and the list
/// of image URLs or site-relative paths rendered on that page.
#[derive(Debug, Clone)]
pub struct ImageSitemapUrl {
  pub path: String,
  pub images: Vec<String>,
}

impl ImageSitemapUrl {
  pub fn new(path: impl Into<String>, images: Vec<String>) -> Self {
    Self { path: path.into(), images }
  }
}

// PORT STATUS
//   source:     app/Services/Sitemap/ImageSitemapUrl.php (18 lines)
//   confidence: high
//   todos:      0
//   notes:      plain value struct built with ImageSitemapUrl::new(path, images), the same shape as sitemap_url.rs; images is Vec<String> (PHP list<string>)
//   review:     0 fixed, 0 rejected
