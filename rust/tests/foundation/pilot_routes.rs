//! The pilot wiring: `src/app.rs`, `src/routes/api.rs` and `src/routes/web.rs`. Each of the 14 endpoints of
//! rust/bench/endpoints.json answers through the real application, with rows from the ported factories. The shapes
//! are those of the PHP controllers: the top-level keys of each JSON body, and the component of each Inertia page.
//!
//! PORT NOTE: no Pest file is the source. The shapes come from the PHP controllers and from the tests of each
//! module (tests/Feature/PlacesPublicShapeTest.php, PollTest.php, TransitApiTest.php, ContributorTest.php). The full
//! ports of those files come with their units.
//!
//! TODO(port): foundation.md section 6 asks the unit of app.rs for one page with `X-Forwarded-Proto: https` through
//! a trusted proxy. No pilot response prints the origin of the request: the SEO URLs come from `APP_URL`, the
//! redirects of the pilot send a relative `Location`, and the only paginator with URL fields is the `users` prop of
//! `Admin/Users/Index`. The test goes with the first ported route that prints an absolute URL of the request.

use app::models::abroad_country::AbroadCountry;
use app::models::candidate::Candidate;
use app::models::contributor::Contributor;
use app::models::crossing::Crossing;
use app::models::phonebook_category::PhonebookCategory;
use app::models::phonebook_entry::PhonebookEntry;
use app::models::place::Place;
use app::models::poll::Poll;
use app::models::route::Route;
use app::routes::names;
use app::support::php;
use app::testing::on_mysql;
use laravel::db;
use laravel::model::create;
use laravel::testing::TestResponse;
use laravel::testing::prelude::*;
use serde_json::Value;

const PLACE_NAME: &str = "مطعم الشام";

/// The keys of a JSON object, in the order of the body.
fn keys(value: &Value) -> Vec<&str> {
  value.as_object().map(|map| map.keys().map(String::as_str).collect()).unwrap_or_default()
}

/// What the Inertia client sends after the first page.
async fn inertia_visit(app: &Application, uri: &str) -> TestResponse {
  app
    .get(uri)
    .header("x-inertia", "true")
    .header("x-requested-with", "XMLHttpRequest")
    .await
}

// TODO(port): not from verified.md, first run here: `.create().name(..)` after a custom factory state.
async fn approved_place() -> laravel::Result<Place> {
  Place::factory().approved().create().name(PLACE_NAME).await
}

// TODO(port): not from verified.md, first run here: `for_(Candidate::poll, &poll)` on a parent with a String key.
async fn poll_with_candidate() -> laravel::Result<Poll> {
  let poll = Poll::factory().create().await?;
  Candidate::factory().for_(Candidate::poll, &poll).create().await?;

  Ok(poll)
}

/// PHP `seedCity` of tests/Support/Fixtures.php: the spatial columns are GeoJSON text on SQLite and geometry on
/// MySQL, so the row goes in with raw SQL. `City` has no field for them.
// TODO(port): not from verified.md, first run here: `db::query!(..).update()` for an INSERT, and
// `ST_GeomFromGeoJSON` of a bound text on MySQL.
async fn seed_city(id: &str) -> laravel::Result<()> {
  let (name_ar, name_en) = ("مدينة", "City");
  let center = r#"{"type":"Point","coordinates":[36.72,34.73]}"#;
  let bounds = r#"{"type":"Polygon","coordinates":[[[36.5,34.55],[36.95,34.55],[36.95,34.95],[36.5,34.95],[36.5,34.55]]]}"#;

  if on_mysql() {
    db::query!(
      "INSERT INTO cities (id, name_ar, name_en, center, bounds, zoom, status)
       VALUES ({id}, {name_ar}, {name_en}, ST_GeomFromGeoJSON({center}), ST_GeomFromGeoJSON({bounds}), 12, 'active')"
    )
    .update()
    .await?;
  } else {
    db::query!(
      "INSERT INTO cities (id, name_ar, name_en, center, bounds, zoom, status)
       VALUES ({id}, {name_ar}, {name_en}, {center}, {bounds}, 12, 'active')"
    )
    .update()
    .await?;
  }

  Ok(())
}

