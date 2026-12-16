//! `/mishwar/{id}-{slug}` (and legacy `/mishwar?place={id}` map deep link):
//! one approved place, with its photo share card, Place/TouristAttraction
//! JSON-LD, 3-level breadcrumb, and thin-page noindex guard.

use std::sync::Arc;

use indexmap::IndexMap;
use laravel::container::singleton;
use laravel::model::Relation;
use laravel::time::Timestamp;
use serde_json::{Value, json};

use crate::config::seo::Seo;
use crate::models::place::Place;
use crate::services::places::place_governorates::PlaceGovernorates;
use crate::services::places::{place_indexability, place_urls};
use crate::support::facts;
use crate::support::php;
use crate::support::seo::og::record_card::RecordCard;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::preview::{arabic, describes_cards};
use crate::support::seo::seo_meta::{self, SeoRequest};

/// PORT NOTE: a `#[singleton]` struct because the PHP class has a constructor parameter (inertia.md section 6).
/// `PlaceGovernorates` is a `#[singleton]` struct, so it is an `#[inject]` field (core.md section 10). `categories`,
/// `card_type`, `fallback_card` and `schema_type_for_category` were static in PHP and take no `self`.
// TODO(port): a `#[singleton]` struct with an `#[inject]` field of `Arc<T>` is core.md section 10 and the form of
// services/places/place_hub_service.rs, not verified.md. If CI rejects the field, drop it and take the service with
// `laravel::resolve::<PlaceGovernorates>().await?` where `self.governorates` is read.
#[singleton]
#[derive(Debug)]
pub struct PlacePreview {
  #[inject]
  governorates: Arc<PlaceGovernorates>,
}

impl PlacePreview {
  /// Label and glyph per category, from the shared place vocabulary
  /// (resources/data/places.json) that the map's filter chips read too.
  pub fn categories() -> laravel::Result<IndexMap<String, [String; 2]>> {
    facts::place_category_cards()
  }

