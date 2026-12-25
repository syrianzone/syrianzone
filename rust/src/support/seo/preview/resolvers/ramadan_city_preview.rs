//! /muslim/ramadan and /muslim/ramadan/{city}: Ramadan 1448 / 2027 imsakiya for Syria and each governorate.

use std::sync::LazyLock;

use regex::Regex;
use serde_json::{Value, json};

use crate::config::seo::Seo;
use crate::support::facts;
use crate::support::php;
use crate::support::seo::og::record_card::RecordCard;
use crate::support::seo::preview::describes_cards;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::seo_meta::{self, SeoRequest};

/// PORT NOTE: PHP `[1 => '..', ..]`, month number to name. A lookup is `.find(|(number, _)| *number == n)`.
const SYRIAN_MONTHS_AR: &[(i64, &str)] = &[
  (1, "كانون الثاني"),
  (2, "شباط"),
  (3, "آذار"),
  (4, "نيسان"),
  (5, "أيار"),
  (6, "حزيران"),
  (7, "تموز"),
  (8, "آب"),
  (9, "أيلول"),
  (10, "تشرين الأول"),
  (11, "تشرين الثاني"),
  (12, "كانون الأول"),
];

/// PHP `[]`: what `imsakiya_data` returns when the file does not read, and the `meta` of a file that has none.
static NO_IMSAKIYA: Value = Value::Array(Vec::new());

static CITY_PATH: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^/muslim/ramadan/([a-z0-9-]+)$#"));

static ISO_DATE: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/^(\d{4})-(\d{2})-(\d{2})$/"));

static KEY: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/^[a-z0-9-]+$/"));

pub fn card_type() -> &'static str {
  "ramadan"
}

pub fn fallback_card() -> &'static str {
  "ramadan"
}

pub async fn resolve(_request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
  let base = {
    let config = laravel::config();
    let seo = config.section::<Seo>();

    seo.base_url.trim_end_matches('/').to_owned()
  };

  if path == "/muslim/ramadan" {
    let Some(fixed) = seo_meta::fixed_page("/muslim/ramadan")? else {
      return Ok(None);
    };

    let imsakiya = imsakiya_data();
    let meta = if imsakiya["meta"].is_array() || imsakiya["meta"].is_object() {
      &imsakiya["meta"]
    } else {
      &NO_IMSAKIYA
    };
    let start_label = format_syrian_date(&meta["expected_start_date"], "8 شباط 2027");
    let end_label = format_syrian_date(&meta["expected_end_date"], "8 آذار 2027");
    let days_count = meta["days_count"].as_i64().unwrap_or(29);

    return Ok(Some(Preview {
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
      extra_graph: vec![faq_entity(
        &format!("{base}/muslim/ramadan"),
        None,
        &start_label,
        &end_label,
        days_count,
        None,
        None,
      )],
      breadcrumb_label: fixed.breadcrumb_label,
      parents: fixed.parents,
    }));
  }

  let Some(m) = CITY_PATH.captures(path) else {
    return Ok(None);
  };

  let Some(gov) = facts::governorate(&m[1])? else {
    return Ok(None);
  };

  let city_id = php::value_to_string(&gov["id"]);
  let city_name = php::value_to_string(&gov["name_ar"]);

  let imsakiya = imsakiya_data();
  let meta = if imsakiya["meta"].is_array() || imsakiya["meta"].is_object() {
    &imsakiya["meta"]
  } else {
    &NO_IMSAKIYA
  };
  let start_label = format_syrian_date(&meta["expected_start_date"], "8 شباط 2027");
  let end_label = format_syrian_date(&meta["expected_end_date"], "8 آذار 2027");
  let days_count = meta["days_count"].as_i64().unwrap_or(29);

  let day1 = &imsakiya["governorates"][city_id.as_str()][0];
  let day1_is_array = day1.is_array() || day1.is_object();
  let day1_fajr = day1["fajr"].as_str().filter(|fajr| day1_is_array && !fajr.is_empty());
  let day1_maghrib = day1["maghrib"].as_str().filter(|maghrib| day1_is_array && !maghrib.is_empty());

  let description = match (day1_fajr, day1_maghrib) {
    (Some(day1_fajr), Some(day1_maghrib)) => format!(
      "إمساكية رمضان 1448 هـ / 2027 م في {city_name} بتوقيت سوريا (غرة الشهر المتوقعة {start_label}، فجر اليوم الأول {day1_fajr} والإفطار {day1_maghrib}): جدول الإمساك والفجر والشروق والظهر والعصر والمغرب والعشاء يومياً مع عدّاد حي ونسخة للطباعة."
    ),
    _ => format!(
      "إمساكية شهر رمضان المبارك 1448 هـ / 2027 م في {city_name} بتوقيت سوريا: جدول الإمساك والفجر والشروق والظهر والعصر والمغرب (الإفطار) والعشاء يومياً مع عدّاد حي ونسخة للطباعة."
    ),
  };

  Ok(Some(Preview {
    title: format!("إمساكية رمضان 1448 / 2027 في {city_name}: مواعيد الإمساك والإفطار والفجر والمغرب"),
    share_title: Some(format!("إمساكية رمضان 2027 في {city_name}")),
    description,
    canonical_path: format!("/muslim/ramadan/{city_id}"),
    image: describe(gov).url(),
    parent: Some(("/muslim/ramadan".to_owned(), "إمساكية رمضان 1448 هـ / 2027 م".to_owned())),
    extra_graph: vec![faq_entity(
      &format!("{base}/muslim/ramadan/{city_id}"),
      Some(city_name.as_str()),
      &start_label,
      &end_label,
      days_count,
      day1_fajr,
      day1_maghrib,
    )],
    r#type: "website".to_owned(),
    noindex: false,
    schema: "WebPage".to_owned(),
    share_path: None,
    published: None,
    modified: None,
    main_entity: None,
    breadcrumb_label: None,
    parents: vec![],
  }))
}

