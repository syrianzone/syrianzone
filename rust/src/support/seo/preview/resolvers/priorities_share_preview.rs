//! /priorities?state={encoded}: someone's own ranking, shared as a link. The
//! ranking lives entirely in the parameter, so the preview is an invitation to
//! look at it and the parameter is kept in the shared address.

use std::sync::LazyLock;

use regex::Regex;

use crate::support::php;
use crate::support::seo::og::static_cards;
use crate::support::seo::preview::preview::Preview;
// TODO(port): calls crate::support::seo::seo_meta::SeoRequest, not ported yet (SeoMeta.php is wave 8; the contract is
// inertia.md section 6). The manifest puts this file in wave 4, so its compile round fails on this import until the
// file moves to the wave of seo_meta.rs. PHP read `state` after the global TrimStrings and ConvertEmptyStringsToNull
// middleware, so `?state=%20abcd` matched as `abcd`. The contract of `SeoRequest::query` does not trim. The trim
// (`php::str_trim`) belongs in `SeoRequest::from_request`, not here: the PHP tests build the request with
// `Request::create`, which runs no middleware, and `SeoRequest::new` stands for that.
use crate::support::seo::seo_meta::SeoRequest;

static STATE: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^[A-Za-z0-9+/=_\-]{4,2000}$#"));

pub async fn resolve(request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
  // TODO(port): PHP `is_string($state)` is false when the last key of base name `state` is an array key:
  // `?state=abcd&state[]=x` gives PHP an array, so no preview. `SeoRequest::query` reads only the pairs whose key is
  // exactly `state` and gives `abcd` here, so a preview. The fix belongs in `SeoRequest::query`: `None` when a
  // `state[..]` pair comes after the last plain one.
  let state = request.query("state");
  let Some(state) = state.filter(|state| path == "/priorities" && STATE.is_match(state)) else {
    return Ok(None);
  };

  Ok(Some(Preview {
    title: "أولوياتي لسوريا المستقبل | Syrian Zone".to_owned(),
    share_title: Some("أولوياتي لسوريا المستقبل".to_owned()),
    description: "شاهد ترتيبي لأولويات سوريا المستقبل، ثم رتّب أولوياتك وقارن بينهما.".to_owned(),
    canonical_path: "/priorities".to_owned(),
    image: static_cards::url("priorities-share"),
    share_path: Some(format!("/priorities?state={}", php::rawurlencode(&state))),
    r#type: "website".to_owned(),
    noindex: false,
    schema: "WebPage".to_owned(),
    parent: None,
    published: None,
    modified: None,
    main_entity: None,
    extra_graph: vec![],
    breadcrumb_label: None,
    parents: vec![],
  }))
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Resolvers/PrioritiesSharePreview.php (33 lines)
//   confidence: medium
//   todos:      2
//   notes:      module with the resolver contract of inertia.md section 6; SeoRequest lives in seo_meta.rs (wave 8) and has no compiled signature yet, so this file compiles only in the round of seo_meta.rs (confidence medium until then); PHP is_string($state) is the Some of SeoRequest::query (Option<String>), which differs from PHP when a state[..] pair follows the last plain state pair (TODO on resolve); the trim of TrimStrings must happen in SeoRequest::from_request only (TODO on the import); the PHP named arguments come first, then the PHP defaults of the other Preview fields
//   review:     4 fixed, 0 rejected
