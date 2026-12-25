//! /roznama: dynamic year in the title and description so the calendar page
//! always targets the current Syrian year without editing seo.json each January.

use crate::support::facts;
use crate::support::php;
use crate::support::seo::og::static_cards;
use crate::support::seo::pages;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::seo_meta::SeoRequest;

pub async fn resolve(_request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
  if path != "/roznama" {
    return Ok(None);
  }

  let year = php::date_format(&laravel::now().in_tz(&php::value_to_string(&facts::syria()?["timezone"]))?, "Y");
  let share_title = format!("الروزنامة السورية {year} \u{2014} التاريخ اليوم، العطل الرسمية، كم باقي على رمضان");

  Ok(Some(Preview {
    title: format!("{share_title} | Syrian Zone"),
    share_title: Some(share_title),
    description: format!(
      "الروزنامة (التقويم) السورية {year}: التاريخ اليوم ميلادياً وهجرياً، العطلة الرسمية القادمة وكم باقي على رمضان 1448، مع مواقيت الصلاة والفعاليات بتوقيت دمشق."
    ),
    canonical_path: "/roznama".to_owned(),
    image: static_cards::url("roznama"),
    r#type: pages::r#type("/roznama")?,
    schema: pages::schema("/roznama")?,
    parent: pages::parent("/roznama")?,
    noindex: false,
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
//   source:     app/Support/Seo/Preview/Resolvers/RoznamaPreview.php (38 lines)
//   confidence: high
//   todos:      0
//   notes:      module with the resolver contract of inertia.md section 6; SeoRequest is in seo_meta.rs of wave 8, the same wave as this file, and the request is unused as in PHP; now()->timezone($tz)->format('Y') is php::date_format(&laravel::now().in_tz(&tz)?, "Y") as in http/handlers/prayer.rs; pages::r#type, schema and parent return laravel::Result; the em dash is \u{2014} (php-to-rust.md section 6)
//   review:     2 fixed, 0 rejected
