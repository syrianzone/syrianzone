//! Assembles server-rendered data for `/governorates` and `/governorates/{id}`
//! purely from existing site data sources (never duplicating them) plus the
//! sourced governor fallback in `resources/data/governorates/governors.json`.
//!
//! PORT NOTE: the array shapes of the PHP docblocks are the structs at the end of this file, with the keys in the PHP
//! order. Every method that reads `facts`, the geometry or the database returns `laravel::Result`, because those
//! readers do (PHP threw there).

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, LazyLock, Mutex, PoisonError};

use indexmap::IndexMap;
use laravel::cache;
use laravel::container::singleton;
use laravel::db::{self, col};
use laravel::prelude::*;
use laravel::time::civil::Date;
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::http::handlers::prayer;
use crate::models::govt_official::GovtOfficial;
use crate::models::govt_tenure::GovtTenure;
use crate::models::promise_speaker::PromiseSpeaker;
use crate::services::governorates::governorate_geometry::{self, SvgMap};
use crate::services::places::place_governorates::PlaceGovernorates;
use crate::services::places::place_urls;
use crate::services::wildlife::wildlife_data::{self, GovernorateSpecies};
use crate::support::{arabic_search, eloquent, facts, php};

// PORT NOTE: the private class constants are module constants, read with `lookup`. A module constant keeps the
// elided lifetimes `'static`.

/// Administrative centre city (مركز المحافظة) for each of the 14 governorates.
const CENTRES_AR: &[(&str, &str)] = &[
  ("damascus", "دمشق"),
  ("rural-damascus", "دوما"),
  ("aleppo", "حلب"),
  ("homs", "حمص"),
  ("hama", "حماة"),
  ("latakia", "اللاذقية"),
  ("tartus", "طرطوس"),
  ("idlib", "إدلب"),
  ("deir-ez-zor", "دير الزور"),
  ("raqqa", "الرقة"),
  ("hasakah", "الحسكة"),
  ("daraa", "درعا"),
  ("sweida", "السويداء"),
  ("quneitra", "القنيطرة"),
];

/// Governorate landmark icon filenames under `public/syid-assets/icons/governorates/{with-frame,no-frame}/`,
/// matching `/syid` (`SyidClient.tsx`).
#[rustfmt::skip]
const ICON_ARTWORK: &[(&str, IconArtwork)] = &[
  ("damascus", IconArtwork { file: "damascus-sword.svg", landmark_ar: "السيف الدمشقي" }),
  ("rural-damascus", IconArtwork { file: "rif-dimashq-ghouta.svg", landmark_ar: "غوطة ريف دمشق" }),
  ("aleppo", IconArtwork { file: "aleppo-citadel.svg", landmark_ar: "قلعة حلب" }),
  ("homs", IconArtwork { file: "homs-clock.svg", landmark_ar: "ساعة حمص" }),
  ("hama", IconArtwork { file: "hama-norias.svg", landmark_ar: "نواعير حماة" }),
  ("latakia", IconArtwork { file: "latakia-triumph-arch.svg", landmark_ar: "قوس النصر" }),
  ("tartus", IconArtwork { file: "tartous-arwad.svg", landmark_ar: "جزيرة أرواد" }),
  ("idlib", IconArtwork { file: "idlib-ruweiha.svg", landmark_ar: "رويحة إدلب" }),
  ("deir-ez-zor", IconArtwork { file: "deir-ez-zor-bridge.svg", landmark_ar: "الجسر المعلق" }),
  ("raqqa", IconArtwork { file: "raqqa-baghdad-gate.svg", landmark_ar: "بوابة بغداد" }),
  ("hasakah", IconArtwork { file: "hasakah-ain-diwar.svg", landmark_ar: "جسر عين ديوار" }),
  ("daraa", IconArtwork { file: "daraa-omari-mosque.svg", landmark_ar: "المسجد العمري" }),
  ("sweida", IconArtwork { file: "sweida-qanawat.svg", landmark_ar: "قنوات السويداء" }),
  ("quneitra", IconArtwork { file: "quneitra-beit-saida.svg", landmark_ar: "بيت صيدا" }),
];

/// Verified official Syrian national 3-digit emergency shortcodes, used as a
/// fallback when the phonebook table has no active national emergency rows.
const DEFAULT_NATIONAL_EMERGENCY: &[NationalShortcode] = &[
  NationalShortcode {
    id: "national-ambulance-110",
    name_ar: "الإسعاف السريع والطوارئ الصحية",
    category_ar: "أرقام الطوارئ والشكاوى الموحّدة",
    number: "110",
    is_whatsapp: false,
    source_url: Some("https://t.me/SyrMOfH/15042"),
  },
  NationalShortcode {
    id: "national-police-112",
    name_ar: "شرطة النجدة",
    category_ar: "أرقام الطوارئ والشكاوى الموحّدة",
    number: "112",
    is_whatsapp: false,
    source_url: Some("https://t.me/DamascusGov1/13843"),
  },
  NationalShortcode {
    id: "national-fire-113",
    name_ar: "الإطفاء والدفاع المدني",
    category_ar: "أرقام الطوارئ والشكاوى الموحّدة",
    number: "113",
    is_whatsapp: false,
    source_url: Some("https://t.me/DamascusGov1/13843"),
  },
  NationalShortcode {
    id: "national-traffic-115",
    name_ar: "شرطة المرور وحوادث السير",
    category_ar: "أرقام الطوارئ والشكاوى الموحّدة",
    number: "115",
    is_whatsapp: false,
    source_url: Some("https://t.me/DamascusGov1/13843"),
  },
  NationalShortcode {
    id: "national-security-130",
    name_ar: "عمليات الأمن الداخلي للبلاغات الأمنية",
    category_ar: "أرقام الطوارئ والشكاوى الموحّدة",
    number: "130",
    is_whatsapp: false,
    source_url: Some("https://t.me/TartusGov1/24702"),
  },
  NationalShortcode {
    id: "national-red-crescent-133",
    name_ar: "الهلال الأحمر العربي السوري",
    category_ar: "أرقام الطوارئ والشكاوى الموحّدة",
    number: "133",
    is_whatsapp: false,
    source_url: Some("https://t.me/HomsGov1/5459"),
  },
  NationalShortcode {
    id: "national-wildfire-188",
    name_ar: "الإبلاغ عن حرائق الغابات والأحراج (مجاني)",
    category_ar: "أرقام الطوارئ والشكاوى الموحّدة",
    number: "188",
    is_whatsapp: false,
    source_url: Some("https://t.me/SyrMOfA/4966"),
  },
  NationalShortcode {
    id: "national-consumer-119",
    name_ar: "شكاوى التموين وحماية المستهلك (مجاني)",
    category_ar: "أرقام الطوارئ والشكاوى الموحّدة",
    number: "119",
    is_whatsapp: false,
    source_url: Some("https://t.me/SyMOEAI/7362"),
  },
];

/// Major district cities and towns per governorate for matching localized
/// phonebook entries (e.g. security operations or civil defense branches)
/// without blurring دمشق and ريف دمشق.
#[rustfmt::skip]
const GOVERNORATE_DISTRICTS: &[(&str, &[&str])] = &[
  ("damascus", &[]),
  ("rural-damascus", &[
    "دوما", "جرمانا", "داريا", "التل", "قطنا", "النبك", "يبرود", "الزبداني", "قدسيا",
    "حرستا", "عربين", "سقبا", "صحنايا", "الكسوة", "معضمية الشام",
    "douma", "jaramana", "darayya", "qatana", "nabk", "yabroud", "zabadani", "qudsaya",
  ]),
  ("aleppo", &[
    "منبج", "عفرين", "أعزاز", "اعزاز", "الباب", "جرابلس", "عين العرب", "السفيرة", "الأتارب",
    "manbij", "afrin", "azaz", "al bab", "jarablus", "kobani",
  ]),
  ("homs", &[
    "تدمر", "القصير", "تلكلخ", "الرستن", "تلبيسة", "المخرم",
    "palmyra", "tadmur", "qusayr", "talkalakh", "rastan",
  ]),
  ("hama", &[
    "سلمية", "السلمية", "مصياف", "محردة", "السقيلبية",
    "salamiyah", "masyaf", "mhardeh", "suqaylabiyah",
  ]),
  ("latakia", &[
    "جبلة", "القرداحة", "الحفة",
    "jableh", "qardaha", "haffa",
  ]),
  ("tartus", &[
    "بانياس", "صافيتا", "الدريكيش", "الشيخ بدر",
    "baniyas", "safita", "dreikish",
  ]),
  ("idlib", &[
    "معرة النعمان", "جسر الشغور", "أريحا", "حارم", "سرمدا", "سراقب", "خان شيخون", "الدانا",
    "maarat al numan", "jisr al shughur", "ariha", "harem", "sarmada",
  ]),
  ("deir-ez-zor", &[
    "الميادين", "البوكمال", "بوكمال",
    "mayadin", "albukamal", "abu kamal",
  ]),
  ("raqqa", &[
    "الطبقة", "تل أبيض",
    "tabqa", "tal abyad",
  ]),
  ("hasakah", &[
    "القامشلي", "رأس العين", "المالكية", "عامودا", "الشدادي",
    "qamishli", "ras al ain", "malikiyah", "amuda",
  ]),
  ("daraa", &[
    "نوى", "إزرع", "الصنمين", "بصرى", "بصرى الشام", "جاسم", "طفس",
    "nawa", "izra", "sanamayn", "bosra",
  ]),
  ("sweida", &[
    "شهبا", "صلخد", "القريا",
    "shahba", "salkhad",
  ]),
  ("quneitra", &[
    "خان أرنبة", "مدينة السلام", "الجولان",
    "khan arnabah", "golan",
  ]),
];

