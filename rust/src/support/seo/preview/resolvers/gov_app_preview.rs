//! /govapps/{id}: dedicated verified guide and download page for one government app.

use std::sync::LazyLock;

use regex::Regex;
use serde_json::{Map, Value, json};

use crate::config::seo::Seo;
use crate::models::gov_app::GovApp;
use crate::support::php;
use crate::support::seo::og::record_card::RecordCard;
use crate::support::seo::preview::arabic;
use crate::support::seo::preview::describes_cards;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::seo_meta::{self, SeoRequest};

static APP_PATH: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^/govapps/([a-z0-9-]+)$#"));

static KEY: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/^[a-z0-9-]+$/"));

static WWW: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/^www\./i"));

// PORT NOTE: the PHP pattern is `/\s+/u`. PCRE2 counts U+180E as a space and the `\s` of `regex` does not, the same
// difference as in arabic.rs.
static SPACES: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/[\s\x{180E}]+/u"));

pub fn card_type() -> &'static str {
  "govapp"
}

pub fn fallback_card() -> &'static str {
  "govapps"
}

pub async fn resolve(request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
  let Some(m) = APP_PATH.captures(path) else {
    return Ok(None);
  };

  let mut app = match seo_meta::remembered::<GovApp>(request, "govapp") {
    Some(app) => app,
    None => match find(&m[1]).await? {
      Some(app) => app,
      None => return Ok(None),
    },
  };
  // PORT NOTE: PHP loaded `officialEntity` lazily on a remembered app that came without it. Reading a relation that
  // is not loaded panics here, so it is loaded now (models.md, inertia.md section 6). No query when it is loaded.
  // TODO(port): `load_missing` on one model is from the framework docs (model-relationships.md, "Loading into models
  // you already have"), not from verified.md, which has `load` alone (11.6).
  app.load_missing(GovApp::official_entity).await?;

  let name = app
    .name_ar
    .clone()
    .filter(|name_ar| php::truthy_str(name_ar))
    .unwrap_or_else(|| app.name.clone());
  let publisher_name = app.official_entity.as_ref().map(|entity| {
    if php::truthy_str(&entity.name_ar) {
      entity.name_ar.clone()
    } else {
      entity.name.clone()
    }
  });

  let page_title = build_page_title(&app, &name);
  let description = build_meta_description(&app, &name);

  let mut extra_graph = vec![];
  if app.has_rich_guide() {
    let faq_node = faq_entity(&app, &format!("/govapps/{}", app.id));
    if let Some(faq_node) = faq_node {
      extra_graph.push(faq_node);
    }
  }

  Ok(Some(Preview {
    title: page_title,
    share_title: Some(name.clone()),
    description: description.clone(),
    canonical_path: if app.has_rich_guide() {
      format!("/govapps/{}", app.id)
    } else {
      "/govapps".to_owned()
    },
    share_path: Some(format!("/govapps/{}", app.id)),
    image: describe(&app).url(),
    r#type: "article".to_owned(),
    schema: "WebPage".to_owned(),
    parent: Some(("/govapps".to_owned(), "تطبيقات حكومية".to_owned())),
    modified: app.updated_at,
    main_entity: Some(software_entity(&app, &name, publisher_name.as_deref(), &description)),
    extra_graph,
    noindex: false,
    published: None,
    breadcrumb_label: None,
    parents: vec![],
  }))
}

pub async fn card(key: &str) -> laravel::Result<Option<RecordCard>> {
  if key.is_empty() || !KEY.is_match(key) {
    return Ok(None);
  }

  let app = find(key).await?;

  Ok(app.as_ref().map(describe))
}

async fn find(id: &str) -> laravel::Result<Option<GovApp>> {
  // PORT NOTE: `GovApp::not_trashed()` is the SoftDeletes scope that PHP adds to every `GovApp` query. It is written
  // out here, because soft deletes are hand-written on `GovApp` (DECISIONS.md, Database).
  GovApp::query()
    .with(GovApp::official_entity)
    .filter(GovApp::not_trashed())
    .filter(GovApp::id.eq(id))
    .filter(GovApp::is_active.eq(true))
    .first()
    .await
}

