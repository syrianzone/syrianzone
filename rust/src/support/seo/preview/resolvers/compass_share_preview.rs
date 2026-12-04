//! /compass/s/{shareId}: someone's shared compass result. Never indexed.

use std::sync::LazyLock;

use regex::Regex;

use crate::support::php;
use crate::support::seo::og::static_cards;
use crate::support::seo::preview::preview::Preview;
// TODO(port): calls crate::support::seo::seo_meta::SeoRequest, not ported yet (SeoMeta.php is wave 8; the contract is
// inertia.md section 6). The manifest puts this file in wave 4, so its compile round fails on this import until the
// file moves to the wave of seo_meta.rs.
use crate::support::seo::seo_meta::SeoRequest;

static SHARE_PATH: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^/compass/s/[^/]+$#"));

pub async fn resolve(_request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
  if !SHARE_PATH.is_match(path) {
    return Ok(None);
  }

  Ok(Some(Preview {
    title: "نتيجة مشتركة \u{2014} بوصلة سوريا | Syrian Zone".to_owned(),
    share_title: Some("نتيجة مشتركة \u{2014} بوصلة سوريا".to_owned()),
    description: "استعرض النتيجة المشتركة على اختبار بوصلة سوريا السياسي التفاعلي واكتشف موقعك على أحد عشر محوراً.".to_owned(),
    canonical_path: path.to_owned(),
    image: static_cards::url("compass-share"),
    noindex: true,
    parent: Some(("/compass".to_owned(), "بوصلة سوريا".to_owned())),
    r#type: "website".to_owned(),
    schema: "WebPage".to_owned(),
    share_path: None,
    published: None,
    modified: None,
    main_entity: None,
    extra_graph: vec![],
    breadcrumb_label: None,
    parents: vec![],
  }))
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Resolvers/CompassSharePreview.php (29 lines)
//   confidence: medium
//   todos:      1
//   notes:      module with the resolver contract of inertia.md section 6; SeoRequest lives in seo_meta.rs (wave 8) and has no compiled signature yet, so this file compiles only in the round of seo_meta.rs (confidence medium until then); the PHP named arguments come first, then the PHP defaults of the other Preview fields; the em dash is \u{2014} (php-to-rust.md section 6)
//   review:     2 fixed, 0 rejected