/// Multi-governorate regional descriptors used in official directories.
/// Matched to every member governorate when no subset of members is named explicitly.
const REGIONAL_GROUPS: &[RegionalGroup] = &[
  RegionalGroup {
    terms: &["المنطقة الجنوبية", "جنوب سوريا"],
    governorates: &["daraa", "quneitra", "sweida"],
  },
  RegionalGroup {
    terms: &["الساحل", "المنطقة الساحلية", "الساحل السوري"],
    governorates: &["latakia", "tartus"],
  },
];

static SY_PREFIX: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/^SY/i"));

static NON_DIGITS: LazyLock<Regex> = LazyLock::new(|| php::preg(r"/\D+/"));

// PORT NOTE: PCRE keeps each compiled pattern for the life of the worker process, so PHP compiled the pattern of
// `containsWholeTerm` once for each term. This memo does the same. Its keys are the folded terms of the constants of
// this file, so it stays small. The lock covers the lookup only: each PHP worker had its own cache, so the match
// runs on a shared `Arc` outside the lock and requests do not wait on each other.
static WHOLE_TERMS: LazyLock<Mutex<HashMap<String, Option<Arc<Regex>>>>> = LazyLock::new(|| Mutex::new(HashMap::new()));

/// PORT NOTE: a `#[singleton]` struct because the PHP class has constructor parameters (DECISIONS.md, Structure).
/// `GovernorateGeometry` and `WildlifeData` are modules of free functions here, so `place_governorates` is the one
/// field. A caller takes the service as `Inject<GovernorateDataService>` or
/// `laravel::resolve::<GovernorateDataService>().await?`.
// TODO(port): a `#[singleton]` struct with an `#[inject]` field of `Arc<T>` is core.md section 10 and the framework's
// own test (laravel-rust-0.1.3/tests/container_discovery.rs:66), not verified.md. transit_cities.rs has the same form.
// If CI rejects the field, drop it and take `laravel::resolve::<PlaceGovernorates>().await?` in
// `places_by_governorate`.
#[singleton]
pub struct GovernorateDataService {
  #[inject]
  place_governorates: Arc<PlaceGovernorates>,
}

impl GovernorateDataService {
  /// Designer attribution for the governorate icons (matching `/syid`).
  pub const ICON_CREDIT: IconCredit = IconCredit {
    name_ar: "ولاء",
    x_url: "https://x.com/walaa_akdesign",
    instagram_url: "https://www.instagram.com/walaa_akdesign/",
  };

  pub const PLACES_CACHE_KEY: &'static str = "governorates:places-by-governorate:v1";

  /// Relative public path of a governorate's framed icon SVG, if the file exists.
  ///
  /// PORT NOTE: PHP has the default `$framed = true`. Every Rust caller passes it.
  pub fn icon_path(governorate_id: &str, framed: bool) -> Option<String> {
    let art = lookup(ICON_ARTWORK, governorate_id)?;

    let folder = if framed { "with-frame" } else { "no-frame" };
    let relative = format!("/syid-assets/icons/governorates/{folder}/{}", art.file);

    // PERF(port): a blocking stat, as PHP `is_file` was, so the static callers stay plain functions.
    laravel::config()
      .app
      .public_path(relative.trim_start_matches('/'))
      .is_file()
      .then_some(relative)
  }

  /// All 14 governorate icon entries for the image sitemap: governorate id => site-relative SVG path.
  pub fn all_icon_paths() -> laravel::Result<IndexMap<String, String>> {
    let mut paths = IndexMap::new();
    for gov in facts::governorates()? {
      let id = php::value_to_string(&gov["id"]);
      let path = Self::icon_path(&id, true);
      if let Some(path) = path {
        paths.insert(id, path);
      }
    }

    Ok(paths)
  }

  pub fn centre_ar(governorate_id: &str) -> laravel::Result<String> {
    if let Some(centre) = lookup(CENTRES_AR, governorate_id) {
      return Ok(centre.to_owned());
    }

    Ok(
      facts::governorate(governorate_id)?
        .map(|gov| php::value_to_string(&gov["name_ar"]))
        .unwrap_or_default(),
    )
  }

  /// Payload for the `/governorates` hub page.
  pub async fn for_hub(&self) -> laravel::Result<HubPayload> {
    let populations = self.population_map().await?;
    let mut ordered = facts::governorates()?;
    ordered.sort_by(|a, b| php::value_to_int(&a["sort_order"]).cmp(&php::value_to_int(&b["sort_order"])));

    let mut items = Vec::new();

    for gov in &ordered {
      let id = php::value_to_string(&gov["id"]);
      let pop = populations.get(&id).cloned();

      items.push(HubGovernorate {
        id: id.clone(),
        name_ar: php::value_to_string(&gov["name_ar"]),
        name_en: php::value_to_string(&gov["name_en"]),
        pcode: php::value_to_string(&gov["pcode"]),
        national_id_prefix: match gov.get("national_id_prefix").filter(|prefix| !prefix.is_null()) {
          Some(prefix) => php::value_to_string(prefix),
          None => php::preg_replace(&SY_PREFIX, &php::value_to_string(&gov["pcode"]), ""),
        },
        centre_ar: Self::centre_ar(&id)?,
        area_sqkm: governorate_geometry::area_sq_km(&id)?,
        icon_path: Self::icon_path(&id, true),
        landmark_ar: lookup(ICON_ARTWORK, &id).map(|art| art.landmark_ar),
        population: pop,
      });
    }

    let ordered_ids: Vec<String> = ordered.iter().map(|gov| php::value_to_string(&gov["id"])).collect();

    Ok(HubPayload {
      governorates: items,
      population_meta: self.population_summary(&populations, &ordered_ids),
      svg_map: governorate_geometry::svg_map()?,
      icon_credit: Self::ICON_CREDIT,
    })
  }

  /// The national population total, with the first year, source and note
  /// found walking the governorates in display order; None when none has a
  /// figure.
  fn population_summary(&self, populations: &IndexMap<String, Population>, ordered_ids: &[String]) -> Option<PopulationMeta> {
    let mut total = 0;
    let mut year = None;
    let mut source_url = None;
    let mut note = None;

    for id in ordered_ids {
      let Some(pop) = populations.get(id) else {
        continue;
      };

      total += pop.value;
      year = year.or_else(|| pop.year.clone());
      source_url = source_url.or_else(|| pop.source_url.clone());
      note = note.or_else(|| pop.note.clone());
    }

    (total > 0).then_some(PopulationMeta {
      year,
      source_url,
      note,
      total,
    })
  }