/// PHP `$links[$channel]` after `$links = is_array($app->links) ? $app->links : []`. `None` is a missing key.
fn link<'a>(app: &'a GovApp, channel: &str) -> Option<&'a Value> {
  app
    .links
    .as_ref()
    .filter(|links| links.is_array() || links.is_object())
    .and_then(|links| links.get(channel))
}

/// Tailor the HTML `<title>` to the verified distribution channels so search
/// results accurately reflect mobile stores vs web-only portals.
fn build_page_title(app: &GovApp, name: &str) -> String {
  let has_android = link(app, "android").is_some_and(php::truthy);
  let has_apple = link(app, "apple").is_some_and(php::truthy);
  let has_official = link(app, "official").is_some_and(php::truthy);

  if has_android && has_apple {
    return format!("{name}: التحميل الرسمي لأندرويد وآيفون ودليل الاستخدام | تطبيقات حكومية");
  }

  if (has_android || has_apple) && has_official {
    return format!("{name}: التحميل الرسمي والرابط المعتمد | تطبيقات حكومية");
  }

  if has_android {
    return format!("{name}: التحميل الرسمي لأندرويد ودليل الاستخدام | تطبيقات حكومية");
  }

  if has_apple {
    return format!("{name}: التحميل الرسمي لآيفون ودليل الاستخدام | تطبيقات حكومية");
  }

  if has_official {
    return format!("{name}: الرابط الرسمي ودليل الخدمات | تطبيقات حكومية");
  }

  format!("{name}: دليل الخدمات والروابط الرسمية | تطبيقات حكومية")
}

/// Build an actionable meta description (~140-158 chars) that leads with
/// verified store/domain channels and the app's primary value proposition.
fn build_meta_description(app: &GovApp, name: &str) -> String {
  let android_url = link(app, "android").and_then(Value::as_str).map_or("", php::trim);
  let apple_url = link(app, "apple").and_then(Value::as_str).map_or("", php::trim);
  let official_url = link(app, "official").and_then(Value::as_str).map_or("", php::trim);

  let has_android = !android_url.is_empty();
  let has_apple = !apple_url.is_empty();
  let mut official_host: Option<String> = None;
  if !official_url.is_empty() {
    let host = php::parse_url(official_url).and_then(|parts| parts.host);
    if let Some(host) = host.filter(|host| !host.is_empty()) {
      official_host = Some(php::preg_replace(&WWW, &host, ""));
    }
  }

  let summary = [&app.description_ar, &app.description, &app.overview_ar]
    .into_iter()
    .find_map(|text| text.as_deref().filter(|text| php::truthy_str(text)))
    .unwrap_or("");
  let summary = php::preg_replace(&SPACES, php::trim(summary), " ");

  if summary.is_empty() {
    return arabic::excerpt(Some(name), 158);
  }

  let android_host = if has_android {
    php::parse_url(android_url)
      .and_then(|parts| parts.host)
      .unwrap_or_default()
      .to_ascii_lowercase()
  } else {
    String::new()
  };
  let apple_host = if has_apple {
    php::parse_url(apple_url)
      .and_then(|parts| parts.host)
      .unwrap_or_default()
      .to_ascii_lowercase()
  } else {
    String::new()
  };

  let mut lead: Option<String> = None;
  if has_android && has_apple {
    if android_host == "play.google.com" && ["apps.apple.com", "itunes.apple.com"].contains(&apple_host.as_str()) {
      lead = Some(format!("حمّل {name} الرسمي عبر Google Play وApp Store:"));
    } else {
      lead = Some(format!("حمّل {name} الرسمي لأندرويد وآيفون:"));
    }
  } else if has_android {
    lead = Some(match &official_host {
      Some(official_host) => format!("حمّل {name} الرسمي لأندرويد أو افتح {official_host}:"),
      None => format!("حمّل {name} الرسمي لأندرويد:"),
    });
  } else if has_apple {
    lead = Some(match &official_host {
      Some(official_host) => format!("حمّل {name} الرسمي لآيفون أو افتح {official_host}:"),
      None => format!("حمّل {name} الرسمي لآيفون:"),
    });
  } else if let Some(official_host) = &official_host {
    lead = Some(format!("الرابط الرسمي عبر {official_host}:"));
  }

  let mut candidate = match lead {
    Some(lead) => format!("{lead} {summary}"),
    None => summary,
  };

  if candidate.chars().count() < 125 && app.has_rich_guide() {
    candidate = format!("{}، مع دليل الاستخدام والتحقق الرسمي.", php::rtrim_chars(&candidate, ".، "));
  }

  excerpt_word_safe(&candidate, 158)
}

