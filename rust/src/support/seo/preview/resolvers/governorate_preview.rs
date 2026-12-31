//! /governorates/{id}: overview, governor, prayer, transit, crossings, places and numbers for one Syrian governorate.

use std::sync::LazyLock;

use regex::Regex;
use serde_json::{Value, json};

use crate::config::seo::Seo;
use crate::services::governorates::governorate_data_service::GovernorateDataService;
use crate::support::facts;
use crate::support::php;
use crate::support::seo::og::record_card::RecordCard;
use crate::support::seo::preview::describes_cards;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::seo_meta::SeoRequest;

static GOVERNORATE_PATH: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^/governorates/([a-z0-9-]+)$#"));

static KEY: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/^[a-z0-9-]+$/"));

static SY: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/^SY/i"));

pub fn card_type() -> &'static str {
  "governorate"
}

pub fn fallback_card() -> &'static str {
  "governorates"
}

pub async fn resolve(_request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
  let Some(m) = GOVERNORATE_PATH.captures(path) else {
    return Ok(None);
  };

  let Some(gov) = facts::governorate(&m[1])? else {
    return Ok(None);
  };

  let id = php::value_to_string(&gov["id"]);
  let name_ar = php::value_to_string(&gov["name_ar"]);
  let name_en = php::value_to_string(&gov["name_en"]);
  let centre_ar = GovernorateDataService::centre_ar(&id)?;
  let canonical_path = format!("/governorates/{id}");
  let config = laravel::config();
  let base = config.section::<Seo>().base_url.trim_end_matches('/').to_owned();
  let canonical_url = format!("{base}{canonical_path}");

  let description = format!(
    "دليل محافظة {name_ar} في سوريا (مركزها {centre_ar}): السكان، والمحافظ الحالي، وأرقام الطوارئ والأمن العام والدفاع المدني، ومواقيت الصلاة، والمواصلات والمعابر."
  );

  let icon_path = GovernorateDataService::icon_path(&id, true);

  let mut main_entity = json!({
    "@type": "AdministrativeArea",
    "name": format!("محافظة {name_ar}"),
    "alternateName": format!("{name_en} Governorate"),
    "url": canonical_url,
    "image": icon_path,
    "geo": {
      "@type": "GeoCoordinates",
      "latitude": php::num(php::value_to_float(&gov["lat"])),
      "longitude": php::num(php::value_to_float(&gov["lng"])),
    },
    "containedInPlace": {
      "@type": "Country",
      "name": "الجمهورية العربية السورية",
      "alternateName": "Syria",
    },
  });
  if let Value::Object(main_entity) = &mut main_entity {
    main_entity.retain(|_, v| kept(v));
  }

  // PORT NOTE: PHP `try { .. } catch (\Throwable)` around the lookup is the `Err` arm. A panic is not caught.
  // Never break metadata resolution if database lookups fail.
  let seo_context = match seo_context_for(&id).await {
    Ok(seo_context) => seo_context,
    Err(_) => json!({
      "governor": null,
      "population": null,
      "area_sqkm": null,
      "national_emergency": [],
      "phonebook": [],
      "has_imsakiya": false,
    }),
  };

  let mut extra_graph = vec![];
  let governor = &seo_context["governor"];
  if governor.is_array() || governor.is_object() {
    let mut same_as: Option<&str> = None;
    if let Some(source_url) = governor["source_url"].as_str()
      && source_url.starts_with("https://")
    {
      same_as = Some(source_url);
    }

    let portrait = match governor["portrait_url"].as_str() {
      Some(path) if !path.is_empty() && path.starts_with('/') => Value::String(format!("{base}{path}")),
      _ => governor["portrait_url"].clone(),
    };

    let mut person = json!({
      "@type": "Person",
      "@id": format!("{canonical_url}#governor"),
      "name": governor["name_ar"],
      "jobTitle": governor["title_ar"],
      "url": php::truthy(&governor["slug"]).then(|| format!("{base}/govtcvs/{}", php::value_to_string(&governor["slug"]))),
      "image": php::truthy(&portrait).then_some(&portrait),
      "sameAs": same_as,
      "worksFor": {
        "@type": "GovernmentOrganization",
        "@id": format!("{canonical_url}#organization"),
        "name": format!("محافظة {name_ar}"),
      },
    });
    if let Value::Object(person) = &mut person {
      person.retain(|_, v| kept(v));
    }
    extra_graph.push(person);
  }

  let contact_points = build_contact_points(&name_ar, &seo_context["national_emergency"], &seo_context["phonebook"]);

  if !contact_points.is_empty() {
    extra_graph.push(json!({
      "@type": "GovernmentOrganization",
      "@id": format!("{canonical_url}#organization"),
      "name": format!("محافظة {name_ar}"),
      "url": canonical_url,
      "areaServed": {
        "@type": "AdministrativeArea",
        "name": format!("محافظة {name_ar}"),
      },
      "contactPoint": contact_points,
    }));
  }

  // PHP `$seoContext + ['national_id_prefix' => ..]`: the key of the context wins when it has one.
  let mut context = seo_context.clone();
  if let Value::Object(context) = &mut context {
    let national_id_prefix = match gov.get("national_id_prefix").filter(|prefix| !prefix.is_null()) {
      Some(prefix) => php::value_to_string(prefix),
      None => php::preg_replace(&SY, &gov.get("pcode").map(php::value_to_string).unwrap_or_default(), ""),
    };
    context.entry("national_id_prefix").or_insert(Value::String(national_id_prefix));
  }
  extra_graph.push(faq_entity(&canonical_url, &name_ar, &centre_ar, &context));

  Ok(Some(Preview {
    title: format!("محافظة {name_ar}: السكان والمحافظ وأرقام الطوارئ ومواقيت الصلاة | محافظات سوريا"),
    share_title: Some(format!("محافظة {name_ar}")),
    description,
    canonical_path,
    image: describe(gov)?.url(),
    parent: Some(("/governorates".to_owned(), "محافظات سوريا".to_owned())),
    main_entity: Some(main_entity),
    extra_graph,
    r#type: "website".to_owned(),
    noindex: false,
    schema: "WebPage".to_owned(),
    share_path: None,
    published: None,
    modified: None,
    breadcrumb_label: None,
    parents: vec![],
  }))
}