/// A stop of `city_id` as the first stop of `route_id`. The point is a spatial column, as in `seed_city`.
// TODO(port): not from verified.md, first run here: the same INSERT forms as `seed_city`, and a column with the
// reserved name `order` in backticks on both databases.
async fn seed_stop(id: &str, city_id: &str, route_id: &str) -> laravel::Result<()> {
  let name_ar = "موقف";
  let point = r#"{"type":"Point","coordinates":[36.72,34.73]}"#;

  if on_mysql() {
    db::query!(
      "INSERT INTO stops (id, city_id, name_ar, geometry)
       VALUES ({id}, {city_id}, {name_ar}, ST_GeomFromGeoJSON({point}))"
    )
    .update()
    .await?;
  } else {
    db::query!(
      "INSERT INTO stops (id, city_id, name_ar, geometry)
       VALUES ({id}, {city_id}, {name_ar}, {point})"
    )
    .update()
    .await?;
  }
  db::query!("INSERT INTO route_stop (route_id, stop_id, `order`) VALUES ({route_id}, {id}, 1)")
    .update()
    .await?;

  Ok(())
}

// ***** routes *****

/// The `// name:` comment of each wired route is the name that PHP gave the route (foundation.md section 9).
#[test]
fn each_wired_route_has_its_php_name() {
  let wired = [
    ("/api/v1/search/global", Some("api.v1.search.global")),
    ("/api/v1/transit/cities", Some("api.v1.transit.cities.index")),
    ("/api/v1/transit/cities/{id}/routes", Some("api.v1.transit.cities.routes.index")),
    ("/api/v1/places", Some("api.v1.places.index")),
    ("/api/v1/places/{id}", Some("api.v1.places.show")),
    ("/api/v1/polls/{idOrSlug}/leaderboard", Some("api.v1.polls.leaderboard")),
    ("/api/v1/contributors", Some("api.v1.contributors.index")),
    ("/api/v1/phonebook", Some("api.v1.phonebook.index")),
    ("/api/v1/abroad/countries", Some("api.v1.abroad.countries.index")),
    ("/api/v1/abroad/countries/{slug}", Some("api.v1.abroad.countries.show")),
    ("/api/v1/crossings", Some("api.v1.crossings.index")),
    // The web pages of the pilot have no name in PHP. `/mishwar/{segment}` merges two PHP routes, so the uri is the
    // PHP uri of each branch.
    ("/", None),
    ("/polls/{slug}", None),
    ("/mishwar", None),
    ("/mishwar/{place}", None),
    ("/mishwar/{governorate}", None),
  ];

  for (uri, name) in wired {
    assert_eq!(names::name_of("GET", uri), name, "{uri}");
  }
}

// ***** api *****

#[laravel::test]
async fn api_places_lists_the_approved_places(app: Application) -> laravel::Result<()> {
  let place = approved_place().await?;
  Place::factory().create().await?;

  let response = app.get("/api/v1/places").await;
  response.assert_ok().assert_json_count_at("data", 1);

  let body = response.json();
  assert_eq!(keys(&body), ["data", "meta"]);
  assert_eq!(keys(&body["meta"]), ["pagination"]);
  assert_eq!(keys(&body["meta"]["pagination"]), ["current_page", "last_page", "per_page", "total"]);
  assert_eq!(
    keys(&body["data"][0]),
    ["id", "name", "category", "description", "lat", "lng", "thumb_url", "saves_count", "url"]
  );
  assert_eq!(body["data"][0]["id"], json!(place.id));
  assert_eq!(body["data"][0]["url"], json!(place.public_path()));

  Ok(())
}

#[laravel::test]
async fn api_place_show_answers_one_place(app: Application) -> laravel::Result<()> {
  let place = approved_place().await?;

  let response = app.get(format!("/api/v1/places/{}", place.id)).await;
  response
    .assert_ok()
    .assert_json_path("data.id", place.id)
    .assert_json_path("data.name", PLACE_NAME)
    .assert_json_path("data.status", "approved")
    .assert_json_path("data.saved_by_me", false)
    .assert_json_structure(json!({ "data": ["user", "photos"] }));
  assert_eq!(keys(&response.json()), ["data"]);

  // PHP `->whereNumber('id')`.
  app.get("/api/v1/places/abc").await.assert_not_found();

  Ok(())
}

#[laravel::test]
async fn api_poll_leaderboard_answers_the_cached_payload(app: Application) -> laravel::Result<()> {
  let poll = poll_with_candidate().await?;

  let response = app.get(format!("/api/v1/polls/{}/leaderboard", poll.slug)).await;
  response
    .assert_ok()
    .assert_header_present("etag")
    .assert_json_path("data.poll.slug", poll.slug.as_str())
    .assert_json_path("data.status", "active");

  let body = response.json();
  assert_eq!(keys(&body), ["data"]);
  assert_eq!(keys(&body["data"]), ["poll", "status", "generated_at", "groups", "rankings", "history"]);

  Ok(())
}