fn excerpt_word_safe(text: &str, limit: i64) -> String {
  let clean = php::preg_replace(&SPACES, text, " ");
  let clean = php::trim(&clean);
  if i64::try_from(clean.chars().count()).unwrap_or(i64::MAX) <= limit {
    return clean.to_owned();
  }

  let mut slice = php::mb_substr(clean, 0, Some(limit - 1));
  let last_space = php::mb_strrpos(&slice, " ").and_then(|last_space| i64::try_from(last_space).ok());
  if let Some(last_space) = last_space
    && last_space >= php::float_to_int(limit as f64 * 0.7)
  {
    slice = php::mb_substr(&slice, 0, Some(last_space));
  }

  format!("{}…", php::rtrim_chars(&slice, " \t\n\r\0\x0B،؛:.ـ-"))
}

/// Build a Schema.org `SoftwareApplication` node for rich search snippets.
fn software_entity(app: &GovApp, name: &str, publisher_name: Option<&str>, description: &str) -> Value {
  let mut os: Vec<&str> = vec![];
  if link(app, "android").is_some_and(php::truthy) {
    os.push("Android");
  }
  if link(app, "apple").is_some_and(php::truthy) {
    os.push("iOS");
  }
  if link(app, "official").is_some_and(php::truthy) {
    os.push("Web");
  }

  let download_url = ["android", "apple", "official"]
    .into_iter()
    .find_map(|channel| link(app, channel).filter(|url| !url.is_null()));

  let mut entity = json!({
    "@type": "SoftwareApplication",
    "name": name,
    "alternateName": (php::truthy_str(&app.name) && app.name != name).then(|| app.name.clone()),
    "applicationCategory": "GovernmentService",
    "operatingSystem": (!os.is_empty()).then(|| os.join(", ")),
    "description": (!description.is_empty()).then_some(description),
    "image": app.icon.as_deref().filter(|icon| php::truthy_str(icon)),
    "downloadUrl": download_url,
    "offers": {
      "@type": "Offer",
      "price": "0",
      "priceCurrency": "SYP",
    },
    "publisher": publisher_name.filter(|publisher_name| php::truthy_str(publisher_name)).map(|publisher_name| json!({
      "@type": "GovernmentOrganization",
      "name": publisher_name,
    })),
  });
  if let Value::Object(entity) = &mut entity {
    entity.retain(|_, value| kept(value));
  }

  entity
}