/// Build a Schema.org `FAQPage` node matching the verified Arabic FAQ section
/// rendered on `/muslim/ramadan` and `/muslim/ramadan/{city}`.
fn faq_entity(
  canonical_url: &str,
  city_name_ar: Option<&str>,
  start_label: &str,
  end_label: &str,
  days_count: i64,
  day1_fajr: Option<&str>,
  day1_maghrib: Option<&str>,
) -> Value {
  let is_city = city_name_ar.is_some_and(|city_name_ar| !city_name_ar.is_empty());
  let city_name_ar = city_name_ar.unwrap_or("");

  let calc_question = if is_city {
    format!("كيف تُحسب مواعيد الفجر والمغرب (الإفطار) في إمساكية {city_name_ar}؟")
  } else {
    "كيف تُحسب مواعيد الفجر والمغرب (الإفطار) في إمساكية سوريا؟".to_owned()
  };

  let calc_answer = match (is_city, day1_fajr, day1_maghrib) {
    (true, Some(day1_fajr), Some(day1_maghrib)) => format!(
      "تُحسب مواعيد الإمساك والفجر والشروق والظهر والعصر والمغرب والعشاء لإحداثيات مركز {city_name_ar} وفق طريقة رابطة العالم الإسلامي (زاوية الفجر 18° وزاوية العشاء 17°) بتوقيت دمشق. وفي اليوم الأول المتوقع يبدأ الفجر الساعة {day1_fajr} ويحين الإفطار (المغرب) الساعة {day1_maghrib}."
    ),
    (true, _, _) => format!(
      "تُحسب مواعيد الإمساك والفجر والشروق والظهر والعصر والمغرب والعشاء لإحداثيات مركز {city_name_ar} وفق طريقة رابطة العالم الإسلامي (زاوية الفجر 18° وزاوية العشاء 17°) بتوقيت دمشق (Asia/Damascus)."
    ),
    _ => "تُحسب مواعيد الإمساك والفجر والشروق والظهر والعصر والمغرب والعشاء لكل محافظة وفق إحداثيات مركزها وطريقة رابطة العالم الإسلامي (زاوية الفجر 18° وزاوية العشاء 17°) بتوقيت دمشق (Asia/Damascus).".to_owned(),
  };

  let print_question = if is_city {
    format!("كيف أطبع إمساكية رمضان 1448 هـ / 2027 م في {city_name_ar}؟")
  } else {
    "هل تتوفر نسخة قابلة للطباعة من إمساكية كل محافظة؟".to_owned()
  };

  let print_answer = if is_city {
    format!(
      "اضغط زر «طباعة الإمساكية» أعلى الجدول للحصول على نسخة منسّقة للطباعة أو الحفظ بصيغة PDF، كما يمكنك متابعة أوقات الأذان اليومية والعدّاد الحي في صفحة مواقيت الصلاة في {city_name_ar}."
    )
  } else {
    "نعم، اختر محافظتك من القائمة أعلاه لفتح جدول الشهر الكامل، ثم اضغط زر «طباعة الإمساكية» للحصول على نسخة منسّقة للطباعة أو الحفظ بصيغة PDF."
      .to_owned()
  };

  let start_answer = format!(
    "تشير الحسابات الفلكية إلى أن غرة شهر رمضان 1448 هـ توافق يوم الاثنين {start_label}، ويستمر الشهر {days_count} يوماً حتى {end_label}. وتبقى بداية الصيام ونهايته خاضعتين لإعلان تحرّي الهلال الرسمي في سوريا، فقد يتقدم اليوم الأول أو يتأخر يوماً واحداً."
  );

  // (q, a)
  let items: [(&str, &str); 4] = [
    ("متى يبدأ شهر رمضان 1448 هـ / 2027 م في سوريا؟", start_answer.as_str()),
    (
      "ما الفرق بين وقت الإمساك ووقت صلاة الفجر في الإمساكية؟",
      "وقت الإمساك تنبيه احتياطي يسبق أذان الفجر بعشر دقائق لتذكير الصائم بقرب انتهاء وقت السحور، أما بداية الصيام شرعياً فتكون عند طلوع الفجر الصادق (وقت أذان الفجر).",
    ),
    (calc_question.as_str(), calc_answer.as_str()),
    (print_question.as_str(), print_answer.as_str()),
  ];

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

/// PORT NOTE: PHP returned the array of `Facts::imsakiya(1448)`, or `[]` when it threw. The file is read once and
/// kept, so this is a reference to it, and `NO_IMSAKIYA` stands for the `[]`.
fn imsakiya_data() -> &'static Value {
  facts::imsakiya(1448).unwrap_or(&NO_IMSAKIYA)
}