  /// Payload for a single `/governorates/{id}` page, or None if unknown.
  pub async fn for_governorate(&self, id: &str) -> laravel::Result<Option<GovernoratePayload>> {
    let Some(gov) = facts::governorate(id)? else {
      return Ok(None);
    };

    let canonical_id = php::value_to_string(&gov["id"]);
    let populations = self.population_map().await?;
    let officials = self.officials_for(&canonical_id, &php::value_to_string(&gov["name_ar"])).await?;

    let mut other_governorates = Vec::new();
    let mut ordered = facts::governorates()?;
    ordered.sort_by(|a, b| php::value_to_int(&a["sort_order"]).cmp(&php::value_to_int(&b["sort_order"])));
    for other in &ordered {
      let other_id = php::value_to_string(&other["id"]);
      if other_id == canonical_id {
        continue;
      }
      other_governorates.push(OtherGovernorate {
        id: other_id.clone(),
        name_ar: php::value_to_string(&other["name_ar"]),
        centre_ar: Self::centre_ar(&other_id)?,
        icon_path: Self::icon_path(&other_id, true),
      });
    }

    let phonebook_entries = self.active_phonebook_entries().await;

    Ok(Some(GovernoratePayload {
      governorate: GovernorateDetail {
        id: canonical_id.clone(),
        name_ar: php::value_to_string(&gov["name_ar"]),
        name_en: php::value_to_string(&gov["name_en"]),
        pcode: php::value_to_string(&gov["pcode"]),
        national_id_prefix: match gov.get("national_id_prefix").filter(|prefix| !prefix.is_null()) {
          Some(prefix) => php::value_to_string(prefix),
          None => php::preg_replace(&SY_PREFIX, &php::value_to_string(&gov["pcode"]), ""),
        },
        lat: php::value_to_float(&gov["lat"]),
        lng: php::value_to_float(&gov["lng"]),
        centre_ar: Self::centre_ar(&canonical_id)?,
        area_sqkm: governorate_geometry::area_sq_km(&canonical_id)?,
        icon_path: Self::icon_path(&canonical_id, true),
        landmark_ar: lookup(ICON_ARTWORK, &canonical_id).map(|art| art.landmark_ar),
      },
      population: populations.get(&canonical_id).cloned(),
      officials,
      prayer: self.prayer_for(&canonical_id).await?,
      transit: self.transit_for(&canonical_id).await?,
      crossings: self.crossings_for(&canonical_id)?,
      places: self.places_for(&canonical_id).await?,
      wildlife: wildlife_data::for_governorate(&canonical_id).await?,
      national_emergency: self.national_emergency_for(Some(phonebook_entries.as_slice())).await?,
      phonebook: self
        .phonebook_for(&canonical_id, &php::value_to_string(&gov["name_ar"]), Some(phonebook_entries.as_slice()))
        .await?,
      other_governorates,
      icon_credit: Self::ICON_CREDIT,
    }))
  }

  /// Resolve the current governor summary for SEO JSON-LD (`Person` node).
  /// Returns None unless the governor is well-sourced (published `GovtOfficial` or sourced `governors.json`).
  pub async fn governor_for_seo(&self, id: &str) -> laravel::Result<Option<GovernorForSeo>> {
    let Some(gov) = facts::governorate(id)? else {
      return Ok(None);
    };

    let officials = self
      .officials_for(&php::value_to_string(&gov["id"]), &php::value_to_string(&gov["name_ar"]))
      .await?;
    let Some(governor) = officials.governor else {
      return Ok(None);
    };

    if empty(governor.slug.as_deref()) && empty(governor.source_url.as_deref()) {
      return Ok(None);
    }

    Ok(Some(GovernorForSeo {
      name_ar: governor.name_ar,
      title_ar: governor.title_ar,
      slug: governor.slug,
      portrait_url: governor.portrait_url,
      source_url: governor.source_url,
    }))
  }

  /// Lightweight verified context for SEO metadata, ContactPoint, and FAQPage JSON-LD
  /// without triggering external prayer HTTP lookups or polygon scans.
  pub async fn seo_context_for(&self, id: &str) -> laravel::Result<SeoContext> {
    let Some(gov) = facts::governorate(id)? else {
      return Ok(SeoContext {
        governor: None,
        population: None,
        area_sqkm: None,
        national_emergency: default_national_emergency(),
        phonebook: Vec::new(),
        has_imsakiya: false,
      });
    };

    let canonical_id = php::value_to_string(&gov["id"]);
    let name_ar = php::value_to_string(&gov["name_ar"]);
    let populations = self.population_map().await?;
    let entries = self.active_phonebook_entries().await;

    // PHP `is_array($days ?? null) && $days !== []`. The `Err` arm is the `catch (\Throwable)`.
    let has_imsakiya = match facts::imsakiya(1448) {
      Ok(imsakiya) => {
        let days = &imsakiya["governorates"][canonical_id.as_str()];
        days.as_array().is_some_and(|days| !days.is_empty()) || days.as_object().is_some_and(|days| !days.is_empty())
      }
      Err(_) => false,
    };

    Ok(SeoContext {
      governor: self.governor_for_seo(&canonical_id).await?,
      population: populations.get(&canonical_id).cloned(),
      area_sqkm: governorate_geometry::area_sq_km(&canonical_id)?,
      national_emergency: self.national_emergency_for(Some(entries.as_slice())).await?,
      phonebook: self.phonebook_for(&canonical_id, &name_ar, Some(entries.as_slice())).await?,
      has_imsakiya,
    })
  }

  /// Governorate-level population from the existing `population_demographics` table
  /// (reusing the population atlas data, never duplicating it).
  ///
  /// Prefers governorate-level rows (`note = 'Governorate populations'`, `source_id = 4`,
  /// https://www.geo-ref.net/en/syr.htm); falls back to any `data_type = 'population'` row
  /// only if no governorate-level row exists for that governorate.
  async fn population_map(&self) -> laravel::Result<IndexMap<String, Population>> {
    // PORT NOTE: `PopulationDemographic::query()->get([..])` only reads the six columns, so it is a `db::table` read
    // into a row struct (DECISIONS.md, Database). The `Err` arm is the `catch (\Throwable)`.
    // TODO(port): `get::<PopulationRow>()`, a `db::FromRow` struct with an `Option<Date>` field from the table builder
    // (execute.rs:145), is not in verified.md (11.7 reads tuples). The `Err` arm also takes a row decode error, which
    // PHP could not have, so a wrong field type gives no population on every page and no error. Proof: the ports of
    // GovernoratesTest.php:70 (`populationMeta`) and :197 (`population.value`, `population.year`).
    let rows = match db::table("pop_demographics")
      .filter(col("data_type").eq("population"))
      .select(["source_id", "note", "date", "source_url", "city_name", "value"])
      .get::<PopulationRow>()
      .await
    {
      Ok(rows) => rows,
      Err(_) => return Ok(IndexMap::new()),
    };

    let mut preferred: IndexMap<String, Population> = IndexMap::new();
    let mut fallback: IndexMap<String, Population> = IndexMap::new();

    for row in rows {
      let gov = facts::governorate_by_any_name(&row.city_name)?;
      let Some(gov) = gov else {
        continue;
      };
      if row.value <= 0 {
        continue;
      }

      let gov_id = php::value_to_string(&gov["id"]);
      let entry = Population {
        value: row.value,
        year: row.date.as_ref().map(|date| php::date_format(date, "Y")),
        source_url: row.source_url.clone().filter(|url| !php::blank_str(url)),
        note: row.note.clone().filter(|note| !php::blank_str(note)),
      };

      // PHP `stripos` folds ASCII letters only.
      let is_governorate_level = row.source_id == 4 || row.note.as_deref().unwrap_or_default().to_ascii_lowercase().contains("governorate");

      if is_governorate_level {
        preferred.insert(gov_id, entry);
      } else if !fallback.contains_key(&gov_id) {
        fallback.insert(gov_id, entry);
      }
    }

    // PHP `$preferred + $fallback`: a key of `preferred` keeps its value and its place.
    for (gov_id, entry) in fallback {
      preferred.entry(gov_id).or_insert(entry);
    }

    Ok(preferred)
  }

