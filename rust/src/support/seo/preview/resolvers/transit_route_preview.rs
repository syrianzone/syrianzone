//! /transit/city/{id}?route={routeId}: one published route selected on a city
//! map. Listed before TransitCityPreview, which owns the same path without the
//! parameter.

use std::sync::LazyLock;

use regex::Regex;
use serde_json::{Value, json};

use crate::models::city::City;
use crate::models::route::Route;
use crate::support::facts;
use crate::support::php;
use crate::support::seo::og::record_card::RecordCard;
use crate::support::seo::og::transit_lines;
use crate::support::seo::preview::arabic::{self, CountedForms};
use crate::support::seo::preview::describes_cards;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::preview::resolvers::transit_city_preview;
use crate::support::seo::seo_meta::SeoRequest;

static CITY_PATH: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^/transit/city/([a-z0-9\-]+)$#"));

static ROUTE_ID: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^[A-Za-z0-9_\-]+$#"));

pub fn card_type() -> &'static str {
  "route"
}

pub fn fallback_card() -> &'static str {
  "transit"
}

pub async fn resolve(request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
  let route_id = request.query("route");
  let city_id = CITY_PATH.captures(path).and_then(|m| m.get(1)).map(|group| group.as_str());
  let (Some(city_id), Some(route_id)) = (city_id, route_id) else {
    return Ok(None);
  };

  // Some cities share one map (Damascus and its countryside), so a route
  // of one is a valid selection on the page of the other.
  let route = find(&route_id).await?;
  let Some(route) = route.filter(|route| City::map_group(city_id).contains(&route.city_id)) else {
    return Ok(None);
  };

  let city = route.city.name_ar.clone();

  Ok(Some(Preview {
    title: format!("{} | مواصلات {city}", route.name_ar),
    share_title: Some(route.name_ar.clone()),
    description: format!("مسار ومواقف {} في {city} على خريطة ترانزيت سوريا.", route.name_ar),
    canonical_path: path.to_owned(),
    image: describe(&route).await?.url(),
    parent: Some((transit_city_preview::PARENT.0.to_owned(), transit_city_preview::PARENT.1.to_owned())),
    share_path: Some(format!("{path}?route={}", route.id)),
    r#type: "website".to_owned(),
    noindex: false,
    schema: "WebPage".to_owned(),
    published: None,
    modified: None,
    main_entity: None,
    extra_graph: vec![],
    breadcrumb_label: None,
    parents: vec![],
  }))
}

pub async fn card(key: &str) -> laravel::Result<Option<RecordCard>> {
  let route = find(key).await?;

  match route {
    None => Ok(None),
    Some(route) => Ok(Some(describe(&route).await?)),
  }
}

async fn find(id: &str) -> laravel::Result<Option<Route>> {
  if !ROUTE_ID.is_match(id) {
    return Ok(None);
  }

  // TODO(port): `find` on a query after `filter` and `with` is not in verified.md (model/query.rs:369). It is the
  // form of services/polls/poll_directory.rs.
  Route::query().filter(Route::status.eq("published")).with(Route::city).find(id).await
}

async fn describe(route: &Route) -> laravel::Result<RecordCard> {
  let colour = route_colour(route.color_index)?;

  // The route drawn from its real path, over the other lines of its city.
  // PORT NOTE: `for_city` takes the palette as `&[String]` (transit_lines.rs).
  let palette: Vec<String> = facts::transit()?["route_palette"]
    .as_array()
    .into_iter()
    .flatten()
    .map(php::value_to_string)
    .collect();
  let lines = transit_lines::for_city(&route.city_id, &palette).await?;
  let focus = lines.iter().position(|line| line.id == route.id);
  let stops = transit_lines::stops(route).await?;

  let mut pills: Vec<Value> = vec![json!({ "label": route.city.name_ar })];
  if !stops.is_empty() {
    let count = stops.len() as i64;
    pills.push(json!({
      "label": format!(
        "{count} {}",
        arabic::counted(
          count,
          &CountedForms {
            one: "موقف",
            two: "موقفان",
            few: "مواقف",
            many: "موقفاً",
          }
        )
      ),
    }));
  }
  if let Some(focus) = focus {
    let km = transit_lines::kilometres(&lines[focus].points);
    if km >= 0.5 {
      let shown = if km < 10.0 {
        php::number_format(km, 1, ".", ",")
      } else {
        php::float_str(php::round(km, 0))
      };
      pills.push(json!({ "label": format!("نحو {shown} كم") }));
    }
  }

  // Without its geometry the renderer draws the section icon instead.
  let mut art = json!({ "type": "route", "colour": colour, "icon": "transit" });
  if let Some(focus) = focus {
    // PORT NOTE: PHP `$art += [..]` adds the keys that `$art` does not have. It has none of the three.
    art["lines"] = json!(
      lines
        .iter()
        .map(|line| json!({ "colour": line.colour, "points": line.points }))
        .collect::<Vec<Value>>()
    );
    art["focus"] = json!(focus);
    art["stops"] = json!(stops);
  }

  Ok(RecordCard {
    r#type: card_type().to_owned(),
    key: route.id.clone(),
    model: json!({
      "kind": "split",
      "url": describes_cards::address(&format!("/transit/city/{}", route.city_id)),
      "kicker": { "icon": "transit", "label": "ترانزيت سوريا" },
      "pills": pills,
      "title": route.name_ar,
      "art": art,
    }),
    format: "png".to_owned(),
  })
}

/// The colour the map draws this route in: the shared palette, wrapped.
fn route_colour(color_index: i64) -> laravel::Result<String> {
  let palette = facts::transit()?["route_palette"].as_array();
  let palette = palette.map(Vec::as_slice).unwrap_or_default();
  // PORT NOTE: PHP threw `DivisionByZeroError` for an empty palette. A `%` by zero panics in Rust, and a panic does
  // not reach the `catch (\Throwable)` of `Previews`, so it is an `Err` here.
  if palette.is_empty() {
    return Err(laravel::Error::msg("Modulo by zero"));
  }

  Ok(php::value_to_string(&palette[color_index.unsigned_abs() as usize % palette.len()]))
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Resolvers/TransitRoutePreview.php (126 lines)
//   confidence: medium
//   todos:      1
//   notes:      module with the resolver and card source contracts of inertia.md section 6; SeoRequest comes from seo_meta.rs, and its query(key) -> Option<String> is None for an array value as PHP is_string was (seo_meta.rs:159); find is Route::query().filter(..).with(Route::city).find(id), not in verified.md (TODO); route.city is read as the loaded BelongsTo (route.city.name_ar); describe and find are async and return laravel::Result; route_colour returns laravel::Result<String> and an Err for an empty palette; (string) round($km) is php::float_str(php::round(km, 0)); art gets its three keys by IndexMut on the json! object; focus is a usize index; the stop and line points are f64 pairs inside the card model, which RecordCard::version prints with php::json_encode
//   review:     2 fixed, 1 rejected