#[laravel::test]
async fn api_transit_cities_answers_the_city_rows(app: Application) -> laravel::Result<()> {
  // PORT NOTE: `TransitCities::for_api` reads the spatial columns with ST_AsGeoJSON. The Pest tests registered that
  // function on SQLite (tests/Feature/TransitApiTest.php:47), which sqlx cannot do, so this runs on MySQL only
  // (DECISIONS.md, Database).
  if !on_mysql() {
    return Ok(());
  }
  seed_city("homs").await?;

  let response = app.get("/api/v1/transit/cities").await;
  response.assert_ok().assert_json_count_at("data", 1).assert_json_path("data.0.id", "homs");
  assert_eq!(keys(&response.json()), ["data"]);

  Ok(())
}

#[laravel::test]
async fn api_transit_routes_answers_the_published_routes_of_a_city(app: Application) -> laravel::Result<()> {
  seed_city("homs").await?;
  // TODO(port): not from verified.md, first run here: `create!` of a model with a String key that the caller gives,
  // and a foreign key column in place of the relation.
  create!(Route {
    id: "homs-1",
    city_id: "homs",
    name_ar: "خط",
    status: "published",
  })
  .await?;
  create!(Route {
    id: "homs-2",
    city_id: "homs",
    name_ar: "مسودة",
    status: "draft",
  })
  .await?;
  // The count of `with_count(Route::stops)` over the join row (the flag of published_routes.rs).
  seed_stop("homs-stop-1", "homs", "homs-1").await?;

  let response = app.get("/api/v1/transit/cities/homs/routes").await;
  response
    .assert_ok()
    .assert_json_count_at("data", 1)
    .assert_json_path("data.0.id", "homs-1")
    .assert_json_path("data.0.stopsCount", 1);

  let body = response.json();
  assert_eq!(keys(&body), ["data"]);
  assert_eq!(
    keys(&body["data"][0]),
    ["id", "cityId", "nameAr", "nameEn", "colorIndex", "priceOld", "priceNew", "stopsCount"]
  );

  // An unknown city is a 404, not an empty list.
  app.get("/api/v1/transit/cities/nowhere/routes").await.assert_not_found();

  Ok(())
}

#[laravel::test]
async fn api_search_global_finds_a_place_by_a_word_of_its_name(app: Application) -> laravel::Result<()> {
  let place = approved_place().await?;

  let response = app.get(format!("/api/v1/search/global?q={}", php::rawurlencode("مطعم"))).await;
  response
    .assert_ok()
    .assert_json_count_at("data.places", 1)
    .assert_json_path("data.places.0.id", place.id)
    .assert_json_path("data.places.0.name", PLACE_NAME);

  let body = response.json();
  assert_eq!(keys(&body), ["data"]);
  assert_eq!(keys(&body["data"]), ["routes", "places", "phonebook", "officials", "govapps", "govtcvs"]);

  Ok(())
}

#[laravel::test]
async fn api_contributors_answers_a_page(app: Application) -> laravel::Result<()> {
  let contributor = Contributor::factory().create().await?;

  let response = app.get("/api/v1/contributors").await;
  response
    .assert_ok()
    .assert_header_present("etag")
    .assert_json_count_at("data", 1)
    .assert_json_path("data.0.id", contributor.id)
    .assert_json_path("meta.pagination.total", 1);
  assert_eq!(keys(&response.json()), ["data", "meta"]);

  Ok(())
}

#[laravel::test]
async fn api_abroad_country_answers_one_country(app: Application) -> laravel::Result<()> {
  create!(AbroadCountry {
    slug: "turkey",
    iso2: "TR",
    name_ar: "تركيا",
    name_en: "Turkey",
  })
  .await?;

  // The list that gives rust/bench/endpoints.json its slugs.
  let list = app.get("/api/v1/abroad/countries").await;
  list.assert_ok();
  let countries = list.json()["data"].as_array().expect("data is a list").clone();
  assert!(countries.iter().any(|country| country["slug"] == "turkey"), "{countries:?}");

  let response = app.get("/api/v1/abroad/countries/turkey").await;
  response.assert_ok().assert_header_present("etag");

  let body = response.json();
  assert_eq!(keys(&body), ["data"]);
  assert_eq!(
    keys(&body["data"]),
    ["slug", "iso2", "name_ar", "name_en", "resource_count", "mission_count", "resources"]
  );
  assert_eq!(body["data"]["slug"], "turkey");

  app.get("/api/v1/abroad/countries/nowhere").await.assert_not_found();
  // PHP `->where('slug', '[a-z0-9-]+')`.
  app.get("/api/v1/abroad/countries/Turkey").await.assert_not_found();

  Ok(())
}