  /// Resolve governor and deputies from `govt_officials`/`govt_tenures` first,
  /// falling back to and supplementing with `resources/data/governorates/governors.json` (جَرد).
  async fn officials_for(&self, governorate_id: &str, governorate_name_ar: &str) -> laravel::Result<Officials> {
    let jard_file = facts::governors()?;
    let jard_meta = &jard_file["meta"];
    let jard_entry = jard_file["governorates"].get(governorate_id).filter(|entry| !entry.is_null());
    let mut used_jard = false;

    let mut db_governor: Option<Governor> = None;
    let mut db_deputies: Vec<Deputy> = Vec::new();
    let mut db_by_name_fold: HashMap<String, Governor> = HashMap::new();

    // PORT NOTE: the PHP `try` holds the read and the loop, so an error in the loop keeps what it found before. The
    // block is that `try`, and dropping its `Err` is the empty `catch (\Throwable)`.
    // PORT NOTE: PHP loaded `official.promiseSpeaker.candidate` and `.officialEntity` lazily inside
    // `resolvedPortrait()`. A relation here never loads lazily, so the read loads both.
    // TODO(port): `has_where` on a `BelongsTo` (phonebook_cache.rs has the form) and a `with` tuple that nests a
    // relation's `.with((..))` two levels deep are not in verified.md (11.6 has one level). The one-level form is in
    // ministry_directory_service.rs, from the IntoEager impls (db/model/relation.rs:512 to 551). A run-time `Err` of the
    // read is dropped like the PHP catch, so the page silently shows the governors.json governor. A relation that did
    // not load panics in `resolved_portrait`, and a panic is not that catch. Proof: the port of
    // GovernoratesTest.php:197 asserts `officials.governor.slug` (the read and `has_where`), but its official has a
    // `portrait_url`, so it never reads the nested relations. It needs one more case: a published official with a blank
    // `portrait_url`, a current governor tenure, and a promise speaker with no `image_url` whose candidate has one;
    // assert `officials.governor.slug` and that `officials.governor.portrait_url` is the candidate's image.
    let _ = async {
      let tenures = GovtTenure::query()
        .filter(GovtTenure::status.eq("current"))
        .filter(GovtTenure::tier.eq("governor") | GovtTenure::role_title_ar.like("%محافظ%"))
        .has_where(GovtTenure::official, GovtOfficial::scope_published())
        .with((
          GovtTenure::official.with((
            GovtOfficial::official_entity,
            GovtOfficial::candidate,
            GovtOfficial::promise_speaker.with((PromiseSpeaker::candidate, PromiseSpeaker::official_entity)),
          )),
          GovtTenure::institution,
        ))
        .get()
        .await?;

      for tenure in &tenures {
        // PORT NOTE: PHP skipped a tenure whose official was not a `GovtOfficial`. `has_where` keeps only tenures with
        // a published official and the loaded relation is that model, so the check has no Rust form.
        let official: &GovtOfficial = &tenure.official;

        let institution = tenure.institution.as_ref();
        let institution_name = [
          institution.map(|institution| institution.name_ar.as_str()),
          institution.map(|institution| institution.name.as_str()),
          tenure.institution_name_ar.as_deref(),
        ]
        .into_iter()
        .flatten()
        .find(|name| php::truthy_str(name))
        .unwrap_or("")
        .to_owned();
        let role_title = tenure.role_title_ar.clone();

        if !self.matches_governorate_text(&format!("{role_title} {institution_name}"), governorate_id, governorate_name_ar, false)? {
          continue;
        }

        // Exclude military/security roles (e.g. قائد الأمن الداخلي في محافظة ...).
        let folded_role = arabic_search::fold(&role_title);
        let is_deputy = folded_role.contains(&arabic_search::fold("نائب محافظ")) || folded_role.contains(&arabic_search::fold("معاون محافظ"));
        let is_governor = !is_deputy && (tenure.tier == "governor" || folded_role.starts_with(&arabic_search::fold("محافظ")));

        if !is_governor && !is_deputy {
          continue;
        }

        let record = Governor {
          name_ar: if php::truthy_str(&official.full_name_ar) {
            official.full_name_ar.clone()
          } else {
            official.display_name_ar.clone()
          },
          title_ar: if role_title.is_empty() {
            format!("محافظ {governorate_name_ar}")
          } else {
            role_title.clone()
          },
          start_date: tenure.started_at.as_ref().map(php::to_date_string),
          decree: tenure.start_decree_ref.clone().filter(|decree| !php::blank_str(decree)),
          notes_ar: tenure.notes_ar.clone().filter(|notes| !php::blank_str(notes)),
          slug: Some(official.slug.clone()),
          portrait_url: official.resolved_portrait(),
          source_label_ar: "السير الذاتية للمسؤولين".to_owned(),
          source_url: Some(format!("/govtcvs/{}", official.slug)),
        };

        db_by_name_fold.insert(arabic_search::fold(&record.name_ar), record.clone());
        if !php::blank_str(&official.display_name_ar) {
          db_by_name_fold.insert(arabic_search::fold(&official.display_name_ar), record.clone());
        }

        if is_governor && db_governor.is_none() {
          db_governor = Some(record);
        } else if is_deputy {
          db_deputies.push(Deputy {
            name_ar: record.name_ar,
            title_ar: record.title_ar,
            role_kind: String::from(if folded_role.contains(&arabic_search::fold("معاون")) {
              "معاون"
            } else {
              "نائب"
            }),
            slug: record.slug,
            portrait_url: record.portrait_url,
            source_label_ar: record.source_label_ar,
            source_url: record.source_url,
          });
        }
      }

      Ok::<(), laravel::Error>(())
    }
    .await;
    // Fall through to sourced JSON when DB tables aren't available.

    let mut governor = db_governor;
    let jg = jard_entry.map(|entry| &entry["governor"]).filter(|jg| jg.is_array() || jg.is_object());
    if governor.is_none()
      && let Some(jg) = jg
    {
      used_jard = true;
      governor = Some(Governor {
        name_ar: php::value_to_string(&jg["name_ar"]),
        title_ar: php::value_to_string(&jg["title_ar"]),
        start_date: string_or_null(&jg["start_date"]),
        decree: string_or_null(&jg["decree"]),
        notes_ar: string_or_null(&jg["notes_ar"]),
        slug: None,
        portrait_url: None,
        source_label_ar: php::value_to_string(&jard_meta["source_short_ar"]),
        source_url: Some(php::value_to_string(&jg["source_url"])),
      });
    } else if let Some(governor) = governor.as_mut()
      && let Some(jg) = jg
    {
      // Fill missing decree/start_date/notes from sourced jard entry if DB lacks them.
      if governor.start_date.is_none() && php::truthy(&jg["start_date"]) {
        governor.start_date = Some(php::value_to_string(&jg["start_date"]));
        used_jard = true;
      }
      if governor.decree.is_none() && php::truthy(&jg["decree"]) {
        governor.decree = Some(php::value_to_string(&jg["decree"]));
        used_jard = true;
      }
      if governor.notes_ar.is_none() && php::truthy(&jg["notes_ar"]) {
        governor.notes_ar = Some(php::value_to_string(&jg["notes_ar"]));
        used_jard = true;
      }
    }

    let mut deputies = db_deputies;
    let mut seen_deputy_names: HashSet<String> = HashSet::new();
    for d in &deputies {
      seen_deputy_names.insert(arabic_search::fold(&d.name_ar));
    }

    for jd in jard_entry.map(|entry| items(&entry["deputies"])).unwrap_or_default() {
      let folded = arabic_search::fold(&php::value_to_string(&jd["name_ar"]));
      if seen_deputy_names.contains(&folded) {
        continue;
      }
      used_jard = true;
      seen_deputy_names.insert(folded.clone());
      let matched_db = db_by_name_fold.get(&folded);
      deputies.push(Deputy {
        name_ar: php::value_to_string(&jd["name_ar"]),
        title_ar: php::value_to_string(&jd["title_ar"]),
        role_kind: php::value_to_string(&jd["role_kind"]),
        slug: matched_db.and_then(|matched| matched.slug.clone()),
        portrait_url: matched_db.and_then(|matched| matched.portrait_url.clone()),
        source_label_ar: php::value_to_string(&jard_meta["source_short_ar"]),
        source_url: Some(php::value_to_string(&jd["source_url"])),
      });
    }

    Ok(Officials {
      governor,
      deputies,
      jard_credit: used_jard.then(|| JardCredit {
        name_ar: php::value_to_string(&jard_meta["source_short_ar"]),
        url: php::value_to_string(&jard_meta["source_url"]),
        as_of: php::value_to_string(&jard_meta["as_of"]),
      }),
    })
  }

  /// Today's prayer times (cached via PrayerController) and imsakiya availability.
  async fn prayer_for(&self, governorate_id: &str) -> laravel::Result<Option<Prayer>> {
    let timings_payload = prayer::timings_for_governorate(governorate_id, None).await?;
    let Some(timings_payload) = timings_payload.filter(|payload| php::truthy(&payload["timings"])) else {
      return Ok(None);
    };

    // PHP `is_array($days ?? null) && $days !== []`. The `Err` arm is the `catch (\Throwable)`.
    let has_imsakiya = match facts::imsakiya(1448) {
      Ok(imsakiya) => {
        let days = &imsakiya["governorates"][governorate_id];
        days.as_array().is_some_and(|days| !days.is_empty()) || days.as_object().is_some_and(|days| !days.is_empty())
      }
      Err(_) => false,
    };

    Ok(Some(Prayer {
      timings: timings_payload["timings"].clone(),
      hijri: timings_payload["hijri"].clone(),
      today: prayer::today_syria_info()?,
      prayer_url: format!("/muslim/prayer/{governorate_id}"),
      ramadan_url: has_imsakiya.then(|| format!("/muslim/ramadan/{governorate_id}")),
    }))
  }

