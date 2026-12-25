//! Enriches `/currency` with `FAQPage` structured data built from the verified
//! Arabic FAQs in `resources/data/currency.json`, while deriving every other
//! tag from the fixed page table (`resources/data/seo.json`).

use serde_json::{Value, json};

use crate::config::seo::Seo;
use crate::support::facts;
use crate::support::php;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::seo_meta::{self, SeoRequest};

pub async fn resolve(_request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
  if path != "/currency" {
    return Ok(None);
  }

  let Some(fixed) = seo_meta::fixed_page("/currency")? else {
    return Ok(None);
  };

  let base = {
    let config = laravel::config();
    let seo = config.section::<Seo>();

    seo.base_url.trim_end_matches('/').to_owned()
  };
  // PORT NOTE: a `faq` that is not a list or a map was a TypeError at the `array $faqs` parameter. It counts as no
  // FAQ here.
  let faqs = rows(facts::currency()?.get("faq"));
  let faq_node = faq_entity(&faqs, &format!("{base}/currency"));

  Ok(Some(Preview {
    title: fixed.title,
    description: fixed.description,
    canonical_path: fixed.canonical_path,
    image: fixed.image,
    r#type: fixed.r#type,
    noindex: fixed.noindex,
    schema: fixed.schema,
    parent: fixed.parent,
    share_path: fixed.share_path,
    share_title: fixed.share_title,
    published: fixed.published,
    modified: fixed.modified,
    main_entity: fixed.main_entity,
    extra_graph: faq_node.into_iter().collect(),
    breadcrumb_label: fixed.breadcrumb_label,
    parents: fixed.parents,
  }))
}

/// Build a Schema.org `FAQPage` node from verified Arabic FAQs.
fn faq_entity(faqs: &[&Value], canonical_url: &str) -> Option<Value> {
  let mut questions: Vec<Value> = vec![];
  for faq in faqs {
    if !(faq.is_array() || faq.is_object()) {
      continue;
    }
    // `(string) ($faq['question_ar'] ?? '')`: a missing key and `null` are both "".
    let q = php::trim(&faq.get("question_ar").map_or_else(String::new, php::value_to_string)).to_owned();
    let a = php::trim(&faq.get("answer_ar").map_or_else(String::new, php::value_to_string)).to_owned();
    if q.is_empty() || a.is_empty() {
      continue;
    }
    questions.push(json!({
      "@type": "Question",
      "name": q,
      "acceptedAnswer": {
        "@type": "Answer",
        "text": a,
      },
    }));
  }

  if questions.is_empty() {
    return None;
  }

  Some(json!({
    "@type": "FAQPage",
    "@id": format!("{canonical_url}#faq"),
    "mainEntity": questions,
  }))
}

/// What a PHP `foreach` over `$value ?? []` visits: the items of a list, or the values of a map.
fn rows(value: Option<&'static Value>) -> Vec<&'static Value> {
  match value {
    Some(Value::Array(items)) => items.iter().collect(),
    Some(Value::Object(map)) => map.values().collect(),
    _ => Vec::new(),
  }
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Resolvers/CurrencyPreview.php (90 lines)
//   confidence: high
//   todos:      0
//   notes:      module with the resolver contract of inertia.md section 6; seo_meta::fixed_page is sync and returns laravel::Result<Option<Preview>>; facts::currency() is a &'static Value read by key; rows is a private helper with no PHP source (the foreach over `?? []`); the PHP call named every Preview field, so every field comes from the fixed page but extra_graph
//   review:     0 fixed, 0 rejected
