//! /transit/city/{id}: the public transport map of one city.

use std::sync::LazyLock;

use regex::Regex;
use serde_json::{Value, json};

use crate::config::seo::Seo;
use crate::models::city::City;
use crate::models::route::Route;
use crate::support::facts;
use crate::support::php;
use crate::support::seo::og::record_card::RecordCard;
use crate::support::seo::og::transit_lines;
use crate::support::seo::preview::arabic::{self, CountedForms};
use crate::support::seo::preview::describes_cards;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::seo_meta::{self, SeoRequest};

/// PORT NOTE: PHP `['/transit', 'ترانزيت سوريا']`, a pair of path and label. `Preview::parent` takes owned strings.
pub const PARENT: (&str, &str) = ("/transit", "ترانزيت سوريا");

static CITY_PATH: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^/transit/city/([a-z0-9\-]+)$#"));

static CITY_KEY: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^[a-z0-9\-]+$#"));

pub fn card_type() -> &'static str {
  "city"
}

pub fn fallback_card() -> &'static str {
  "transit"
}

pub async fn resolve(request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
  let Some(id) = CITY_PATH.captures(path).and_then(|m| m.get(1)).map(|group| group.as_str()) else {
    return Ok(None);
  };

  let city = match seo_meta::remembered::<City>(request, "city") {
    Some(city) => Some(city),
    None => City::find(id).await?,
  };
  let Some(city) = city else {
    return Ok(None);
  };

  // PERF(port): `get(['id', 'name_ar'])` read two columns. The relation query reads every column of `routes`.
  let routes = city
    .routes()
    .filter(Route::status.eq("published"))
    .order_by(Route::name_ar)
    .order_by(Route::id)
    .get()
    .await?;

  let route_count = routes.len() as i64;
  let share_title = format!("مواصلات {} وخطوط السرافيس والباصات", city.name_ar);

  let description = if route_count > 0 {
    let noun = arabic::counted(
      route_count,
      &CountedForms {
        one: "خط",
        two: "خطّان",
        few: "خطوط",
        many: "خطاً",
      },
    );

    format!(
      "دليل مواصلات {} التفاعلي: {route_count} {noun} منشور لخطوط السرافيس والباصات والمواقف على الخريطة مع المسارات والأجرة في ترانزيت سوريا.",
      city.name_ar
    )
  } else {
    format!(
      "دليل مواصلات {} التفاعلي: خطوط السرافيس والباصات والمواقف على الخريطة مع المسارات والأجرة في ترانزيت سوريا.",
      city.name_ar
    )
  };

  let mut main_entity = None;
  if route_count > 0 {
    let base = {
      let config = laravel::config();
      let seo = config.section::<Seo>();

      seo.base_url.trim_end_matches('/').to_owned()
    };
    let mut item_list_elements: Vec<Value> = vec![];
    for (index, route) in routes.iter().enumerate() {
      item_list_elements.push(json!({
        "@type": "ListItem",
        "position": index + 1,
        "name": route.name_ar,
        "url": format!("{base}{path}?route={}", route.id),
      }));
    }

    main_entity = Some(json!({
      "@type": "ItemList",
      "name": format!("خطوط المواصلات في {}", city.name_ar),
      "numberOfItems": route_count,
      "itemListElement": item_list_elements,
    }));
  }

  Ok(Some(Preview {
    title: format!("{share_title} | ترانزيت سوريا"),
    share_title: Some(share_title),
    description,
    canonical_path: path.to_owned(),
    image: describe(&city, Some(route_count)).await?.url(),
    schema: "CollectionPage".to_owned(),
    parent: Some((PARENT.0.to_owned(), PARENT.1.to_owned())),
    main_entity,
    breadcrumb_label: Some(format!("مواصلات {}", city.name_ar)),
    r#type: "website".to_owned(),
    noindex: false,
    share_path: None,
    published: None,
    modified: None,
    extra_graph: vec![],
    parents: vec![],
  }))
}

pub async fn card(key: &str) -> laravel::Result<Option<RecordCard>> {
  let city = if CITY_KEY.is_match(key) { City::find(key).await? } else { None };

  match city {
    None => Ok(None),
    Some(city) => Ok(Some(describe(&city, None).await?)),
  }
}

async fn describe(city: &City, route_count: Option<i64>) -> laravel::Result<RecordCard> {
  let routes = match route_count {
    Some(route_count) => route_count,
    None => city.routes().filter(Route::status.eq("published")).count().await? as i64,
  };
  let lines = if routes > 0 {
    // PORT NOTE: `for_city` takes the palette as `&[String]` (transit_lines.rs). PHP read the key with no `??` and
    // passed it to an `array` parameter, so a missing key or a value that is not an array threw. It is an `Err` here.
    let palette: Vec<String> = facts::transit()?
      .get("route_palette")
      .ok_or_else(|| laravel::Error::msg("Undefined array key \"route_palette\""))?
      .as_array()
      .ok_or_else(|| laravel::Error::msg("TransitLines::forCity(): Argument #2 ($palette) must be of type array"))?
      .iter()
      .map(php::value_to_string)
      .collect();

    transit_lines::for_city(&city.id, &palette).await?
  } else {
    vec![]
  };

  let mut pills: Vec<Value> = vec![];
  if routes > 0 {
    pills.push(json!({
      "label": format!(
        "{routes} {}",
        arabic::counted(
          routes,
          &CountedForms {
            one: "خط",
            two: "خطّان",
            few: "خطوط",
            many: "خطاً",
          }
        )
      ),
    }));
  }

  // The city's published lines as the map draws them; a city with
  // none yet shows the section icon.
  let art = if lines.is_empty() {
    json!({ "type": "icon", "icon": "transit" })
  } else {
    json!({
      "type": "network",
      "lines": lines.iter().map(|line| json!({ "colour": line.colour, "points": line.points })).collect::<Vec<Value>>(),
      "icon": "transit",
    })
  };

  Ok(RecordCard {
    r#type: card_type().to_owned(),
    key: city.id.clone(),
    model: json!({
      "kind": "split",
      "url": describes_cards::address(&format!("/transit/city/{}", city.id)),
      "kicker": { "icon": "transit", "label": "ترانزيت سوريا" },
      "pills": pills,
      "title": format!("خطوط السرافيس في {}", city.name_ar),
      "subtitle": "خريطة خطوط السرافيس والباصات والمواقف والأجرة",
      "art": art,
    }),
    format: "png".to_owned(),
  })
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Resolvers/TransitCityPreview.php (126 lines)
//   confidence: medium
//   todos:      0
//   notes:      module with the resolver and card source contracts of inertia.md section 6; PARENT is a (&str, &str) pair that TransitRoutePreview reads; SeoRequest and remembered::<City> come from seo_meta.rs (seo_meta.rs:278); city.routes() is the same db::Builder<Route> that Route::query() returns (docs/model-relationships.md:454, model-macros relation.rs:417), so order_by and get on it are the verified.md forms of a model query; a missing or non-array route_palette is an Err as PHP threw (a JSON object, which PHP took as an array, is an Err too); the routes are whole Route models (PERF); describe is async and returns laravel::Result, route_count is an i64; the palette is mapped to Vec<String> for transit_lines::for_city; the points of a line are f64 pairs inside the card model, which RecordCard::version prints with php::json_encode; `art` is built in a let before the card model
//   review:     4 fixed, 0 rejected