  /// Active transit city and its published routes for this governorate.
  /// Returns None when the governorate has no active transit city with published routes.
  async fn transit_for(&self, governorate_id: &str) -> laravel::Result<Option<Transit>> {
    // PORT NOTE: `City::where(..)->get(['id', 'name_ar'])` only reads the two columns, so it is a `db::table` read
    // (DECISIONS.md, Database). It also keeps the spatial columns of `cities` out of the read. The `Err` arm is the
    // `catch (\Throwable)`.
    let cities = match db::table("cities")
      .filter(col("status").eq("active"))
      .select(["id", "name_ar"])
      .get::<(String, String)>()
      .await
    {
      Ok(cities) => cities,
      Err(_) => return Ok(None),
    };

    let mut matched_city = None;
    for city in &cities {
      let (city_id, city_name_ar) = city;
      let gov = match facts::governorate_by_any_name(city_id)? {
        Some(gov) => Some(gov),
        None => facts::governorate_by_any_name(city_name_ar)?,
      };
      if gov.is_some_and(|gov| php::value_to_string(&gov["id"]) == governorate_id) {
        matched_city = Some(city);
        break;
      }
    }

    let Some((matched_city_id, matched_city_name_ar)) = matched_city else {
      return Ok(None);
    };

    // PORT NOTE: `$matchedCity->routes()` is the `city_id` filter of the relation. Its rows are only read, so it is a
    // `db::table` read too.
    let routes = db::table("routes")
      .filter(col("city_id").eq(matched_city_id.as_str()))
      .filter(col("status").eq("published"))
      .order_by("name_ar")
      .select(["id", "name_ar", "price_new"])
      .get::<(String, String, Option<i64>)>()
      .await?;

    if routes.is_empty() {
      return Ok(None);
    }

    Ok(Some(Transit {
      city_id: matched_city_id.clone(),
      city_name_ar: matched_city_name_ar.clone(),
      routes_count: routes.len(),
      map_url: format!("/transit/city/{matched_city_id}"),
      routes: routes
        .iter()
        .take(12)
        .map(|(id, name_ar, price_new)| TransitRoute {
          id: id.clone(),
          name_ar: name_ar.clone(),
          stops_count: None,
          price_new: *price_new,
          url: format!("/transit/city/{matched_city_id}?route={id}"),
        })
        .collect(),
    }))
  }

  /// Border crossings and maritime ports located in this governorate.
  fn crossings_for(&self, governorate_id: &str) -> laravel::Result<Vec<Crossing>> {
    let data = facts::json("crossings")?;
    let mut matched = Vec::new();

    for crossing in items(&data["crossings"]) {
      if !["lat", "lon", "slug"]
        .iter()
        .all(|key| crossing.get(*key).is_some_and(|value| !value.is_null()))
      {
        continue;
      }

      let point_gov =
        governorate_geometry::governorate_id_for_point(php::value_to_float(&crossing["lat"]), php::value_to_float(&crossing["lon"]), 0.05)?;
      if point_gov.as_deref() != Some(governorate_id) {
        continue;
      }

      matched.push(Crossing {
        n: php::value_to_int(&crossing["n"]),
        slug: php::value_to_string(&crossing["slug"]),
        name: php::value_to_string(&crossing["name"]),
        category: crossing
          .get("category")
          .filter(|category| !category.is_null())
          .map_or_else(|| "crossing".to_owned(), php::value_to_string),
        country: string_or_null(&crossing["country"]),
        op_type: string_or_null(&crossing["opType"]),
        opening_soon: php::truthy(&crossing["openingSoon"]),
        url: format!("/crossings/{}", php::value_to_string(&crossing["slug"])),
      });
    }

    Ok(matched)
  }

  /// Approved Mishwar places grouped by the governorate polygon they fall in,
  /// most-saved first. The point-in-polygon pass covers every place, so it is
  /// cached rather than repeated on each page view.
  async fn places_by_governorate(&self) -> laravel::Result<IndexMap<String, Vec<PlaceItem>>> {
    // TODO(port): verified.md 14.2 passes `cache::remember` an `async ||` of one expression. This closure borrows
    // `self` and has early `return`s, which the bound `F: FnOnce() -> Fut` (cache.rs:508) allows but no probe ran.
    cache::remember(Self::PLACES_CACHE_KEY, 30.minutes(), async || {
      // PORT NOTE: the PHP `try` holds the map and the read. Each `Err` arm is its `catch (\Throwable)`, which
      // caches `[]`.
      let gov_by_place = match self.place_governorates.map().await {
        Ok(gov_by_place) => gov_by_place,
        Err(_) => return Ok(IndexMap::new()),
      };
      if gov_by_place.is_empty() {
        return Ok(IndexMap::new());
      }

      // PORT NOTE: `Place::query()->get([..])` only reads the four columns, so it is a `db::table` read into a row
      // struct (DECISIONS.md, Database). The row is the cached item: PHP copied the same four columns.
      // TODO(port): `get::<PlaceItem>()` into a `db::FromRow` struct (execute.rs:145), `col(..).is_not_null()`
      // (expr.rs:764) and `order_by(col(..).desc())` (expr.rs:1151) on the table builder are not in verified.md. The
      // `Err` arm also takes a row decode error, and the empty map is cached for 30 minutes, so a wrong form shows no
      // places on any page and no error. Proof: the port of GovernoratesTest.php:197 (`places.total` is 1).
      let places = match db::table("places")
        .filter(col("status").eq("approved"))
        .filter(col("lat").is_not_null())
        .filter(col("lng").is_not_null())
        .order_by(col("saves_count").desc())
        .order_by("id")
        .select(["id", "name", "category", "description"])
        .get::<PlaceItem>()
        .await
      {
        Ok(places) => places,
        Err(_) => return Ok(IndexMap::new()),
      };

      let mut grouped: IndexMap<String, Vec<PlaceItem>> = IndexMap::new();
      for place in places {
        let Some(governorate_id) = gov_by_place.get(&place.id) else {
          continue;
        };
        grouped.entry(governorate_id.clone()).or_default().push(place);
      }

      Ok::<IndexMap<String, Vec<PlaceItem>>, laravel::Error>(grouped)
    })
    .await
  }

  /// Approved Mishwar places within this governorate's polygon: counts per category + notable places.
  /// Returns None when the governorate has 0 approved places.
  async fn places_for(&self, governorate_id: &str) -> laravel::Result<Option<Places>> {
    let in_gov = self.places_by_governorate().await?.shift_remove(governorate_id).unwrap_or_default();

    if in_gov.is_empty() {
      return Ok(None);
    }

    let mut category_labels: HashMap<String, String> = HashMap::new();
    for cat in items(&facts::places()?["categories"]) {
      category_labels.insert(php::value_to_string(&cat["key"]), php::value_to_string(&cat["label"]));
    }

    let mut counts: IndexMap<String, i64> = IndexMap::new();
    for place in &in_gov {
      *counts.entry(place.category.clone()).or_insert(0) += 1;
    }
    // PHP `arsort`: by count, highest first, ties in their order. `IndexMap::sort_by` is stable.
    counts.sort_by(|_, a, _, b| b.cmp(a));

    let mut categories = Vec::new();
    for (key, count) in &counts {
      categories.push(PlaceCategory {
        key: key.clone(),
        label: category_labels.get(key).cloned().unwrap_or_else(|| key.clone()),
        count: *count,
      });
    }

    let notable = in_gov
      .iter()
      .take(6)
      .map(|p| NotablePlace {
        id: p.id,
        name: p.name.clone(),
        category: p.category.clone(),
        category_label: category_labels.get(&p.category).cloned().unwrap_or_else(|| p.category.clone()),
        description: p
          .description
          .as_deref()
          .filter(|description| !php::blank_str(description))
          .map(|description| php::mb_strimwidth(php::trim(description), 120, "…")),
        url: place_urls::path(p.id, &p.name),
      })
      .collect();

    Ok(Some(Places {
      total: in_gov.len(),
      hub_url: format!("/mishwar/{governorate_id}"),
      categories,
      notable,
    }))
  }

