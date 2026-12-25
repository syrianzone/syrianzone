//! Enriches `/syid`, `/syid/logo`, and `/syid/flag` with structured data
//! (`ImageObject` for primary emblem/flag assets and `FAQPage` for high-intent
//! questions) while preserving every fixed page table field (`resources/data/seo.json`).

use serde_json::{Map, Value, json};

use crate::config::seo::Seo;
use crate::support::facts;
use crate::support::php;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::seo_meta::{self, SeoRequest};

pub async fn resolve(_request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
  if path != "/syid" && path != "/syid/logo" && path != "/syid/flag" {
    return Ok(None);
  }

  let Some(fixed) = seo_meta::fixed_page(path)? else {
    return Ok(None);
  };

  let base = {
    let config = laravel::config();
    let seo = config.section::<Seo>();

    seo.base_url.trim_end_matches('/').to_owned()
  };
  let facts = facts::syid()?;
  let mut extra_graph: Vec<Value> = vec![];

  if path == "/syid" {
    let emblem_hero = facts.pointer("/logo/hero_image");
    let emblem_node = image_object(
      &format!("{base}/syid#emblem"),
      &format!("{base}{}", text(emblem_hero, "full_path")),
      &format!("{base}/syid"),
      &text(emblem_hero, "name_ar"),
      &text(emblem_hero, "caption_ar"),
      &text(emblem_hero, "credit_text"),
      field(emblem_hero, "full_width").map(php::value_to_int),
      field(emblem_hero, "full_height").map(php::value_to_int),
      field(emblem_hero, "creator_name").map(php::value_to_string).as_deref(),
    );
    if let Some(emblem_node) = emblem_node {
      extra_graph.push(emblem_node);
    }

    let flag_hero = facts.pointer("/flag/hero_image");
    let flag_node = image_object(
      &format!("{base}/syid#flag"),
      &format!("{base}{}", text(flag_hero, "full_path")),
      &format!("{base}/syid"),
      &text(flag_hero, "name_ar"),
      &text(flag_hero, "caption_ar"),
      &text(flag_hero, "credit_text"),
      field(flag_hero, "full_width").map(php::value_to_int),
      field(flag_hero, "full_height").map(php::value_to_int),
      None,
    );
    if let Some(flag_node) = flag_node {
      extra_graph.push(flag_node);
    }

    let faq_node = faq_entity(facts.get("faq"), &format!("{base}/syid"));
    if let Some(faq_node) = faq_node {
      extra_graph.push(faq_node);
    }
  }

  if path == "/syid/logo" {
    let hero = facts.pointer("/logo/hero_image");
    let image_node = image_object(
      &format!("{base}/syid/logo#emblem"),
      &format!("{base}{}", text(hero, "full_path")),
      &format!("{base}/syid/logo"),
      &text(hero, "name_ar"),
      &text(hero, "caption_ar"),
      &text(hero, "credit_text"),
      field(hero, "full_width").map(php::value_to_int),
      field(hero, "full_height").map(php::value_to_int),
      field(hero, "creator_name").map(php::value_to_string).as_deref(),
    );
    if let Some(image_node) = image_node {
      extra_graph.push(image_node);
    }
  }

  if path == "/syid/flag" {
    let hero = facts.pointer("/flag/hero_image");
    let image_node = image_object(
      &format!("{base}/syid/flag#flag"),
      &format!("{base}{}", text(hero, "full_path")),
      &format!("{base}/syid/flag"),
      &text(hero, "name_ar"),
      &text(hero, "caption_ar"),
      &text(hero, "credit_text"),
      field(hero, "full_width").map(php::value_to_int),
      field(hero, "full_height").map(php::value_to_int),
      None,
    );
    if let Some(image_node) = image_node {
      extra_graph.push(image_node);
    }

    let faq_node = faq_entity(facts.pointer("/flag/faq"), &format!("{base}/syid/flag"));
    if let Some(faq_node) = faq_node {
      extra_graph.push(faq_node);
    }
  }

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
    extra_graph,
    breadcrumb_label: fixed.breadcrumb_label,
    parents: vec![],
  }))
}