  pub fn card_type() -> &'static str {
    "place"
  }

  pub fn fallback_card() -> &'static str {
    "mishwar"
  }

  pub async fn resolve(&self, request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
    let Some(id) = self.extract_place_id(request, path) else {
      return Ok(None);
    };

    let remembered = seo_meta::remembered::<Place>(request, "place");
    let place = match remembered {
      Some(remembered) if remembered.id == id && remembered.status == "approved" => Some(remembered),
      _ => self.find(id).await?,
    };

    let Some(mut place) = place else {
      return Ok(None);
    };

    if !place.photos.is_loaded() {
      // PORT NOTE: the PHP relation definition ordered by `sort`, so the load applies `photos_order` (models/place.rs).
      // TODO(port): `load` with `Relation::query(..)` is not in verified.md (11.6 has `load(Post::tags)` alone). It is
      // the `IntoEager` of the relation query, as in `with(Place::photos.query(Place::photos_order))` of
      // place_moderation_service.rs.
      place.load(Place::photos.query(Place::photos_order)).await?;
    }

    Ok(Some(self.build_preview(&place).await?))
  }

  pub async fn card(&self, key: &str) -> laravel::Result<Option<RecordCard>> {
    let place = if !key.is_empty() && key.bytes().all(|b| b.is_ascii_digit()) {
      self.find(php::to_int(key)).await?
    } else {
      None
    };

    match place {
      None => Ok(None),
      Some(place) => Ok(Some(self.describe(&place).await?)),
    }
  }

  fn extract_place_id(&self, request: &SeoRequest, path: &str) -> Option<i64> {
    if path == "/mishwar" {
      let raw = request.query("place");

      return raw
        .filter(|raw| !raw.is_empty() && raw.bytes().all(|b| b.is_ascii_digit()))
        .map(|raw| php::to_int(&raw));
    }

    if let Some(segment) = path.strip_prefix("/mishwar/") {
      if segment.is_empty() || segment.contains('/') {
        return None;
      }

      let parsed = place_urls::parse(segment);

      return parsed.map(|parsed| parsed.0);
    }

    None
  }

  async fn build_preview(&self, place: &Place) -> laravel::Result<Preview> {
    // PORT NOTE: PHP destructured null when neither key exists, which gives a null label. That is "" here.
    let categories = Self::categories()?;
    let [category, _] = categories
      .get(&place.category)
      .or_else(|| categories.get("other"))
      .cloned()
      .unwrap_or_default();

    let gov_id = self.governorates.for_place(place).await?;
    let gov = match &gov_id {
      Some(gov_id) => facts::governorate(gov_id)?,
      None => None,
    };
    let gov_name_ar = gov.map(|gov| php::value_to_string(&gov["name_ar"]));

    let title = match &gov_name_ar {
      Some(gov_name_ar) => format!("{} في {gov_name_ar} \u{2014} صور وموقع | مشوار", place.name),
      None => format!("{} \u{2014} صور وموقع | مشوار", place.name),
    };

    let fallback_description = match &gov_name_ar {
      Some(gov_name_ar) => format!("مكان {category} في {gov_name_ar} على خريطة مشوار: الصور والموقع والتفاصيل."),
      None => format!("مكان {category} على خريطة مشوار: الصور والموقع والتفاصيل."),
    };

    let description = arabic::excerpt(Some(&place.description), 160);
    let description = if php::truthy_str(&description) {
      description
    } else {
      fallback_description
    };
    let canonical_path = place.public_path();

    let mut parents = vec![("/mishwar".to_owned(), "مشوار".to_owned())];
    if let (Some(gov_id), Some(gov_name_ar)) = (&gov_id, &gov_name_ar) {
      parents.push((format!("/mishwar/{gov_id}"), gov_name_ar.clone()));
    }

    // PHP `$place->photos->max('updated_at')` skips the photos without a timestamp, and `array_filter` drops a null.
    let timestamps: Vec<Timestamp> = [place.updated_at, place.photos.iter().filter_map(|photo| photo.updated_at).max()]
      .into_iter()
      .flatten()
      .collect();
    let modified = timestamps.iter().copied().max();

    Ok(Preview {
      title,
      share_title: Some(place.name.clone()),
      description: description.clone(),
      canonical_path: canonical_path.clone(),
      image: self.describe(place).await?.url(),
      r#type: "article".to_owned(),
      noindex: place_indexability::is_thin(place, None).await?,
      schema: "WebPage".to_owned(),
      share_path: None,
      published: place.approved_at.or(place.created_at),
      modified,
      main_entity: Some(self.place_entity(place, &canonical_path, &description, gov_name_ar.as_deref()).await?),
      parents,
      parent: None,
      extra_graph: vec![],
      breadcrumb_label: None,
    })
  }

  /// Schema.org `@type` mapped by Mishwar category.
  ///
  /// PORT NOTE: PHP `string|list<string>` is a `Value`: a JSON string or a JSON list of strings.
  pub fn schema_type_for_category(category: &str) -> Value {
    match category {
      "historical" => json!(["TouristAttraction", "LandmarksOrHistoricalBuildings"]),
      "religious" => json!(["TouristAttraction", "PlaceOfWorship"]),
      "food" => json!("FoodEstablishment"),
      "natural" | "viewpoint" | "cultural" | "market" | "abandoned" => json!("TouristAttraction"),
      _ => json!("Place"),
    }
  }

  /// PORT NOTE: async, because `PlacePhoto::display_url` is.
  async fn place_entity(&self, place: &Place, canonical_path: &str, description: &str, gov_name_ar: Option<&str>) -> laravel::Result<Value> {
    let base = {
      let config = laravel::config();
      let seo = config.section::<Seo>();

      seo.base_url.trim_end_matches('/').to_owned()
    };

    let mut images: Vec<String> = vec![];
    for photo in place.photos.iter().take(5) {
      let display_url = photo.display_url().await?;
      let mut url = php::trim(&display_url).to_owned();
      if url.is_empty() {
        continue;
      }
      if !url.starts_with("http://") && !url.starts_with("https://") {
        url = format!("{base}/{}", url.trim_start_matches('/'));
      }
      images.push(url);
    }

    let mut address = json!({
      "@type": "PostalAddress",
      "addressRegion": gov_name_ar,
      "addressCountry": "SY",
    });
    if let Value::Object(address) = &mut address {
      address.retain(|_, v| !(v.is_null() || v.as_str() == Some("")));
    }

    let lat = place.lat.to_f64().unwrap_or_default();
    let lng = place.lng.to_f64().unwrap_or_default();

    let mut entity = json!({
      "@type": Self::schema_type_for_category(&place.category),
      "name": place.name,
      "description": description,
      "url": format!("{base}{canonical_path}"),
      "image": if images.is_empty() { Value::Null } else { json!(images) },
      "geo": {
        "@type": "GeoCoordinates",
        "latitude": php::num(lat),
        "longitude": php::num(lng),
      },
      "address": address,
      // `.$place->lat.` prints the float cast of the column as `(string) $float` does.
      "hasMap": format!("https://www.google.com/maps/search/?api=1&query={},{}", php::float_str(lat), php::float_str(lng)),
    });
    if let Value::Object(entity) = &mut entity {
      entity.retain(|_, v| {
        !(v.is_null() || v.as_str() == Some("") || v.as_array().is_some_and(Vec::is_empty) || v.as_object().is_some_and(serde_json::Map::is_empty))
      });
    }

    Ok(entity)
  }

  /// Only approved places are public; a pending or rejected one stays unseen.
  async fn find(&self, id: i64) -> laravel::Result<Option<Place>> {
    // TODO(port): `find` on a model query is the framework source (database model/query.rs:369) and the form of
    // place_moderation_service.rs, not verified.md (11.5 has `Post::find(id)` and `.find_or_fail(id)`).
    Place::query()
      .filter(Place::status.eq("approved"))
      .with(Place::photos.query(Place::photos_order))
      .find(id)
      .await
  }

  /// PORT NOTE: async, because `PlacePhoto::display_url` is.
  async fn describe(&self, place: &Place) -> laravel::Result<RecordCard> {
    // PORT NOTE: PHP destructured null when neither key exists, which gives null pills. They are "" here.
    let categories = Self::categories()?;
    let [label, glyph] = categories
      .get(&place.category)
      .or_else(|| categories.get("other"))
      .cloned()
      .unwrap_or_default();
    let photo = match place.photos.iter().next() {
      Some(photo) => Some(photo.display_url().await?),
      None => None,
    };

    // PORT NOTE: PHP drew the map point only when `lat` and `lng` were not null. Both columns are NOT NULL and the
    // fields are a `Decimal`, so the icon art of the other branch never happens.
    let mut model = json!({
      "kind": "photo",
      "url": describes_cards::address(&format!("/mishwar/{}", place.id)),
      "kicker": { "icon": "mishwar", "label": "مشوار" },
      "pills": [{ "label": label, "glyph": glyph }],
      "title": place.name,
      // Drawn in place of the photograph when there is none to show.
      // Without a photograph, where the place is on the map of Syria.
      "art": {
        "type": "map",
        "point": [
          php::round(place.lat.to_f64().unwrap_or_default(), 4),
          php::round(place.lng.to_f64().unwrap_or_default(), 4),
        ],
      },
    });
    let photo = photo.filter(|photo| php::truthy_str(photo));
    if let Some(photo) = &photo {
      model["photo"] = json!(photo);
    }

    Ok(RecordCard {
      r#type: Self::card_type().to_owned(),
      key: place.id.to_string(),
      model,
      format: if photo.is_some() { "jpg" } else { "png" }.to_owned(),
    })
  }
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Resolvers/PlacePreview.php (239 lines)
//   confidence: medium
//   todos:      3
//   notes:      #[singleton] struct with #[inject] governorates: Arc<PlaceGovernorates>; resolve and card take &self, categories, card_type, fallback_card and schema_type_for_category (returns a Value: a string or a list) are associated fns; seo_meta::remembered::<Place>(request, "place") -> Option<Place> and SeoRequest::query(&str) -> Option<String> come from seo_meta.rs of the same wave; query() is None for an array value (parse_str port), as PHP is_string($raw) was false; build_preview, place_entity and describe are async because for_place, is_thin and PlacePhoto::display_url are; every photos load applies Place::photos_order; lat and lng are NOT NULL Decimal (to_f64), so the map art always shows (PORT NOTE); hasMap prints php::float_str of the float cast; the JSON-LD floats go through php::num, the card point is php::round f64 printed by RecordCard::version (php::json_encode); not from verified.md: #[inject] Arc field, load(Relation::query(..)), Model::query().with(..).find(id), serde_json Map::retain; the icon art branch of describe is not ported (PORT NOTE), the coordinator decides whether to keep that
//   review:     1 fixed, 1 rejected