  /// Fetch all active phonebook entries joined with their active categories once per request.
  async fn active_phonebook_entries(&self) -> Vec<PhonebookEntryRow> {
    // PORT NOTE: the joined `get([..])` only reads the columns, so it is a `db::table` read into a row struct
    // (DECISIONS.md, Database). `unwrap_or_default` is the `catch (\Throwable)` that returned `collect()`.
    // TODO(port): a select item with an alias (`"phonebook_categories.label_ar as category_ar"`, db/db/builder.rs:306)
    // read by name into a `db::FromRow` struct from the table builder is from the source, not verified.md (11.7 has
    // plain names into tuples). `unwrap_or_default` also takes a query or decode error of this form, so a wrong form
    // gives an empty phonebook and the default emergency numbers on every page, and no error. Proof: the ports of
    // GovernoratesTest.php:289-290 and 333-411 and PhonebookVerifiedSyncTest.php:37-44 (phonebook rows from the
    // database). No ported test asserts `category_ar`: add `phonebook.0.category_ar` to the case at :289.
    db::table("phonebook_entries")
      .filter(col("phonebook_entries.is_active").eq(true))
      .join(
        "phonebook_categories",
        col("phonebook_categories.id").eq(col("phonebook_entries.category_id")),
      )
      .filter(col("phonebook_categories.is_active").eq(true))
      .order_by("phonebook_categories.order_column")
      .order_by("phonebook_entries.order_column")
      .select([
        "phonebook_entries.id",
        "phonebook_entries.category_id",
        "phonebook_entries.name_ar",
        "phonebook_entries.name_en",
        "phonebook_entries.number",
        "phonebook_entries.is_whatsapp",
        "phonebook_entries.source_url",
        "phonebook_categories.label_ar as category_ar",
      ])
      .get::<PhonebookEntryRow>()
      .await
      .unwrap_or_default()
  }

  /// National 3-digit emergency hotlines from active phonebook rows, falling back to
  /// Syria's verified official shortcodes when none are seeded in the database.
  ///
  /// PORT NOTE: PHP has the default `$entries = null`. A caller that passed nothing passes `None`.
  pub async fn national_emergency_for(&self, entries: Option<&[PhonebookEntryRow]>) -> laravel::Result<Vec<PhonebookItem>> {
    let fetched;
    let entries = match entries {
      Some(entries) => entries,
      None => {
        fetched = self.active_phonebook_entries().await;
        fetched.as_slice()
      }
    };

    let mut matched = Vec::new();
    for entry in entries {
      if !self.is_national_emergency_entry(entry)? {
        continue;
      }

      matched.push(self.format_phonebook_entry(entry));
    }

    Ok(if matched.is_empty() { default_national_emergency() } else { matched })
  }

  /// Active phonebook entries belonging to this governorate (by category id, governorate name,
  /// district town, or regional group).
  async fn phonebook_for(
    &self,
    governorate_id: &str,
    governorate_name_ar: &str,
    entries: Option<&[PhonebookEntryRow]>,
  ) -> laravel::Result<Vec<PhonebookItem>> {
    let fetched;
    let entries = match entries {
      Some(entries) => entries,
      None => {
        fetched = self.active_phonebook_entries().await;
        fetched.as_slice()
      }
    };

    let mut matched = Vec::new();
    for entry in entries {
      if self.is_national_emergency_entry(entry)? {
        continue;
      }

      let cat_id = entry.category_id.as_str();
      let mut direct_gov_match = false;

      if let Some(cat_prefix) = cat_id.strip_suffix("_governorate") {
        let cat_slug = cat_prefix.replace('_', "-");
        let cat_gov = facts::governorate_by_any_name(&cat_slug)?;
        if let Some(cat_gov) = cat_gov {
          if php::value_to_string(&cat_gov["id"]) != governorate_id {
            continue;
          }
          direct_gov_match = true;
        }
      }

      if !direct_gov_match {
        let haystack = php::trim(&format!("{} {}", entry.name_ar, entry.name_en.as_deref().unwrap_or_default())).to_owned();
        if !self.matches_governorate_text(&haystack, governorate_id, governorate_name_ar, true)? {
          continue;
        }
      }

      matched.push(self.format_phonebook_entry(entry));
    }

    Ok(matched)
  }

  fn format_phonebook_entry(&self, entry: &PhonebookEntryRow) -> PhonebookItem {
    PhonebookItem {
      id: entry.id.clone(),
      name_ar: entry.name_ar.clone(),
      category_ar: entry.category_ar.clone(),
      number: entry.number.clone(),
      is_whatsapp: entry.is_whatsapp,
      source_url: entry.source_url.clone().filter(|url| !php::blank_str(url)),
    }
  }

  fn is_national_emergency_entry(&self, entry: &PhonebookEntryRow) -> laravel::Result<bool> {
    let cat_id = entry.category_id.as_str();
    if cat_id.ends_with("_governorate") {
      return Ok(false);
    }

    let digits = php::preg_replace(&NON_DIGITS, &entry.number, "");
    let is_three_digit = digits.len() == 3;
    let is_emergency_category = cat_id == "three_digit_emergency" || cat_id == "emergency";

    if !is_three_digit && !is_emergency_category {
      return Ok(false);
    }

    let haystack = php::trim(&format!("{} {}", entry.name_ar, entry.name_en.as_deref().unwrap_or_default())).to_owned();

    Ok(!self.matches_any_governorate(&haystack)?)
  }

  fn matches_any_governorate(&self, text: &str) -> laravel::Result<bool> {
    for gov in facts::governorates()? {
      if self.matches_governorate_text(text, &php::value_to_string(&gov["id"]), &php::value_to_string(&gov["name_ar"]), true)? {
        return Ok(true);
      }
    }

    Ok(false)
  }

  /// Match Arabic/English text to a governorate without confusing دمشق and ريف دمشق.
  ///
  /// PORT NOTE: PHP has the default `$includeDistricts = false`. Every Rust caller passes it.
  fn matches_governorate_text(&self, text: &str, governorate_id: &str, governorate_name_ar: &str, include_districts: bool) -> laravel::Result<bool> {
    let folded = arabic_search::fold(text);
    if folded.is_empty() {
      return Ok(false);
    }

    if self.matches_governorate_directly(&folded, governorate_id, governorate_name_ar, include_districts)? {
      return Ok(true);
    }

    if !include_districts {
      return Ok(false);
    }

    for group in REGIONAL_GROUPS {
      if !group.governorates.contains(&governorate_id) {
        continue;
      }

      let mut region_matched = false;
      for term in group.terms {
        if self.contains_whole_term(&folded, &arabic_search::fold(term)) {
          region_matched = true;
          break;
        }
      }

      if !region_matched {
        continue;
      }

      // If another governorate in this region is explicitly named (e.g.
      // "المنطقة الجنوبية - درعا والقنيطرة"), only those named governorates match.
      let mut another_member_explicit = false;
      for member_id in group.governorates {
        if *member_id == governorate_id {
          continue;
        }
        let member = facts::governorate(member_id)?;
        if let Some(member) = member
          && self.matches_governorate_directly(&folded, member_id, &php::value_to_string(&member["name_ar"]), true)?
        {
          another_member_explicit = true;
          break;
        }
      }

      if !another_member_explicit {
        return Ok(true);
      }
    }

    Ok(false)
  }

  fn matches_governorate_directly(
    &self,
    folded: &str,
    governorate_id: &str,
    governorate_name_ar: &str,
    include_districts: bool,
  ) -> laravel::Result<bool> {
    let rif_folded = arabic_search::fold("ريف دمشق");
    let damascus_and_rif_folded = arabic_search::fold("دمشق وريفها");

    if governorate_id == "rural-damascus" {
      if folded.contains(&rif_folded)
        || folded.contains(&damascus_and_rif_folded)
        || folded.contains("rif dimashq")
        || folded.contains("rural damascus")
      {
        return Ok(true);
      }

      return Ok(include_districts && self.matches_district_term(folded, "rural-damascus"));
    }

    if governorate_id == "damascus" {
      if folded.contains(&damascus_and_rif_folded) {
        return Ok(true);
      }
      // PHP `str_replace` with a list runs each search over the result of the one before.
      let without_rif = folded.replace(&rif_folded, "").replace("rif dimashq", "").replace("rural damascus", "");

      return Ok(without_rif.contains(&arabic_search::fold("دمشق")) || without_rif.contains("damascus"));
    }

    let name_folded = arabic_search::fold(governorate_name_ar);
    if !name_folded.is_empty() && folded.contains(&name_folded) {
      return Ok(true);
    }

    let gov = facts::governorate(governorate_id)?;
    if let Some(gov) = gov {
      let name_en_folded = arabic_search::fold(&php::value_to_string(&gov["name_en"]));
      if !name_en_folded.is_empty() && folded.contains(&name_en_folded) {
        return Ok(true);
      }
    }

    Ok(include_districts && self.matches_district_term(folded, governorate_id))
  }