/// PHP `app(GovernorateDataService::class)->seoContextFor($id)`, the body of the `try` in `resolve`.
///
/// PORT NOTE: the context is read as the PHP array was, by key, so it goes through `serde_json::to_value` here.
async fn seo_context_for(id: &str) -> laravel::Result<Value> {
  let service = laravel::resolve::<GovernorateDataService>().await?;
  let seo_context = service.seo_context_for(id).await?;

  Ok(serde_json::to_value(seo_context)?)
}

/// Build Schema.org ContactPoint entries for national emergency shortcodes and
/// top local governorate security/service numbers.
fn build_contact_points(name_ar: &str, national_emergency: &Value, local_phonebook: &Value) -> Vec<Value> {
  let mut points = vec![];

  for item in national_emergency.as_array().into_iter().flatten().take(8) {
    points.push(json!({
      "@type": "ContactPoint",
      "contactType": "emergency",
      "name": item["name_ar"],
      "telephone": item["number"],
      "areaServed": format!("محافظة {name_ar}"),
      "availableLanguage": ["ar"],
    }));
  }

  for item in local_phonebook.as_array().into_iter().flatten().take(5) {
    points.push(json!({
      "@type": "ContactPoint",
      "contactType": "customer service",
      "name": item["name_ar"],
      "telephone": item["number"],
      "areaServed": format!("محافظة {name_ar}"),
      "availableLanguage": ["ar"],
    }));
  }

  points
}