// PORT NOTE: PHP called this with named arguments and left out `creatorName` for the flag. The arguments keep the
// PHP order, and a caller passes `None` for a default.
#[allow(clippy::too_many_arguments)]
fn image_object(
  id: &str,
  content_url: &str,
  page_url: &str,
  name: &str,
  caption: &str,
  credit_text: &str,
  width: Option<i64>,
  height: Option<i64>,
  creator_name: Option<&str>,
) -> Option<Value> {
  if content_url.is_empty() || name.is_empty() {
    return None;
  }

  let mut node = Map::new();
  for (key, value) in [
    ("@type", json!("ImageObject")),
    ("@id", json!(id)),
    ("url", json!(content_url)),
    ("contentUrl", json!(content_url)),
    ("encodingFormat", json!("image/png")),
    ("width", json!(width)),
    ("height", json!(height)),
    ("name", json!(name)),
    ("caption", if caption.is_empty() { Value::Null } else { json!(caption) }),
    ("creditText", if credit_text.is_empty() { Value::Null } else { json!(credit_text) }),
    ("representativeOfPage", json!(true)),
    ("isPartOf", json!({ "@id": format!("{page_url}#webpage") })),
    ("inLanguage", json!("ar")),
  ] {
    if !value.is_null() && value.as_str() != Some("") {
      node.insert(key.to_owned(), value);
    }
  }

  if let Some(creator_name) = creator_name.filter(|creator_name| !creator_name.is_empty()) {
    node.insert(
      "creator".to_owned(),
      json!({
        "@type": "Organization",
        "name": creator_name,
      }),
    );
  }

  Some(Value::Object(node))
}

/// Build a Schema.org `FAQPage` node from verified Arabic FAQs.
fn faq_entity(faqs: Option<&Value>, canonical_url: &str) -> Option<Value> {
  let mut questions: Vec<Value> = vec![];
  for faq in rows(faqs) {
    if !(faq.is_array() || faq.is_object()) {
      continue;
    }
    let q = text(Some(faq), "question_ar");
    let q = php::trim(&q);
    let a = text(Some(faq), "answer_ar");
    let a = php::trim(&a);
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

// ***** PHP array idioms over a decoded file (no PHP source) *****

/// PHP `$array[$key] ?? null`, also when `$array` itself is missing: `None` for a missing key and for a JSON `null`.
fn field<'a>(array: Option<&'a Value>, key: &str) -> Option<&'a Value> {
  array.and_then(|array| array.get(key)).filter(|value| !value.is_null())
}

/// PHP `(string) ($array[$key] ?? '')`.
fn text(array: Option<&Value>, key: &str) -> String {
  field(array, key).map_or_else(String::new, php::value_to_string)
}

/// What a PHP `foreach` over `$value ?? []` visits: the items of a list, or the values of a map.
fn rows(value: Option<&Value>) -> Vec<&Value> {
  match value {
    Some(Value::Array(items)) => items.iter().collect(),
    Some(Value::Object(map)) => map.values().collect(),
    _ => Vec::new(),
  }
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Resolvers/SyIdPreview.php (212 lines)
//   confidence: medium
//   todos:      0
//   notes:      module with the resolver contract of inertia.md section 6; SeoRequest and fixed_page come from seo_meta.rs (fixed_page is sync and returns laravel::Result<Option<Preview>>, seo_meta.rs:289); facts::syid() is a &'static Value read through the private helpers field, text and rows (no PHP source); image_object has nine positional arguments with #[allow(clippy::too_many_arguments)]; the array_filter of image_object is a loop over (key, value) pairs that skips null and ""; the PHP call left out `parents`, so it is vec![]
//   review:     1 fixed, 0 rejected