  fn matches_district_term(&self, folded: &str, governorate_id: &str) -> bool {
    for district in lookup(GOVERNORATE_DISTRICTS, governorate_id).unwrap_or_default() {
      let district_folded = arabic_search::fold(district);
      if !district_folded.is_empty() && self.contains_whole_term(folded, &district_folded) {
        return true;
      }
    }

    false
  }

  fn contains_whole_term(&self, folded_haystack: &str, folded_term: &str) -> bool {
    if folded_term.is_empty() {
      return false;
    }

    // PORT NOTE: PHP built `/(?:^|[^\p{L}\p{N}])(?:و|ب|ل)?<preg_quote($term)>(?:$|[^\p{L}\p{N}])/u`. `preg_quote` is
    // `regex::escape`, and the PCRE `$` is `\n?\z` (DECISIONS.md, Code that needs care).
    let pattern = WHOLE_TERMS
      .lock()
      .unwrap_or_else(PoisonError::into_inner)
      .entry(folded_term.to_owned())
      .or_insert_with(|| {
        Regex::new(&format!(
          r"(?:^|[^\p{{L}}\p{{N}}])(?:و|ب|ل)?{}(?:\n?\z|[^\p{{L}}\p{{N}}])",
          regex::escape(folded_term)
        ))
        .ok()
        .map(Arc::new)
      })
      .clone();

    // PHP `preg_match(..) === 1`: a pattern that fails to compile is no match.
    pattern.is_some_and(|pattern| pattern.is_match(folded_haystack))
  }
}

// ***** helpers (no PHP source) *****

/// PHP `self::TABLE[$key] ?? null` on a constant table of this file.
fn lookup<T: Copy>(table: &[(&str, T)], key: &str) -> Option<T> {
  table.iter().find(|(name, _)| *name == key).map(|(_, value)| *value)
}

/// What a PHP `foreach ($x ?? [] as ..)` visits: the items of a list, or the values of a map. Anything else is no
/// item.
fn items(value: &Value) -> Vec<&Value> {
  match value {
    Value::Array(items) => items.iter().collect(),
    Value::Object(map) => map.values().collect(),
    _ => Vec::new(),
  }
}

/// PHP `$array['key'] ?? null` read into a `?string` field.
///
/// PORT NOTE: PHP kept a value of another type as it was. The facts files hold text or null at these keys, and any
/// other value prints as PHP `(string)` prints it.
fn string_or_null(value: &Value) -> Option<String> {
  (!value.is_null()).then(|| php::value_to_string(value))
}

/// PHP `empty($text)` on a nullable text: null, `""` and `"0"` are empty.
fn empty(value: Option<&str>) -> bool {
  !value.is_some_and(php::truthy_str)
}

fn default_national_emergency() -> Vec<PhonebookItem> {
  DEFAULT_NATIONAL_EMERGENCY
    .iter()
    .map(|shortcode| PhonebookItem {
      id: shortcode.id.to_owned(),
      name_ar: shortcode.name_ar.to_owned(),
      category_ar: shortcode.category_ar.to_owned(),
      number: shortcode.number.to_owned(),
      is_whatsapp: shortcode.is_whatsapp,
      source_url: shortcode.source_url.map(str::to_owned),
    })
    .collect()
}

// ***** constant shapes (no PHP source) *****

/// PHP `array{file: string, landmark_ar: string}` of `ICON_ARTWORK`.
#[derive(Clone, Copy)]
struct IconArtwork {
  file: &'static str,
  landmark_ar: &'static str,
}

/// One entry of `DEFAULT_NATIONAL_EMERGENCY`: a `PhonebookItem` with constant text.
struct NationalShortcode {
  id: &'static str,
  name_ar: &'static str,
  category_ar: &'static str,
  number: &'static str,
  is_whatsapp: bool,
  source_url: Option<&'static str>,
}

/// PHP `array{terms: list<string>, governorates: list<string>}` of `REGIONAL_GROUPS`.
struct RegionalGroup {
  terms: &'static [&'static str],
  governorates: &'static [&'static str],
}

// ***** rows *****

/// The six columns of `populationMap()`, in the order PHP selected them.
#[derive(Debug, db::FromRow)]
struct PopulationRow {
  source_id: i64,
  note: Option<String>,
  date: Option<Date>,
  source_url: Option<String>,
  city_name: String,
  value: i64,
}

/// One row of `activePhonebookEntries()`: the selected entry columns and the label of its category.
#[derive(Clone, Debug, db::FromRow)]
pub struct PhonebookEntryRow {
  pub id: String,
  pub category_id: String,
  pub name_ar: String,
  pub name_en: Option<String>,
  pub number: String,
  pub is_whatsapp: bool,
  pub source_url: Option<String>,
  pub category_ar: String,
}

// ***** payload shapes (the PHP docblock arrays) *****

/// PHP `array{name_ar: string, x_url: string, instagram_url: string}` of `ICON_CREDIT`.
#[derive(Clone, Copy, Debug, Serialize)]
pub struct IconCredit {
  pub name_ar: &'static str,
  pub x_url: &'static str,
  pub instagram_url: &'static str,
}

/// PHP `array{value: int, year: ?string, source_url: ?string, note: ?string}`: one governorate of `populationMap()`.
#[derive(Clone, Debug, Serialize)]
pub struct Population {
  pub value: i64,
  pub year: Option<String>,
  pub source_url: Option<String>,
  pub note: Option<String>,
}

/// PHP `array{year: ?string, source_url: ?string, note: ?string, total: int}` of `populationSummary()`.
#[derive(Clone, Debug, Serialize)]
pub struct PopulationMeta {
  pub year: Option<String>,
  pub source_url: Option<String>,
  pub note: Option<String>,
  pub total: i64,
}

/// One item of `governorates` in `forHub()`.
#[derive(Clone, Debug, Serialize)]
pub struct HubGovernorate {
  pub id: String,
  pub name_ar: String,
  pub name_en: String,
  pub pcode: String,
  pub national_id_prefix: String,
  pub centre_ar: String,
  pub area_sqkm: Option<i64>,
  pub icon_path: Option<String>,
  pub landmark_ar: Option<&'static str>,
  pub population: Option<Population>,
}

/// PHP `array{governorates: list<..>, populationMeta: ?array, svgMap: array, iconCredit: array}` of `forHub()`.
#[derive(Clone, Debug, Serialize)]
pub struct HubPayload {
  pub governorates: Vec<HubGovernorate>,
  #[serde(rename = "populationMeta")]
  pub population_meta: Option<PopulationMeta>,
  #[serde(rename = "svgMap")]
  pub svg_map: &'static SvgMap,
  #[serde(rename = "iconCredit")]
  pub icon_credit: IconCredit,
}

/// The `governorate` key of `forGovernorate()`.
#[derive(Clone, Debug, Serialize)]
pub struct GovernorateDetail {
  pub id: String,
  pub name_ar: String,
  pub name_en: String,
  pub pcode: String,
  pub national_id_prefix: String,
  #[serde(serialize_with = "eloquent::float")]
  pub lat: f64,
  #[serde(serialize_with = "eloquent::float")]
  pub lng: f64,
  pub centre_ar: String,
  pub area_sqkm: Option<i64>,
  pub icon_path: Option<String>,
  pub landmark_ar: Option<&'static str>,
}

/// One item of `otherGovernorates` in `forGovernorate()`.
#[derive(Clone, Debug, Serialize)]
pub struct OtherGovernorate {
  pub id: String,
  pub name_ar: String,
  pub centre_ar: String,
  pub icon_path: Option<String>,
}

