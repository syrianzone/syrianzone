//! Bits every resolver needs when it describes a card to the renderer.
//!
//! PORT NOTE: a PHP trait. Here it is a module with one free function (inertia.md section 6, php-to-rust.md): a
//! resolver calls `describes_cards::address(..)`.

use crate::config::seo::Seo;
use crate::support::php;

/// The address printed in a card's corner: the public host plus a path.
///
/// PORT NOTE: the PHP default `$path = ''` has no caller. Pass `""` for it.
pub fn address(path: &str) -> String {
  let config = laravel::config();
  let seo = config.section::<Seo>();

  let host = php::parse_url(&seo.base_url)
    .and_then(|parts| parts.host)
    .filter(|host| php::truthy_str(host))
    .unwrap_or_else(|| "syrian.zone".to_owned());

  format!("{host}{}", if path == "/" { "" } else { path })
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/DescribesCards.php (15 lines)
//   confidence: high
//   todos:      0
//   notes:      one sync free function; reads the Seo section through laravel::config() bound first (verified.md 14.1), so it needs an application context
//   review:     0 fixed, 0 rejected