/// Build a Schema.org `FAQPage` node (`#faq`) with verified governorate-specific Q&As.
fn faq_entity(canonical_url: &str, name_ar: &str, centre_ar: &str, context: &Value) -> Value {
  // (q, a)
  let mut items: Vec<(String, String)> = vec![];

  // 1. Emergency, security, and local service numbers
  let phonebook: &[Value] = context["phonebook"].as_array().map_or(&[], Vec::as_slice);
  let local_count = phonebook.len();
  let mut emergency_answer = format!(
    "تعمل أرقام الطوارئ والشكاوى السريعة الموحّدة في محافظة {name_ar} على مدار الساعة: 110 للإسعاف السريع، و112 لشرطة النجدة، و113 للإطفاء والدفاع المدني، و115 لشرطة المرور، و130 لعمليات الأمن الداخلي، و133 للهلال الأحمر العربي السوري، و188 لحرائق الغابات، و119 لشكاوى التموين وحماية المستهلك."
  );
  if local_count > 0 {
    let sample_parts: Vec<String> = phonebook
      .iter()
      .take(2)
      .map(|row| format!("{} ({})", php::value_to_string(&row["name_ar"]), php::value_to_string(&row["number"])))
      .collect();
    let samples_text = sample_parts.join("، و");
    let count_label = format_local_phone_count(i64::try_from(local_count).unwrap_or(i64::MAX));
    emergency_answer.push_str(&format!(
      " كما تضم الصفحة {count_label} للجهات الأمنية والخدمية في المحافظة، منها: {samples_text}، إضافة إلى رابط تطبيق استجابة الرسمي لبلاغات الطوارئ ودليل الهاتف السوري."
    ));
  } else {
    emergency_answer.push_str(" ويمكن تصفح أرقام الجهات الرسمية والخدمية عبر دليل الهاتف السوري أو تقديم البلاغات عبر تطبيق استجابة الرسمي.");
  }

  items.push((
    format!("ما أرقام الطوارئ والأمن العام والدفاع المدني في محافظة {name_ar}؟"),
    emergency_answer,
  ));

  // 2. Administrative centre, population, and area
  let population = &context["population"];
  let population_is_array = population.is_array() || population.is_object();
  let area_sq_km = &context["area_sqkm"];
  let mut centre_answer = format!("المركز الإداري لمحافظة {name_ar} هو مدينة {centre_ar}.");
  if population_is_array && php::value_to_float(&population["value"]) > 0.0 {
    let formatted_pop = php::number_format(php::value_to_int(&population["value"]) as f64, 0, ".", ",");
    let year_suffix = if php::truthy(&population["year"]) {
      format!(" وفق تقدير عام {}", php::value_to_string(&population["year"]))
    } else {
      String::new()
    };
    centre_answer.push_str(&format!(" ويُقدَّر عدد سكان المحافظة بنحو {formatted_pop} نسمة{year_suffix}."));
  }
  if !area_sq_km.is_null() && php::value_to_float(area_sq_km) > 0.0 {
    let formatted_area = php::number_format(php::value_to_float(area_sq_km), 0, ".", ",");
    centre_answer.push_str(&format!(" وتبلغ مساحتها التقريبية {formatted_area} كيلومتراً مربعاً."));
  }

  items.push((
    if population_is_array {
      format!("ما المركز الإداري لمحافظة {name_ar} وكم يبلغ عدد سكانها؟")
    } else {
      format!("ما المركز الإداري لمحافظة {name_ar} وما مساحتها التقريبية؟")
    },
    centre_answer,
  ));

  // 3. Current governor (when well-sourced)
  let governor = &context["governor"];
  if governor.is_array() || governor.is_object() {
    items.push((
      format!("من هو محافظ {name_ar} الحالي؟"),
      format!(
        "محافظ {name_ar} الحالي هو {} ({})، وتُحدَّث بيانات المحافظ والنواب والمعاونين استناداً إلى المصادر الرسمية وسجل السير الذاتية للمسؤولين.",
        php::value_to_string(&governor["name_ar"]),
        php::value_to_string(&governor["title_ar"]),
      ),
    ));
  }

  // 4. National ID civil-registry governorate prefix
  let national_id_prefix = php::value_to_string(&context["national_id_prefix"]);
  let national_id_prefix = php::trim(&national_id_prefix);
  if !national_id_prefix.is_empty() {
    items.push((
      format!("ما هو رمز محافظة {name_ar} في الرقم الوطني السوري؟"),
      format!(
        "رمز محافظة {name_ar} في الرقم الوطني السوري هو {national_id_prefix}، ويمثّل أول رقمين من الرقم الوطني للقيود المدنية المُنشأة في المحافظة قبل تطبيق نظام أمانة سورية الواحدة بموجب القانون رقم 13 لعام 2021، علماً بأن القيود المسجّلة لأول مرة بعد تطبيق النظام الموحّد قد لا تحمل رمز محافظة محدّداً."
      ),
    ));
  }

  // 5. Prayer times, Ramadan imsakiya, and transit links
  let prayer_clause = if php::truthy(&context["has_imsakiya"]) {
    "مواقيت الصلاة اليومية والجدول الشهري واتجاه القبلة وإمساكية شهر رمضان المبارك"
  } else {
    "مواقيت الصلاة اليومية والجدول الشهري واتجاه القبلة"
  };
  items.push((
    format!("أين أجد مواقيت الصلاة والمواصلات في محافظة {name_ar}؟"),
    format!("توفر صفحة محافظة {name_ar} {prayer_clause}، إضافة إلى خطوط المواصلات العامة والمعابر الحدودية والأماكن المسجّلة في المحافظة."),
  ));

  let questions: Vec<Value> = items
    .iter()
    .map(|(q, a)| {
      json!({
        "@type": "Question",
        "name": q,
        "acceptedAnswer": {
          "@type": "Answer",
          "text": a,
        },
      })
    })
    .collect();

  json!({
    "@type": "FAQPage",
    "@id": format!("{canonical_url}#faq"),
    "mainEntity": questions,
  })
}