#[laravel::test]
async fn api_phonebook_answers_the_directory(app: Application) -> laravel::Result<()> {
  create!(PhonebookCategory {
    id: "pilot-category",
    label_ar: "طوارئ",
    label_en: "Emergency",
  })
  .await?;
  create!(PhonebookEntry {
    id: "pilot-entry",
    category_id: "pilot-category",
    name_ar: "الإسعاف",
    number: "110",
  })
  .await?;

  let response = app.get("/api/v1/phonebook").await;
  response.assert_ok().assert_header_present("etag");

  let body = response.json();
  assert_eq!(keys(&body), ["data", "meta"]);
  assert_eq!(keys(&body["data"]), ["categories", "entries"]);
  assert_eq!(keys(&body["meta"]), ["categories_count", "entries_count", "filters"]);
  let entries = body["data"]["entries"].as_array().expect("entries is a list");
  assert!(entries.iter().any(|entry| entry["id"] == "pilot-entry"), "{entries:?}");

  Ok(())
}

#[laravel::test]
async fn api_crossings_answers_the_active_crossings(app: Application) -> laravel::Result<()> {
  create!(Crossing {
    slug: "nasib",
    name_ar: "معبر نصيب",
  })
  .await?;

  let response = app.get("/api/v1/crossings").await;
  response.assert_ok().assert_header_present("etag");

  let body = response.json();
  assert_eq!(keys(&body), ["data", "meta"]);
  let crossings = body["data"].as_array().expect("data is a list");
  assert!(crossings.iter().any(|crossing| crossing["slug"] == "nasib"), "{crossings:?}");
  assert_eq!(body["meta"]["total"], json!(crossings.len()));

  Ok(())
}

#[laravel::test]
async fn an_unknown_api_path_is_a_json_404_in_the_api_shape(app: Application) {
  app
    .get("/api/v1/nothing-here")
    .await
    .assert_not_found()
    .assert_header("content-type", "application/json")
    .assert_exact_json(json!({ "message": "Not found.", "code": "not_found" }));
}

/// PHP `shouldRenderJsonWhen` and ApiErrorShape for an error that no route renders
/// (tests/Feature/ApiErrorShapeTest.php:55): the first responder of app.rs.
#[laravel::test]
async fn a_wrong_method_on_an_api_path_is_a_json_405_in_the_api_shape(app: Application) {
  let shaped = json!({ "message": "Method not allowed.", "code": "method_not_allowed" });

  // A client that sent no `Accept` gets JSON too.
  app
    .post("/api/v1/places/1")
    .await
    .assert_method_not_allowed()
    .assert_header("content-type", "application/json")
    .assert_header("cache-control", "no-cache, private")
    .assert_header_present("allow")
    .assert_exact_json(shaped.clone());
  app
    .post("/api/v1/places/1")
    .header("accept", "application/json")
    .await
    .assert_method_not_allowed()
    .assert_exact_json(shaped);
}

// ***** web *****

/// PHP tests/Feature/NotFoundPageTest.php, the first case: `not_found_page::respond` behind the fallback of web.rs.
#[laravel::test]
async fn an_unknown_web_path_is_the_not_found_page(app: Application) {
  let visit = inertia_visit(&app, "/some-non-existent-page").await;
  visit
    .assert_not_found()
    .assert_header("x-inertia", "true")
    .assert_json_path("component", "Errors/NotFound")
    .assert_json_path("props.status", 404)
    .assert_json_path("props.path", "/some-non-existent-page")
    .assert_json_missing_path("props.section")
    .assert_json_count_at("props.transitCities", 0)
    .assert_json_structure(json!({ "props": ["siteNavigation", "sitePopup", "auth"] }));

  // The document leaves through `security_headers::handle`, as every page does.
  let document = app.get("/some-non-existent-page").await;
  document
    .assert_not_found()
    .assert_header_contains("content-type", "text/html")
    .assert_header_present("content-security-policy-report-only");
  document.assert_inertia().component("Errors/NotFound").has("transitCities");

  // A client that asks for JSON keeps the JSON 404 (DECISIONS.md, Wire format).
  app
    .get("/some-non-existent-page")
    .header("accept", "application/json")
    .await
    .assert_not_found()
    .assert_header("content-type", "application/json");
}

