//! /muslim/prayer and /muslim/prayer/{city}: daily prayer times for Syria and each governorate.

use std::sync::LazyLock;

use regex::Regex;
use serde_json::{Value, json};

use crate::config::seo::Seo;
use crate::http::handlers::prayer;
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

static CITY_PATH: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^/muslim/prayer/([a-z0-9-]+)$#"));

static KEY: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/^[a-z0-9-]+$/"));

pub fn card_type() -> &'static str {
  "prayer-city"
}

pub fn fallback_card() -> &'static str {
  "muslim-prayer"
}

pub async fn resolve(_request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
  let base = {
    let config = laravel::config();
    let seo = config.section::<Seo>();

    seo.base_url.trim_end_matches('/').to_owned()
  };

  if path == "/muslim/prayer" {
    let Some(fixed) = seo_meta::fixed_page("/muslim/prayer")? else {
      return Ok(None);
    };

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
      extra_graph: vec![faq_entity(&format!("{base}/muslim/prayer"), None)],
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
  let now = laravel::now().in_tz(&php::value_to_string(&facts::syria()?["timezone"]))?;
  let month = php::to_int(&php::date_format(&now, "n"));
  let month_name = SYRIAN_MONTHS_AR.iter().find(|(number, _)| *number == month).map_or("", |(_, name)| *name);
  let month_label = php::trim(&format!("{month_name} {}", php::date_format(&now, "Y"))).to_owned();

  let mut fajr: Option<String> = None;
  let mut maghrib: Option<String> = None;

  // PORT NOTE: PHP `try { .. } catch (\Throwable)` is this `Ok` check: an `Err` keeps both times null. A panic is not
  // caught.
  // Fall back to the monthly timetable description when upstream timings are unavailable.
  if let Ok(today_prayer) = prayer::timings_for_governorate(&city_id, None).await {
    let timings = today_prayer.as_ref().map_or(&Value::Null, |today_prayer| &today_prayer["timings"]);
    if timings.is_array() || timings.is_object() {
      let raw_fajr = timings["Fajr"].as_str();
      let raw_maghrib = timings["Maghrib"].as_str();
      if let (Some(raw_fajr), Some(raw_maghrib)) = (raw_fajr, raw_maghrib)
        && !raw_fajr.is_empty()
        && !raw_maghrib.is_empty()
      {
        fajr = Some(php::substr(raw_fajr, 0, Some(5)).to_owned());
        maghrib = Some(php::substr(raw_maghrib, 0, Some(5)).to_owned());
      }
    }
  }

  let description = match (&fajr, &maghrib) {
    (Some(fajr), Some(maghrib)) => format!(
      "مواقيت الصلاة اليوم في {city_name} (الفجر {fajr} والمغرب {maghrib} بتوقيت سوريا): جدول أوقات الفجر والشروق والظهر والعصر والمغرب والعشاء لشهر {month_label} مع عدّاد الصلاة القادمة واتجاه القبلة."
    ),
    _ => format!(
      "مواقيت الصلاة اليومية والشهرية في {city_name} لشهر {month_label}: جدول أوقات الفجر والشروق والظهر والعصر والمغرب والعشاء بتوقيت سوريا مع عدّاد الصلاة القادمة واتجاه القبلة."
    ),
  };

  Ok(Some(Preview {
    title: format!("مواقيت الصلاة في {city_name} اليوم: أوقات الأذان وعدّاد الفجر والمغرب ({month_label})"),
    share_title: Some(format!("مواقيت الصلاة في {city_name} اليوم ({month_label})")),
    description,
    canonical_path: format!("/muslim/prayer/{city_id}"),
    image: describe(gov).url(),
    parent: Some(("/muslim/prayer".to_owned(), "مواقيت الصلاة".to_owned())),
    extra_graph: vec![faq_entity(&format!("{base}/muslim/prayer/{city_id}"), Some(city_name.as_str()))],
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

/// Build a Schema.org `FAQPage` node matching the verified Arabic FAQ block
/// rendered on `/muslim/prayer` and `/muslim/prayer/{city}`.
fn faq_entity(canonical_url: &str, city_name_ar: Option<&str>) -> Value {
  let ramadan_title = match city_name_ar {
    Some(city_name_ar) if !city_name_ar.is_empty() => format!("إمساكية رمضان 1448 هـ / 2027 م في {city_name_ar}"),
    _ => "إمساكية رمضان 1448 هـ / 2027 م في سوريا".to_owned(),
  };

  let ramadan_answer = format!("يمكنك تصفح جدول الشهر الكريم كاملاً مع مواعيد الإمساك والإفطار ونسخة مخصصة للطباعة في صفحة {ramadan_title}.");

  // (q, a)
  let items: [(&str, &str); 5] = [
    (
      "ما طريقة الحساب المعتمدة لمواقيت الصلاة في سوريا ولماذا؟",
      "نعتمد افتراضياً طريقة رابطة العالم الإسلامي (زاوية الفجر 18° وزاوية العشاء 17°)، لأنها المعيار الفلكي المتوافق مع التوقيت الرسمي المعتمد في المساجد السورية. ويمكنك تغيير طريقة الحساب من زر الإعدادات أعلاه إذا كنت تتبع مذهباً أو تقويماً آخر.",
    ),
    (
      "لماذا قد يختلف الوقت المعروض عن أذان المسجد القريب بدقيقة أو دقيقتين؟",
      "تُحسب المواقيت لإحداثيات مركز المحافظة، بينما تعتمد بعض المساجد والمواقيت الورقية هوامش احتياط (دقيقة إلى دقيقتين) أو تختلف قليلاً بحسب الموقع الجغرافي داخل المحافظة والارتفاع عن سطح البحر وتقريب الثواني.",
    ),
    (
      "ما علاقة وقت الإمساك بوقت صلاة الفجر؟",
      "وقت الإمساك تنبيه احتياطي يسبق أذان الفجر بنحو عشر دقائق لتذكير الصائم بقرب انتهاء وقت السحور، أما بداية الصيام شرعياً فتكون عند طلوع الفجر الصادق (وقت صلاة الفجر).",
    ),
    (
      "كيف يُحسب اتجاه القبلة للمحافظة؟",
      "يُحسب اتجاه القبلة هندسياً عبر مسار الدائرة العظمى من إحداثيات مركز المحافظة إلى الكعبة المشرفة في مكة المكرمة (21.4225° N, 39.8262° E)، وتُقاس الزاوية بالدرجات من الشمال الحقيقي باتجاه عقارب الساعة.",
    ),
    ("أين أجد إمساكية شهر رمضان المبارك كاملةً؟", ramadan_answer.as_str()),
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

pub async fn card(key: &str) -> laravel::Result<Option<RecordCard>> {
  if key.is_empty() || !KEY.is_match(key) {
    return Ok(None);
  }

  let gov = facts::governorate(key)?;

  Ok(gov.map(describe))
}

/// PORT NOTE: PHP `array<string, mixed> $gov` is a row of `facts::governorates()`, a `Value`.
fn describe(gov: &Value) -> RecordCard {
  RecordCard {
    r#type: card_type().to_owned(),
    key: php::value_to_string(&gov["id"]),
    model: json!({
      "kind": "split",
      "url": describes_cards::address(&format!("/muslim/prayer/{}", php::value_to_string(&gov["id"]))),
      "kicker": { "icon": "muslim", "label": "الركن الإسلامي" },
      "title": format!("مواقيت الصلاة في {}", php::value_to_string(&gov["name_ar"])),
      "subtitle": "الفجر · الشروق · الظهر · العصر · المغرب · العشاء",
      "art": { "type": "map", "highlight": php::value_to_string(&gov["id"]) },
    }),
    format: "png".to_owned(),
  }
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Resolvers/PrayerCityPreview.php (199 lines)
//   confidence: high
//   todos:      0
//   notes:      module with the resolver and card source contract of inertia.md section 6; the sync seo_meta::fixed_page(path: &str) -> laravel::Result<Option<Preview>> and SeoRequest come from seo_meta.rs of the same wave; PrayerController::timingsForGovernorate is http::handlers::prayer::timings_for_governorate(&str, None), async -> laravel::Result<Option<Value>>, and the catch of \Throwable is an if let Ok that skips an Err; now()->timezone($tz)->format(..) is php::date_format(&laravel::now().in_tz(&tz)?, ..) as in roznama_preview.rs; SYRIAN_MONTHS_AR is a slice of (number, name) pairs; describe is sync over a facts row (Value); let chain in the timings check
//   review:     1 fixed, 0 rejected