fn format_local_phone_count(count: i64) -> String {
  if count == 1 {
    return "رقماً محلياً واحداً".to_owned();
  }
  if count == 2 {
    return "رقمين محليين".to_owned();
  }
  let mod100 = count % 100;
  if (3..=10).contains(&mod100) {
    return format!("{count} أرقام محلية");
  }
  if mod100 == 0 || mod100 == 1 || mod100 == 2 {
    return format!("{count} رقم محلي");
  }

  format!("{count} رقماً محلياً")
}

pub async fn card(key: &str) -> laravel::Result<Option<RecordCard>> {
  if key.is_empty() || !KEY.is_match(key) {
    return Ok(None);
  }

  let gov = facts::governorate(key)?;

  gov.map(describe).transpose()
}

fn describe(gov: &Value) -> laravel::Result<RecordCard> {
  let id = php::value_to_string(&gov["id"]);
  let name_ar = php::value_to_string(&gov["name_ar"]);
  let centre_ar = GovernorateDataService::centre_ar(&id)?;

  Ok(RecordCard {
    r#type: card_type().to_owned(),
    key: id.clone(),
    model: json!({
      "kind": "split",
      "url": describes_cards::address(&format!("/governorates/{id}")),
      "kicker": { "icon": "governorates", "label": "محافظات سوريا" },
      "pills": [
        { "label": format!("مركزها {centre_ar}") },
      ],
      "title": format!("محافظة {name_ar}"),
      "subtitle": "السكان · المحافظ · أرقام الطوارئ · مواقيت الصلاة والخدمات",
      // The governorate filled on the map of Syria.
      "art": { "type": "map", "highlight": id },
    }),
    format: "png".to_owned(),
  })
}

/// The `array_filter` callback of the Schema.org nodes: `$v !== null && $v !== ''`.
fn kept(value: &Value) -> bool {
  !(value.is_null() || value.as_str().is_some_and(str::is_empty))
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Resolvers/GovernoratePreview.php (346 lines)
//   confidence: medium
//   todos:      0
//   notes:      module with the resolver and card source contract of inertia.md section 6; GovernorateDataService is the #[singleton] of governorate_data_service.rs (same wave, read from its file): centre_ar(&str) -> laravel::Result<String> and icon_path(&str, bool) -> Option<String> are associated functions, seo_context_for(&self, &str) is async and gives a Serialize SeoContext, taken through laravel::resolve::<T>().await? (the form of services/polls/poll_editor.rs and transit_cities.rs) and turned into a serde_json::Value so the code reads the PHP keys (PORT NOTE); describe returns laravel::Result because centre_ar does; (float) lat and lng go through php::num; number_format is php::number_format(.., 0, ".", ","); let chains; Map::retain and Map::entry(..).or_insert(..) are serde_json (verified.md line 2161 has entry(..).or_insert_with(..) on the same Map); SeoRequest comes from seo_meta.rs of the same wave
//   review:     0 fixed, 1 rejected