/// Build a Schema.org `FAQPage` node from the app's verified Arabic FAQs.
fn faq_entity(app: &GovApp, canonical_path: &str) -> Option<Value> {
  // PHP `is_array($app->faqs) ? $app->faqs : []`: a list, or the values of a map.
  let faqs: Vec<&Value> = match &app.faqs {
    Some(Value::Array(faqs)) => faqs.iter().collect(),
    Some(Value::Object(faqs)) => faqs.values().collect(),
    _ => vec![],
  };
  let mut questions = vec![];
  for faq in faqs {
    if !(faq.is_array() || faq.is_object()) {
      continue;
    }
    let q = faq.get("q").map(php::value_to_string).unwrap_or_default();
    let q = php::trim(&q);
    let a = faq.get("a").map(php::value_to_string).unwrap_or_default();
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

  let config = laravel::config();
  let base = config.section::<Seo>().base_url.trim_end_matches('/').to_owned();

  Some(json!({
    "@type": "FAQPage",
    "@id": format!("{base}{canonical_path}#faq"),
    "mainEntity": questions,
  }))
}

fn describe(app: &GovApp) -> RecordCard {
  let mut pills = vec![];
  if link(app, "android").is_some_and(php::truthy) {
    pills.push(json!({ "label": "أندرويد" }));
  }
  if link(app, "apple").is_some_and(php::truthy) {
    pills.push(json!({ "label": "آيفون" }));
  }
  if link(app, "official").is_some_and(php::truthy) {
    pills.push(json!({ "label": "الموقع الرسمي" }));
  }

  let name = app
    .name_ar
    .clone()
    .filter(|name_ar| php::truthy_str(name_ar))
    .unwrap_or_else(|| app.name.clone());
  // Needs: official_entity. `resolve` and `find` load it.
  let publisher_name = app.official_entity.as_ref().map(|entity| {
    if php::truthy_str(&entity.name_ar) {
      entity.name_ar.clone()
    } else {
      entity.name.clone()
    }
  });

  // `array_filter` without a callback drops every falsy value, a "0" too.
  let mut person = json!({
    "name": publisher_name.filter(|publisher_name| php::truthy_str(publisher_name)).unwrap_or_else(|| app.name.clone()),
    "role": arabic::excerpt(
      [&app.description_ar, &app.description].into_iter().find_map(|text| text.as_deref().filter(|text| php::truthy_str(text))).or(Some("")),
      80,
    ),
    "image": app.icon.as_deref().filter(|icon| php::truthy_str(icon)),
  });
  if let Value::Object(fields) = &mut person {
    fields.retain(|_, value| php::truthy(value));
    // An empty PHP array prints `[]`, and the card version hashes the print (record_card.rs).
    if fields.is_empty() {
      person = json!([]);
    }
  }

  let model = json!({
    "kind": "split",
    "url": describes_cards::address(&format!("/govapps/{}", app.id)),
    "kicker": { "icon": "govapps", "label": "تطبيقات حكومية" },
    "pills": pills,
    "title": name,
    "person": person,
  });

  RecordCard {
    r#type: card_type().to_owned(),
    key: app.id.clone(),
    model,
    format: "png".to_owned(),
  }
}

/// The `array_filter` callback of `software_entity`: `$value !== null && $value !== '' && $value !== []`.
fn kept(value: &Value) -> bool {
  !(value.is_null()
    || value.as_str().is_some_and(str::is_empty)
    || value.as_array().is_some_and(Vec::is_empty)
    || value.as_object().is_some_and(Map::is_empty))
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Resolvers/GovAppPreview.php (319 lines)
//   confidence: medium
//   todos:      1
//   notes:      module with the resolver and card source contract of inertia.md section 6; seo_meta::remembered::<GovApp>(request, "govapp") (seo_meta.rs:280) and SeoRequest come from seo_meta.rs of the same wave; app.load_missing(GovApp::official_entity) stands in for the PHP lazy load (framework docs model-relationships.md, the macro makes it on a single model; verified.md 11.6 has only load, TODO); find adds GovApp::not_trashed() (PORT NOTE); the SPACES pattern adds U+180E to `\s` to match PCRE2, as arabic.rs does; links and faqs are Option<Value> read by key through link(); the Schema.org node and the card person are json! maps filtered with Map::retain (serde_json); an empty person prints [] as in PHP; excerpt_word_safe uses a let chain and php::rtrim_chars on bytes as PHP rtrim
//   review:     5 fixed, 0 rejected