#[laravel::test]
async fn the_mishwar_page_is_an_inertia_page_with_the_first_places(app: Application) -> laravel::Result<()> {
  let place = approved_place().await?;

  let response = inertia_visit(&app, "/mishwar").await;
  response
    .assert_ok()
    .assert_header("x-inertia", "true")
    .assert_json_path("component", "Places/Index")
    .assert_json_path("url", "/mishwar")
    .assert_json_count_at("props.initialPlaces.data", 1)
    .assert_json_path("props.initialPlaces.data.0.id", place.id)
    .assert_json_structure(json!({ "props": ["initialPlaces", "governorateHubs", "auth", "client", "seo"] }));

  Ok(())
}

#[laravel::test]
async fn the_place_page_is_the_url_that_the_places_api_gives(app: Application) -> laravel::Result<()> {
  let place = approved_place().await?;

  let list = app.get("/api/v1/places").await;
  let url = list.json()["data"][0]["url"].as_str().expect("a place has a url").to_owned();

  let response = inertia_visit(&app, &url).await;
  response
    .assert_ok()
    .assert_header("x-inertia", "true")
    .assert_json_path("component", "Places/Show")
    .assert_json_path("props.place.id", place.id)
    .assert_json_path("props.place.name", PLACE_NAME)
    .assert_json_structure(json!({ "props": ["place", "governorate", "isThin", "isOwner", "locator", "nearby", "seo"] }));

  // The id alone is not the canonical URL of a place with a name.
  app.get(format!("/mishwar/{}", place.id)).await.assert_moved_permanently();
  // PHP `->where('place', ..)` and `->where('governorate', '[a-z-]+')`: neither pattern takes this segment.
  inertia_visit(&app, "/mishwar/Not_A_Segment").await.assert_not_found();

  Ok(())
}

#[laravel::test]
async fn the_poll_page_is_an_inertia_page_with_its_candidates(app: Application) -> laravel::Result<()> {
  let poll = poll_with_candidate().await?;

  let response = inertia_visit(&app, &format!("/polls/{}", poll.slug)).await;
  response
    .assert_ok()
    .assert_header("x-inertia", "true")
    .assert_json_path("component", "Polls/Show")
    .assert_json_path("props.poll.slug", poll.slug.as_str())
    .assert_json_count_at("props.candidates", 1)
    .assert_json_structure(json!({ "props": ["poll", "candidates", "groups", "voteDay", "seo"] }));

  Ok(())
}

#[laravel::test]
async fn the_home_page_is_an_html_document_with_the_page_object(app: Application) {
  let response = app.get("/").await;

  response
    .assert_ok()
    .assert_header_contains("content-type", "text/html")
    .assert_see_html("<title inertia>");
  // `.with_head(..)` of app.rs: the framework prints no title tag of its own next to the one of the root view.
  let html = response.text();
  assert!(html.starts_with("<!DOCTYPE html>"), "{html}");
  assert_eq!(html.matches("<title").count(), 1, "{html}");

  response.assert_inertia().component("Home").url("/").has("auth").has("client").has("seo");
}

// PORT STATUS
//   source:     none, a test of the pilot wiring (rust/bench/endpoints.json, the PHP controllers and routes/*.php)
//   confidence: medium
//   todos:      6
//   notes:      the first tests that run the ported handlers, services and factories of the pilot against a database, so a failure here is more likely in the code under test than in the test; five flags mark the forms that are not from verified.md and run here first: `.create().name(..)` on a factory with a custom state, `Candidate::factory().for_(Candidate::poll, &poll)` on a String key, create!(Route { .. }) with a String key and a foreign key column in place of the relation, db::query!(..).update() for an INSERT with ST_GeomFromGeoJSON on MySQL and a backticked `order` column; also not from verified.md, without a flag: create!(PhonebookEntry { .. }) and create!(Crossing { .. }) with only the required columns, assert_json_path with an i64, assert_json_count_at on a nested path, TestResponse as the return type of a helper, `response.text()` after other assertions, a plain #[test] next to #[laravel::test]; the sixth flag is the X-Forwarded-Proto page of foundation.md section 6, which no pilot response can show; api_transit_cities runs on MySQL only (ST_AsGeoJSON), the routes test runs on both (its reads have no spatial function) and its routes cache key belongs to this test alone; the phonebook and crossings tests look for their own row because migrations and the JSON fallback may add rows; the 404 and 405 tests assert the bodies of api_error_shape and of the first responder of app.rs; an_unknown_web_path_is_the_not_found_page is the first check of a responder that returns a Page (the flag of not_found_page.rs): transitCities is empty there because the test seeds no city
//   review:     3 fixed, 0 rejected
