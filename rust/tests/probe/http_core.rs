use app::probe::http;
use laravel::testing::prelude::*;

use crate::support::{self, wire};

#[laravel::test]
async fn groups_prefixes_and_a_second_version(app: Application) {
  let root = app.get("/api/probe/ping").await;
  assert_eq!(wire(&root), r#"200 {"pong":true,"version":"root"}"#);
  root
    .assert_header("content-type", "application/json")
    .assert_header("x-probe-global", "1")
    .assert_header_missing("x-probe-group");

  let v1 = app.get("/api/probe/v1/ping").await;
  assert_eq!(wire(&v1), r#"200 {"pong":true,"version":"v1"}"#);
  v1.assert_header("x-probe-group", "v1").assert_header("x-probe-global", "1");

  // Routing ignores a trailing slash.
  app.get("/api/probe/v1/ping/").await.assert_ok();
}

#[laravel::test]
fn routes_are_named_by_their_handler(_app: Application) -> laravel::Result<()> {
  assert_eq!(route!(http::item, 42)?, "http://localhost/api/probe/v1/items/42");
  assert_eq!(route!(http::target)?, "http://localhost/probe/target");

  // `ping_v1` handles four routes, so no URL names it.
  let error = route!(http::ping_v1).unwrap_err();
  assert!(error.to_string().contains("handles more than one route"), "{error}");

  Ok(())
}

#[laravel::test]
async fn parameter_types_are_the_constraints(app: Application) {
  assert_eq!(wire(&app.get("/api/probe/v1/items/42").await), r#"200 {"id":42}"#);
  assert_eq!(wire(&app.get("/api/probe/v1/items/abc").await), r#"404 {"message":"Not Found"}"#);
  assert_eq!(wire(&app.get("/api/probe/v1/items/-1").await), r#"404 {"message":"Not Found"}"#);

  app.get("/api/probe/v1/kinds/cafe").await.assert_ok().assert_see("cafe");
  app.get("/api/probe/v1/kinds/bar").await.assert_not_found();

  app.delete("/api/probe/v1/quran-bookmarks/2/255").await.assert_no_content();
  app.delete("/api/probe/v1/quran-bookmarks/x/1").await.assert_not_found();
  assert_eq!(
    wire(&app.delete("/api/probe/v1/quran-bookmarks/115/1").await),
    "404 {\"message\":\"العنصر غير موجود.\"}"
  );

  assert_eq!(wire(&app.get("/api/probe/v1/archive").await), r#"200 {"year":null}"#);
  assert_eq!(wire(&app.get("/api/probe/v1/archive/2026").await), r#"200 {"year":2026}"#);
  assert_eq!(wire(&app.get("/api/probe/v1/files/a/b/c.txt").await), r#"200 {"path":"a/b/c.txt"}"#);
}

#[laravel::test]
async fn models_bind_by_key_and_by_another_column(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let post = support::post(&author, "First", "first").await?;

  app
    .get(format!("/api/probe/v1/posts/{}", post.id))
    .await
    .assert_ok()
    .assert_json_path("slug", "first");
  app
    .get("/api/probe/v1/posts/by-slug/first")
    .await
    .assert_ok()
    .assert_json_path("id", post.id);
  assert_eq!(
    wire(&app.get(format!("/api/probe/v1/posts/{}/sections/votes", post.id)).await),
    format!(r#"200 {{"post":{},"section":"votes"}}"#, post.id)
  );

  // A missing row and a key that does not parse answer the same 404.
  assert_eq!(wire(&app.get("/api/probe/v1/posts/999999").await), r#"404 {"message":"Not Found"}"#);
  assert_eq!(wire(&app.get("/api/probe/v1/posts/first").await), r#"404 {"message":"Not Found"}"#);
  assert_eq!(
    wire(&app.get("/api/probe/v1/posts/by-slug/missing").await),
    r#"404 {"message":"Not Found"}"#
  );

  Ok(())
}

#[laravel::test]
async fn a_handler_takes_what_it_needs(app: Application) {
  let response = app
    .get("/api/probe/v1/extractors/7?page=3&sort=votes&ignored=1")
    .header("accept-language", "ar")
    .header("x-probe", "yes")
    .token("abc")
    .with_ip([203, 0, 113, 7])
    .await;

  response.assert_ok().assert_exact_json(json!({
    "id": 7,
    "page": 3,
    "sort": "votes",
    "accept_language": "ar",
    "x_probe": "yes",
    "bearer": "abc",
    "ip": "203.0.113.7",
    "greeting": "Marhaba, Sham!",
    "region": "damascus",
    "limit": 25,
    "enabled": true,
    "token": null,
    "tags": [],
    "method": "GET",
    "path": "/api/probe/v1/extractors/7",
    "url": "http://localhost/api/probe/v1/extractors/7",
    "full_url": "http://localhost/api/probe/v1/extractors/7?page=3&sort=votes&ignored=1",
    "host": "localhost",
    "wants_json": false,
    "expects_json": true,
    "route_param": "7",
  }));

  // A query field with a fallback drops a bad value, it does not fail the request.
  app
    .get("/api/probe/v1/extractors/7?page=0&sort=bogus")
    .await
    .assert_ok()
    .assert_json_path("page", 1)
    .assert_json_path("sort", json!(null));
}

#[laravel::test]
async fn responses_carry_a_status_and_headers(app: Application) {
  let accepted = app.get("/api/probe/accepted").await;
  assert_eq!(wire(&accepted), r#"202 {"queued":true}"#);
  accepted.assert_header("x-probe-job", "queued");

  let teapot = app.get("/api/probe/teapot").await;
  assert_eq!(wire(&teapot), r#"418 {"tea":true}"#);
  teapot.assert_header("x-probe-a", "1").assert_header("cache-control", "no-store");

  assert_eq!(wire(&app.post("/api/probe/created").await), r#"201 {"id":7}"#);
  assert_eq!(wire(&app.delete("/api/probe/no-content").await), "204 ");
}

#[laravel::test]
async fn a_view_with_another_content_type(app: Application) {
  let response = app.get("/probe/sitemap.xml").await;

  response
    .assert_ok()
    .assert_header("content-type", "application/xml; charset=utf-8")
    .assert_view_is("probe.sitemap")
    .assert_view_has("urls.0.lastmod", "2026-12-01")
    // The `&` of the URL is escaped, which XML needs too.
    .assert_see_html("<url><loc>https://syrian.zone/places?city=homs&amp;page=2</loc><lastmod>2026-12-01</lastmod></url>");
  assert!(
    response.text().starts_with("<?xml version=\"1.0\" encoding=\"UTF-8\"?>"),
    "{}",
    response.text()
  );
}

#[laravel::test]
async fn redirects(app: Application) {
  app.get("/probe/redirect/path").await.assert_found().assert_redirect_to("/probe/target");
  app.get("/probe/redirect/route").await.assert_found().assert_redirect_to("/probe/target");
  app
    .get("/probe/redirect/param")
    .await
    .assert_redirect_to("/api/probe/v1/items/42?tab=votes");
  app.get("/probe/redirect/permanent").await.assert_moved_permanently();
  app
    .get("/probe/redirect/away")
    .await
    .assert_status(303)
    .assert_header("location", "https://example.com/landing");
  app.get("/probe/old-target").await.assert_found().assert_redirect_to("/probe/target");
  app
    .get("/probe/older/7")
    .await
    .assert_moved_permanently()
    .assert_redirect_to("/probe/target?from=7");
  app.get("/probe/redirect/path").follow_redirects().await.assert_ok().assert_see("target");

  // `Redirect::to` sends the path as it is given. `redirect!` and the framework's own redirects send absolute URLs.
  // PHP sent an absolute URL for `redirect('/path')` too.
  app.get("/probe/redirect/path").await.assert_header("location", "/probe/target");
  app
    .get("/probe/redirect/route")
    .await
    .assert_header("location", "http://localhost/probe/target");
  app.get("/probe/old-target").await.assert_header("location", "/probe/target");
}

#[laravel::test]
async fn web_errors_are_pages_and_json_on_request(app: Application) {
  // A browser gets the framework's own HTML page. A 403 shows its message, another client error the status's reason.
  // PORT NOTE: the skeleton's `error_page()` rendered the Inertia `Error` page here. The ported HandleInertiaRequests
  // has none, because the PHP app has no `Error` component and no error views, so Laravel drew its own page
  // (inertia.md section 2).
  app
    .get("/probe/aborts/message")
    .await
    .assert_forbidden()
    .assert_header("content-type", "text/html; charset=utf-8")
    .assert_see_html("<title>403 Forbidden</title>")
    .assert_see_html("<strong>403</strong><span>Only editors may do this.</span>");
  // TODO(port): when src/app.rs registers `not_found_page::respond` (inertia.md section 10), this 404 becomes the
  // Inertia page `Errors/NotFound`, as PHP's NotFoundPage rendered it. Assert that page here then.
  app
    .get("/probe/nothing-here")
    .await
    .assert_not_found()
    .assert_header("content-type", "text/html; charset=utf-8")
    .assert_see_html("<strong>404</strong><span>Not Found</span>");

  // The same route answers JSON when the client asks for it.
  assert_eq!(
    wire(&app.get("/probe/aborts/message").header("accept", "application/json").await),
    r#"403 {"message":"Only editors may do this."}"#
  );
}

#[laravel::test]
async fn the_session_on_web_routes(app: Application) {
  let first = app.post("/probe/session").await;
  first
    .assert_redirect_to("/probe/session")
    .assert_session_has("probe.visits", 1)
    .assert_session_has("probe.notice", "seen")
    .assert_cookie_present("laravel_session")
    .assert_cookie_present("XSRF-TOKEN");

  // The cookies of a response carry the session to the next request. A flashed value lives for that one request.
  let second = app.get("/probe/session").with_cookies_from(&first).await;
  assert_eq!(wire(&second), r#"200 {"visits":1,"notice":"seen","has_token":true}"#);
  let third = app.get("/probe/session").with_cookies_from(&second).await;
  assert_eq!(wire(&third), r#"200 {"visits":1,"notice":null,"has_token":true}"#);

  // A test may seed the session.
  app
    .post("/probe/session")
    .with_session(json!({ "probe": { "visits": 41 } }))
    .await
    .assert_session_has("probe.visits", 42);
}

#[laravel::test]
async fn aborts_on_api_routes_are_json(app: Application) {
  let get = async |case: &str| wire(&app.get(format!("/api/probe/aborts/{case}")).await);

  assert_eq!(get("none").await, "200 no abort");
  assert_eq!(get("plain").await, r#"404 {"message":"Not Found"}"#);
  assert_eq!(get("message").await, r#"403 {"message":"Only editors may do this."}"#);
  assert_eq!(get("if").await, r#"409 {"message":"Conflict"}"#);
  assert_eq!(get("option").await, r#"404 {"message":"Not Found"}"#);
  assert_eq!(get("arabic").await, "403 {\"message\":\"لا تملك صلاحية تنفيذ هذا الإجراء\"}");

  let limited = app.get("/api/probe/aborts/header").await;
  assert_eq!(wire(&limited), r#"429 {"message":"Too Many Requests"}"#);
  limited.assert_header("retry-after", "60");
}

#[laravel::test]
async fn the_framework_error_bodies_on_api_routes(app: Application) {
  // An unknown route under /api reaches the fallback of src/routes/api.rs.
  assert_eq!(wire(&app.get("/api/probe/nothing-here").await), r#"404 {"message":"Not Found"}"#);

  // The wrong method for a route that exists. No route matched, so the framework does not know that this is an API
  // request, and it renders an HTML page unless the client asks for JSON.
  let html = app.post("/api/version").await;
  html
    .assert_method_not_allowed()
    .assert_header("allow", "GET,HEAD")
    .assert_header("content-type", "text/html; charset=utf-8")
    .assert_see("405")
    .assert_see("Method Not Allowed");
  assert_eq!(
    wire(&app.post("/api/version").header("accept", "application/json").await),
    r#"405 {"message":"Method Not Allowed"}"#
  );

  // The responder of `probe::errors::configure` makes it JSON for every client under its path.
  let wrong_method = app.post("/api/probe/ping").await;
  assert_eq!(wire(&wrong_method), r#"405 {"message":"Method Not Allowed"}"#);
  wrong_method
    .assert_header("allow", "GET,HEAD")
    .assert_header("content-type", "application/json");

  // HEAD reaches a GET route, and OPTIONS answers 200 with the Allow header.
  let head = app.request(laravel::http::Method::HEAD, "/api/probe/ping").await;
  assert_eq!(wire(&head), "200 ");
  head.assert_header("content-length", "30");
  let options = app.request(laravel::http::Method::OPTIONS, "/api/probe/ping").await;
  assert_eq!(wire(&options), "200 ");
  options.assert_header("allow", "GET,HEAD");

  // In tests APP_DEBUG is on, so every 5xx carries the real message and the debug keys.
  app
    .get("/api/probe/aborts/error")
    .await
    .assert_internal_server_error()
    .assert_exact_json_structure(json!(["message", "error", "file", "line", "causes"]))
    .assert_json_path("message", "the probe failed on purpose")
    .assert_json_path("error", "laravel::error::Message")
    .assert_json_path("file", "src/probe/http.rs")
    .assert_json_path("causes", json!([]));
  app
    .get("/api/probe/aborts/panic")
    .await
    .assert_internal_server_error()
    .assert_json_path("error", "laravel::errors::panic::Panic");
  app
    .get("/api/probe/status-errors/storage")
    .await
    .assert_internal_server_error()
    .assert_json_path("message", "the storage disk failed")
    .assert_json_path("error", "app::probe::errors::StatusError")
    .assert_json_path("causes", json!(["disk full"]));
  app
    .get("/api/probe/aborts/with")
    .await
    .assert_service_unavailable()
    .assert_json_path("message", "We are upgrading. Back in a minute.")
    .assert_json_path("error", "laravel::error::HttpError");

  // Every response carries these headers. `x-request-id` is new for each request.
  app
    .get("/api/probe/ping")
    .await
    .assert_header("x-frame-options", "SAMEORIGIN")
    .assert_header("x-content-type-options", "nosniff")
    .assert_header_missing("access-control-allow-origin")
    .assert_header_present("x-request-id");

  // PORT NOTE: the skeleton allowed any origin, so this was `*`. The ported `src/config/cors.rs` lists the origins
  // of config/cors.php with credentials, so only a listed `Origin` gets the header, and it gets its own value back.
  // APP_ENV is `testing` here, which adds the two :3000 origins.
  app
    .get("/api/probe/ping")
    .header("origin", "http://localhost:3000")
    .await
    .assert_header("access-control-allow-origin", "http://localhost:3000")
    .assert_header("access-control-allow-credentials", "true");
  app
    .get("/api/probe/ping")
    .header("origin", "https://spa.example.com")
    .await
    .assert_header_missing("access-control-allow-origin");
}

#[laravel::test(app = support::production)]
async fn a_500_hides_its_message_in_production(app: Application) {
  assert_eq!(wire(&app.get("/api/probe/aborts/error").await), r#"500 {"message":"Server Error"}"#);
  assert_eq!(wire(&app.get("/api/probe/aborts/panic").await), r#"500 {"message":"Server Error"}"#);
  // `abort_with` is the one way to send a message with a 5xx.
  assert_eq!(
    wire(&app.get("/api/probe/aborts/with").await),
    r#"503 {"message":"We are upgrading. Back in a minute."}"#
  );
  assert_eq!(
    wire(&app.get("/api/probe/status-errors/storage").await),
    r#"500 {"message":"Server Error"}"#
  );
}

#[laravel::test]
async fn error_types_become_responses(app: Application) {
  let get = async |uri: &str| wire(&app.get(uri).await);

  // `Status` derive: the variant's status and its Display text.
  assert_eq!(
    get("/api/probe/status-errors/conflict").await,
    r#"409 {"message":"The promise is already resolved."}"#
  );
  assert_eq!(
    get("/api/probe/status-errors/quota").await,
    r#"429 {"message":"The vote quota is used up."}"#
  );
  assert_eq!(get("/api/probe/status-errors/none").await, "200 no error");

  // A renderer registered with `with_errors`.
  assert_eq!(
    get("/api/probe/domain-error").await,
    "403 {\"message\":\"لا يمكن تعديل وعد منشور\",\"code\":\"promise_locked\"}"
  );

  // An error that implements `IntoResponse`.
  assert_eq!(
    get("/api/probe/rooms/full").await,
    r#"409 {"message":"The room is full.","code":"room_full"}"#
  );
  assert_eq!(
    get("/api/probe/rooms/x9").await,
    r#"404 {"message":"The room `x9` does not exist.","code":"room_missing"}"#
  );
  assert_eq!(get("/api/probe/rooms/open").await, r#"200 {"room":"open"}"#);
}

#[laravel::test]
async fn middleware_on_a_route(app: Application) {
  // With parameters.
  assert_eq!(
    wire(&app.get("/api/probe/v1/guarded").await),
    r#"403 {"message":"The x-probe-key header is missing or wrong."}"#
  );
  app.get("/api/probe/v1/guarded").header("x-probe-key", "secret").await.assert_ok();

  // With an extracted config section, and as a type with state.
  app
    .get("/api/probe/v1/stamped")
    .await
    .assert_ok()
    .assert_header("x-probe-region", "damascus")
    .assert_header("x-probe-version", "1.0")
    .assert_header("x-probe-group", "v1");

  // `without_middleware` takes the group's middleware off one route.
  app
    .get("/api/probe/v1/unstamped")
    .await
    .assert_ok()
    .assert_header_missing("x-probe-group")
    .assert_header("x-probe-global", "1");
}

#[laravel::test]
async fn a_rate_limit(app: Application) {
  let first = app.get("/api/probe/limited").await;
  first
    .assert_ok()
    .assert_header("x-ratelimit-limit", "2")
    .assert_header("x-ratelimit-remaining", "1");
  app
    .get("/api/probe/limited")
    .await
    .assert_ok()
    .assert_header("x-ratelimit-remaining", "0");

  let limited = app.get("/api/probe/limited").await;
  assert_eq!(wire(&limited), r#"429 {"message":"Too Many Attempts."}"#);
  limited
    .assert_header("retry-after", "30")
    .assert_header("x-ratelimit-limit", "2")
    .assert_header("x-ratelimit-remaining", "0")
    .assert_header_present("x-ratelimit-reset");

  // Another client has its own counter. The key is the IP address for a guest.
  app.get("/api/probe/limited").with_ip([203, 0, 113, 9]).await.assert_ok();

  // The bucket refills with time, one request every 30 seconds here.
  app.travel(31.seconds());
  app.get("/api/probe/limited").await.assert_ok();
}