/// The payload of `forGovernorate()`.
#[derive(Clone, Debug, Serialize)]
pub struct GovernoratePayload {
  pub governorate: GovernorateDetail,
  pub population: Option<Population>,
  pub officials: Officials,
  pub prayer: Option<Prayer>,
  pub transit: Option<Transit>,
  pub crossings: Vec<Crossing>,
  pub places: Option<Places>,
  pub wildlife: Vec<GovernorateSpecies>,
  #[serde(rename = "nationalEmergency")]
  pub national_emergency: Vec<PhonebookItem>,
  pub phonebook: Vec<PhonebookItem>,
  #[serde(rename = "otherGovernorates")]
  pub other_governorates: Vec<OtherGovernorate>,
  #[serde(rename = "iconCredit")]
  pub icon_credit: IconCredit,
}

/// PHP `array{name_ar: string, title_ar: string, start_date: ?string, decree: ?string, notes_ar: ?string, slug: ?string,
/// portrait_url: ?string, source_label_ar: string, source_url: ?string}`: the `governor` of `officialsFor()`.
#[derive(Clone, Debug, Serialize)]
pub struct Governor {
  pub name_ar: String,
  pub title_ar: String,
  pub start_date: Option<String>,
  pub decree: Option<String>,
  pub notes_ar: Option<String>,
  pub slug: Option<String>,
  pub portrait_url: Option<String>,
  pub source_label_ar: String,
  pub source_url: Option<String>,
}

/// PHP `array{name_ar: string, title_ar: string, role_kind: string, slug: ?string, portrait_url: ?string,
/// source_label_ar: string, source_url: ?string}`: one of the `deputies` of `officialsFor()`.
#[derive(Clone, Debug, Serialize)]
pub struct Deputy {
  pub name_ar: String,
  pub title_ar: String,
  pub role_kind: String,
  pub slug: Option<String>,
  pub portrait_url: Option<String>,
  pub source_label_ar: String,
  pub source_url: Option<String>,
}

/// PHP `array{name_ar: string, url: string, as_of: string}`: the `jard_credit` of `officialsFor()`.
#[derive(Clone, Debug, Serialize)]
pub struct JardCredit {
  pub name_ar: String,
  pub url: String,
  pub as_of: String,
}

/// The payload of `officialsFor()`.
#[derive(Clone, Debug, Serialize)]
pub struct Officials {
  pub governor: Option<Governor>,
  pub deputies: Vec<Deputy>,
  pub jard_credit: Option<JardCredit>,
}

/// PHP `array{name_ar: string, title_ar: string, slug: ?string, portrait_url: ?string, source_url: ?string}` of
/// `governorForSeo()`.
#[derive(Clone, Debug, Serialize)]
pub struct GovernorForSeo {
  pub name_ar: String,
  pub title_ar: String,
  pub slug: Option<String>,
  pub portrait_url: Option<String>,
  pub source_url: Option<String>,
}

/// PHP `array{timings: array<string, string>, hijri: ?array, today: array{iso: string, gregorian_ar: string},
/// prayer_url: string, ramadan_url: ?string}` of `prayerFor()`. `timings`, `hijri` and `today` are the payloads of
/// `PrayerController` as they are.
#[derive(Clone, Debug, Serialize)]
pub struct Prayer {
  pub timings: Value,
  pub hijri: Value,
  pub today: Value,
  pub prayer_url: String,
  pub ramadan_url: Option<String>,
}

/// PHP `array{city_id: string, city_name_ar: string, routes_count: int, map_url: string, routes: list<..>}` of
/// `transitFor()`.
#[derive(Clone, Debug, Serialize)]
pub struct Transit {
  pub city_id: String,
  pub city_name_ar: String,
  pub routes_count: usize,
  pub map_url: String,
  pub routes: Vec<TransitRoute>,
}

/// PHP `array{id: string, name_ar: string, stops_count: ?int, price_new: ?int, url: string}`.
#[derive(Clone, Debug, Serialize)]
pub struct TransitRoute {
  pub id: String,
  pub name_ar: String,
  pub stops_count: Option<i64>,
  pub price_new: Option<i64>,
  pub url: String,
}

/// PHP `array{n: int, slug: string, name: string, category: string, country: ?string, op_type: ?string, opening_soon:
/// bool, url: string}`: one item of `crossingsFor()`.
#[derive(Clone, Debug, Serialize)]
pub struct Crossing {
  pub n: i64,
  pub slug: String,
  pub name: String,
  pub category: String,
  pub country: Option<String>,
  pub op_type: Option<String>,
  pub opening_soon: bool,
  pub url: String,
}

/// PHP `array{id: int, name: string, category: string, description: ?string}`: one place of
/// `placesByGovernorate()`, the row of its read and the item of its cache.
#[derive(Clone, Debug, Serialize, Deserialize, db::FromRow)]
pub struct PlaceItem {
  pub id: i64,
  pub name: String,
  pub category: String,
  // PORT NOTE: the column is NOT NULL, so the PHP `!== null` branch always ran. The field keeps the `?string` type.
  pub description: Option<String>,
}

/// PHP `array{key: string, label: string, count: int}`.
#[derive(Clone, Debug, Serialize)]
pub struct PlaceCategory {
  pub key: String,
  pub label: String,
  pub count: i64,
}

/// PHP `array{id: int, name: string, category: string, category_label: string, description: ?string, url: string}`.
#[derive(Clone, Debug, Serialize)]
pub struct NotablePlace {
  pub id: i64,
  pub name: String,
  pub category: String,
  pub category_label: String,
  pub description: Option<String>,
  pub url: String,
}

/// PHP `array{total: int, hub_url: string, categories: list<..>, notable: list<..>}` of `placesFor()`.
#[derive(Clone, Debug, Serialize)]
pub struct Places {
  pub total: usize,
  pub hub_url: String,
  pub categories: Vec<PlaceCategory>,
  pub notable: Vec<NotablePlace>,
}

/// PHP `array{id: string, name_ar: string, category_ar: string, number: string, is_whatsapp: bool, source_url:
/// ?string}` of `formatPhonebookEntry()` and `DEFAULT_NATIONAL_EMERGENCY`.
#[derive(Clone, Debug, Serialize)]
pub struct PhonebookItem {
  pub id: String,
  pub name_ar: String,
  pub category_ar: String,
  pub number: String,
  pub is_whatsapp: bool,
  pub source_url: Option<String>,
}

/// The payload of `seoContextFor()`.
#[derive(Clone, Debug, Serialize)]
pub struct SeoContext {
  pub governor: Option<GovernorForSeo>,
  pub population: Option<Population>,
  pub area_sqkm: Option<i64>,
  pub national_emergency: Vec<PhonebookItem>,
  pub phonebook: Vec<PhonebookItem>,
  pub has_imsakiya: bool,
}

// PORT STATUS
//   source:     app/Services/Governorates/GovernorateDataService.php (1236 lines)
//   confidence: medium
//   todos:      6
//   notes:      #[singleton] struct with one #[inject] place_governorates: Arc<PlaceGovernorates> (geometry and wildlife are modules), taken as Inject<GovernorateDataService> or laravel::resolve; for_hub -> Result<HubPayload>, for_governorate -> Result<Option<GovernoratePayload>>, governor_for_seo -> Result<Option<GovernorForSeo>>, seo_context_for -> Result<SeoContext>, national_emergency_for(Option<&[PhonebookEntryRow]>) -> Result<Vec<PhonebookItem>> (pass None), all async; icon_path(&str, bool) -> Option<String>, all_icon_paths() -> Result<IndexMap<String, String>>, centre_ar(&str) -> Result<String> are sync associated fns; ICON_CREDIT and PLACES_CACHE_KEY are associated consts; payloads are Serialize structs in the PHP key order (camelCase keys renamed); every get([..]) read is db::table (pop_demographics, places, cities, routes, the phonebook join), rows into db::FromRow structs or tuples; the place cache holds Vec<PlaceItem> (Serialize + Deserialize); the whole-term regex is built at run time with regex::escape and memoised (PCRE cache); not from verified.md: the #[inject] Arc field, has_where on a BelongsTo, a two-level nested with tuple, db::table get::<FromRow struct>, a select alias "x as y", col(..).desc() and is_not_null(), cache::remember with early returns in the async closure, let chains; each of these but let chains has a TODO(port) at its site, and the four reads that swallow an Err (officials, population, places, phonebook) hide a decode error, so their TODO names the GovernoratesTest case that proves the read; the whole-term memo holds Option<Arc<Regex>> and matches outside the lock
//   review:     8 fixed, 0 rejected