fn format_syrian_date(iso_date: &Value, fallback: &str) -> String {
  let Some(m) = iso_date.as_str().and_then(|iso_date| ISO_DATE.captures(iso_date)) else {
    return fallback.to_owned();
  };

  let month = SYRIAN_MONTHS_AR
    .iter()
    .find(|(number, _)| *number == php::to_int(&m[2]))
    .map(|(_, name)| *name);
  let Some(month) = month else {
    return fallback.to_owned();
  };

  format!("{} {month} {}", php::to_int(&m[3]), &m[1])
}

pub async fn card(key: &str) -> laravel::Result<Option<RecordCard>> {
  if key.is_empty() || !KEY.is_match(key) {
    return Ok(None);
  }

  let gov = facts::governorate(key)?;

  Ok(gov.map(describe))
}

/// PORT NOTE: PHP `array<string, mixed> $gov` is a row of `facts::governorates()`, a `Value`.
fn describe(gov: &Value) -> RecordCard {
  let id = php::value_to_string(&gov["id"]);
  let image = photo_for(&id);

  let mut model = json!({
    "kind": "photo",
    "url": describes_cards::address(&format!("/muslim/ramadan/{id}")),
    "kicker": { "icon": "muslim", "label": "الركن الإسلامي" },
    "pills": [
      { "label": "رمضان 1448 هـ / 2027 م", "glyph": "Calendar" },
      { "label": php::value_to_string(&gov["name_ar"]), "glyph": "MapPin" },
    ],
    "title": format!("إمساكية رمضان 2027 في {}", php::value_to_string(&gov["name_ar"])),
    "art": { "type": "icon", "icon": "muslim" },
  });

  if let Some(image) = &image {
    model["photo"] = json!(image);
  }

  RecordCard {
    r#type: card_type().to_owned(),
    key: id,
    model,
    format: if image.is_some() { "jpg" } else { "png" }.to_owned(),
  }
}

fn photo_for(governorate_id: &str) -> Option<String> {
  // PORT NOTE: PHP `try { .. } catch (\Throwable)` is the `Err` arm. A panic is not caught.
  let Ok(images) = facts::ramadan_images() else {
    return None;
  };

  let file = images.get(governorate_id).and_then(|row| row["file"].as_str());
  let file = file.filter(|file| !file.is_empty())?;

  // PERF(port): `is_file` is a blocking stat on every call, as in PHP.
  laravel::config()
    .app
    .public_path(file.trim_start_matches('/'))
    .is_file()
    .then(|| file.to_owned())
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Resolvers/RamadanCityPreview.php (267 lines)
//   confidence: medium
//   todos:      0
//   notes:      module with the resolver and card source contract of inertia.md section 6; the sync seo_meta::fixed_page(path: &str) -> laravel::Result<Option<Preview>> and SeoRequest come from seo_meta.rs of the same wave; imsakiya_data returns &'static Value (facts::imsakiya) or a static empty list for the PHP [] of the catch; is_int is Value::as_i64; the PHP `?? null` reads are Value indexing, which gives Null for a missing key or a non-object; faq_entity has the seven PHP parameters (clippy's limit is seven); photo_for reads public_path through laravel::config().app.public_path(..) (inertia.md section 6) and Path::is_file; describe is sync over a facts row (Value); SYRIAN_MONTHS_AR is a slice of (number, name) pairs; static NO_IMSAKIYA: Value = Value::Array(Vec::new()) relies on a const Vec::new
//   review:     1 fixed, 0 rejected
