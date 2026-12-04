//! /polls/{slug} and /polls/{slug}/leaderboard: one poll and its results.

use std::sync::LazyLock;

use regex::Regex;
use serde_json::json;

use crate::models::poll::Poll;
use crate::support::php;
use crate::support::seo::og::record_card::RecordCard;
use crate::support::seo::preview::describes_cards;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::seo_meta::{self, SeoRequest};

/// The government tier list is this poll under its own address. Both URLs
/// render the same records, so the poll URLs point at /tierlist.
///
/// PORT NOTE: PHP `['/polls', '..']`, a pair of path and label. `Preview::parent` takes owned strings.
const PARENT: (&str, &str) = ("/polls", "الاستبيانات واستطلاعات الرأي");

static POLL_PATH: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^/polls/([^/]+)(/leaderboard)?$#"));

pub fn card_type() -> &'static str {
  "poll"
}

pub fn fallback_card() -> &'static str {
  "polls"
}

pub async fn resolve(request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
  let Some(m) = POLL_PATH.captures(path) else {
    return Ok(None);
  };

  // UUID links resolve too and are canonicalised to the slug.
  let poll = match seo_meta::remembered::<Poll>(request, "poll") {
    Some(poll) => Some(poll),
    None => Poll::query().filter(Poll::scope_id_or_slug(&m[1])).first().await?,
  };
  let Some(poll) = poll else {
    return Ok(None);
  };

  let leaderboard = m.get(2).is_some();

  if poll.slug == Poll::core_slug()? {
    let page = seo_meta::fixed_page(if leaderboard { "/tierlist/leaderboard" } else { "/tierlist" })?;
    // PORT NOTE: PHP read `$page->title` without a null check. A missing page was a warning that Laravel turns into
    // an exception, so it is an `Err` here.
    let Some(page) = page else {
      return Err(laravel::Error::msg("Attempt to read property \"title\" on null"));
    };

    return Ok(Some(Preview {
      title: page.title,
      description: page.description,
      canonical_path: page.canonical_path,
      image: page.image,
      r#type: "article".to_owned(),
      noindex: !poll.is_active,
      schema: "Article".to_owned(),
      parent: Some((PARENT.0.to_owned(), PARENT.1.to_owned())),
      share_title: page.share_title,
      share_path: None,
      published: None,
      modified: None,
      main_entity: None,
      extra_graph: vec![],
      breadcrumb_label: None,
      parents: vec![],
    }));
  }

  let prefix = if leaderboard { "نتائج " } else { "" };

  Ok(Some(Preview {
    title: format!("{prefix}{} | استطلاعات سوريا زون", poll.title),
    share_title: Some(format!("{prefix}{}", poll.title)),
    description: if leaderboard {
      format!("إحصائيات ونتائج تصويت {} على المساحة السورية.", poll.title)
    } else {
      format!("شارك في استطلاع الرأي والتقييم المجتمعي لـ {} وصوّت وشارك رأيك معنا.", poll.title)
    },
    canonical_path: format!("/polls/{}{}", poll.slug, if leaderboard { "/leaderboard" } else { "" }),
    image: describe(&poll).url(),
    r#type: "article".to_owned(),
    noindex: !poll.is_active,
    schema: "Article".to_owned(),
    parent: Some((PARENT.0.to_owned(), PARENT.1.to_owned())),
    share_path: None,
    published: None,
    modified: None,
    main_entity: None,
    extra_graph: vec![],
    breadcrumb_label: None,
    parents: vec![],
  }))
}

pub async fn card(key: &str) -> laravel::Result<Option<RecordCard>> {
  let poll = Poll::first_where(Poll::slug.eq(key)).await?;

  let Some(poll) = poll else {
    return Ok(None);
  };
  if poll.slug == Poll::core_slug()? {
    return Ok(None);
  }

  Ok(Some(describe(&poll)))
}

fn describe(poll: &Poll) -> RecordCard {
  let pill = if poll.is_active {
    json!({ "label": "استطلاع مفتوح", "tone": "primary", "glyph": "Vote" })
  } else {
    json!({ "label": "استطلاع مغلق", "glyph": "Vote" })
  };

  RecordCard {
    r#type: card_type().to_owned(),
    key: poll.slug.clone(),
    model: json!({
      "kind": "split",
      "url": describes_cards::address(&format!("/polls/{}", poll.slug)),
      "kicker": { "icon": "tierlist", "label": "استطلاعات الرأي" },
      "pills": [pill],
      "title": poll.title,
      "subtitle": if poll.is_active { "صوّت ورتّب المرشحين وشارك رأيك" } else { "شاهد نتائج التصويت والترتيب" },
      "art": { "type": "icon", "icon": "tierlist" },
    }),
    format: "png".to_owned(),
  }
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Resolvers/PollPreview.php (101 lines)
//   confidence: high
//   todos:      0
//   notes:      module with the resolver and card source contract of inertia.md section 6; seo_meta::remembered::<Poll>(request, "poll") -> Option<Poll> and the sync seo_meta::fixed_page(path: &str) -> laravel::Result<Option<Preview>> come from seo_meta.rs of the same wave; a missing tierlist page is an Err (PORT NOTE), as the PHP null property read; isset($m[2]) is m.get(2).is_some(); Poll::core_slug() returns laravel::Result<String>; the core slug check of card runs only for a found poll, as the PHP short circuit; describe is sync
//   review:     0 fixed, 0 rejected
