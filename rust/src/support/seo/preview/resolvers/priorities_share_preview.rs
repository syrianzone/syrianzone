//! /priorities?state={encoded}: someone's own ranking, shared as a link. The
//! ranking lives entirely in the parameter, so the preview is an invitation to
//! look at it and the parameter is kept in the shared address.

use std::sync::LazyLock;

use regex::Regex;

use crate::support::php;
use crate::support::seo::og::static_cards;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::seo_meta::SeoRequest;

static STATE: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^[A-Za-z0-9+/=_\-]{4,2000}$#"));

pub async fn resolve(request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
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
//   confidence: high
//   todos:      0
//   notes:      module with the resolver contract of inertia.md section 6; SeoRequest is in seo_meta.rs of wave 8, the same wave as this file; PHP is_string($state) is the Some of SeoRequest::query(&str) -> Option<String>, which is None for an array value (strict_query::parse_query is the parse_str port, so ?state=abcd&state[]=x is an array); SeoRequest::from_request trims and nulls the query as TrimStrings and ConvertEmptyStringsToNull did, and SeoRequest::new (the PHP Request::create of the tests) does not; the PHP named arguments come first, then the PHP defaults of the other Preview fields
//   review:     2 fixed, 0 rejected
