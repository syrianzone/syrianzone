//! /guesswho/room/{code}: a game room. Its link exists to be sent to a friend,
//! so the preview is an invitation. Rooms are short-lived and never indexed.

use std::sync::LazyLock;

use regex::Regex;

use crate::support::php;
use crate::support::seo::og::static_cards;
use crate::support::seo::preview::preview::Preview;
// TODO(port): calls crate::support::seo::seo_meta::SeoRequest, not ported yet (SeoMeta.php is wave 8; the contract is
// inertia.md section 6). The manifest puts this file in wave 4, so its compile round fails on this import until the
// file moves to the wave of seo_meta.rs.
use crate::support::seo::seo_meta::SeoRequest;

static ROOM_PATH: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^/guesswho/room/[^/]+$#"));

pub async fn resolve(_request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
  if !ROOM_PATH.is_match(path) {
    return Ok(None);
  }

  Ok(Some(Preview {
    title: "دعوة للعب «من هو؟» | Syrian Zone".to_owned(),
    share_title: Some("دعوة للعب «من هو؟»".to_owned()),
    description: "صديقك يدعوك إلى غرفة لعب مباشرة في «من هو؟». اطرح الأسئلة واستبعد الشخصيات لتكشف بطاقته السرّية.".to_owned(),
    canonical_path: path.to_owned(),
    image: static_cards::url("guesswho-invite"),
    noindex: true,
    parent: Some(("/guesswho".to_owned(), "من هو؟".to_owned())),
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
//   source:     app/Support/Seo/Preview/Resolvers/GuessWhoRoomPreview.php (32 lines)
//   confidence: medium
//   todos:      1
//   notes:      module with the resolver contract of inertia.md section 6; SeoRequest lives in seo_meta.rs (wave 8) and has no compiled signature yet, so this file compiles only in the round of seo_meta.rs (confidence medium until then); the PHP named arguments come first, then the PHP defaults of the other Preview fields
//   review:     2 fixed, 0 rejected
