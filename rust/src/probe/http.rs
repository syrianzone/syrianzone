use laravel::config::Section;
use laravel::http::{Created, HeaderMap, NoContent};
use laravel::prelude::*;
use laravel::view::View;
use serde::Deserialize;
use serde_json::{Value, json};

use super::config::ProbeSettings;
use super::errors::{DomainError, ResponseError, StatusError};
use super::models::{Post, Sector};
use super::services::Greeter;

// ***** routes, groups, prefixes *****

pub async fn ping() -> Json<Value> {
  Json(json!({ "pong": true, "version": "root" }))
}

pub async fn ping_v1() -> Json<Value> {
  Json(json!({ "pong": true, "version": "v1" }))
}

// ***** route parameters *****

/// The type is the constraint (PHP `whereNumber`): `/items/abc` is a 404.
pub async fn item(Params(id): Params<u64>) -> Json<Value> {
  Json(json!({ "id": id }))
}

/// A fixed set of values (PHP `whereIn`): any other value is a 404.
#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
  Mosque,
  Cafe,
}

pub async fn kind(Params(kind): Params<Kind>) -> &'static str {
  match kind {
    Kind::Mosque => "mosque",
    Kind::Cafe => "cafe",
  }
}

/// Several parameters arrive as a tuple, in URI order. A range check stays in the handler, as in PHP.
pub async fn ayah(Params((surah, ayah)): Params<(u16, u16)>) -> Response {
  if !(1..=114).contains(&surah) || !(1..=286).contains(&ayah) {
    return Json(json!({ "message": "العنصر غير موجود." })).with_status(404);
  }

  NoContent.into_response()
}

/// An optional parameter, `{year?}`, by name in a struct.
#[derive(Deserialize)]
pub struct ArchiveParams {
  pub year: Option<u16>,
}

pub async fn archive(Params(params): Params<ArchiveParams>) -> Json<Value> {
  Json(json!({ "year": params.year }))
}

/// A wildcard parameter, `{*path}`, keeps its slashes.
pub async fn files(Params(path): Params<String>) -> Json<Value> {
  Json(json!({ "path": path }))
}

// ***** route model binding *****

/// `{post}` finds the `Post` by its key. A missing row or a key that does not parse is a 404.
pub async fn show_post(post: Post) -> Json<Post> {
  Json(post)
}

/// `{post:slug}` finds it by another column. The handler is the same.
pub async fn show_post_by_slug(post: Post) -> Json<Post> {
  Json(post)
}

/// A model with a string key binds the same way.
pub async fn show_sector(sector: Sector) -> Json<Sector> {
  Json(sector)
}

/// A model and another parameter together. The struct names only the parameters that are not models.
#[derive(Deserialize)]
pub struct SectionParams {
  pub section: String,
}

pub async fn post_section(post: Post, Params(params): Params<SectionParams>) -> Json<Value> {
  Json(json!({ "post": post.id, "section": params.section }))
}

// ***** extractors *****

#[laravel::query]
pub struct EchoQuery {
  #[default = 1]
  #[validate(min_value(1))]
  pub page: u32,
  #[validate(one_of("votes", "title"))]
  pub sort: Option<String>,
}

/// Every argument but the last is built from the request head. `Request` reads the body, so it is last.
pub async fn extractors(
  Params(id): Params<u64>,
  Query(query): Query<EchoQuery>,
  headers: HeaderMap,
  greeter: Inject<Greeter>,
  settings: Section<ProbeSettings>,
  request: Request,
) -> Json<Value> {
  Json(json!({
    "id": id,
    "page": query.page,
    "sort": query.sort,
    "accept_language": headers.get("accept-language").and_then(|value| value.to_str().ok()),
    "x_probe": request.header("x-probe"),
    "bearer": request.bearer_token(),
    "ip": request.ip().to_string(),
    "greeting": greeter.greet("Sham"),
    "region": settings.region,
    "limit": settings.limit,
    "enabled": settings.enabled,
    "token": settings.token,
    "tags": settings.tags,
    "method": request.method().as_str(),
    "path": request.path(),
    "url": request.url(),
    "full_url": request.full_url(),
    "host": request.host(),
    "wants_json": request.wants_json(),
    "expects_json": request.expects_json(),
    "route_param": request.route("id"),
  }))
}

// ***** responses *****

/// A status, headers and a JSON body as a tuple.
pub async fn accepted() -> (StatusCode, [(&'static str, &'static str); 1], Json<Value>) {
  (StatusCode::ACCEPTED, [("x-probe-job", "queued")], Json(json!({ "queued": true })))
}

/// The same with the chained methods, which take a number for the status.
pub async fn teapot() -> Response {
  Json(json!({ "tea": true }))
    .with_status(418)
    .with_headers([("x-probe-a", "1"), ("cache-control", "no-store")])
}

pub async fn created() -> Created<Value> {
  Created(json!({ "id": 7 }))
}

pub async fn no_content() -> NoContent {
  NoContent
}

pub async fn text() -> &'static str {
  "plain text"
}

/// A MiniJinja view with another content type (PHP: `response()->view('sitemap', ..)->header('Content-Type', ..)`).
/// The template is `resources/views/probe/sitemap.html`. Every value it prints is escaped.
pub async fn sitemap() -> View {
  let urls = vec![json!({ "loc": "https://syrian.zone/places?city=homs&page=2", "lastmod": "2026-12-01" })];

  view("probe.sitemap", data! { urls }).with_header("content-type", "application/xml; charset=utf-8")
}

// ***** redirects *****

pub async fn target() -> &'static str {
  "target"
}

pub async fn redirect_path() -> Redirect {
  Redirect::to("/probe/target")
}

pub async fn redirect_route() -> Redirect {
  redirect!(target)
}

pub async fn redirect_route_with_param() -> Redirect {
  redirect!(item, 42).with_query([("tab", "votes")])
}

pub async fn redirect_permanent() -> Redirect {
  Redirect::to("/probe/target").permanent()
}

pub async fn redirect_away() -> Redirect {
  Redirect::to("https://example.com/landing").status(303)
}

// ***** the session (web routes only) *****

/// `Session` is an extractor on routes of the `web` group. `put` keeps a value, `flash` keeps it for one request.
pub async fn session_put(session: Session) -> Redirect {
  let visits = session.get::<u32>("probe.visits").unwrap_or(0) + 1;
  session.put("probe.visits", visits);
  session.flash("probe.notice", "seen");

  Redirect::to("/probe/session")
}

pub async fn session_show(session: Session) -> Json<Value> {
  Json(json!({
    "visits": session.get::<u32>("probe.visits"),
    "notice": session.get::<String>("probe.notice"),
    "has_token": !session.token().is_empty(),
  }))
}

// ***** aborts and errors *****

pub async fn aborts(Params(case): Params<String>) -> laravel::Result<&'static str> {
  let missing: Option<&'static str> = None;

  match case.as_str() {
    "plain" => laravel::abort!(404),
    "message" => laravel::abort!(403, "Only {} may do this.", "editors"),
    "if" => laravel::abort_if(case == "if", 409)?,
    "option" => return missing.or_abort(404),
    "with" => return Err(laravel::abort_with(503, "We are upgrading. Back in a minute.")),
    "header" => return Err(laravel::abort(429).with_header("retry-after", "60")),
    "arabic" => laravel::abort!(403, "لا تملك صلاحية تنفيذ هذا الإجراء"),
    "error" => return Err(laravel::Error::msg("the probe failed on purpose")),
    "panic" => panic!("the probe panicked on purpose"),
    _ => {}
  }

  Ok("no abort")
}

/// `?` on an error that derives `Status`: the framework answers with the status and `{"message": ..}`.
pub async fn status_error(Params(case): Params<String>) -> laravel::Result<&'static str> {
  match case.as_str() {
    "conflict" => Err(StatusError::AlreadyResolved)?,
    "quota" => Err(StatusError::QuotaExceeded)?,
    "storage" => Err(StatusError::Storage(std::io::Error::other("disk full")))?,
    _ => {}
  }

  Ok("no error")
}

/// An error that a renderer registered in `with_errors` turns into `{message, code}`.
pub async fn domain_error() -> laravel::Result<&'static str> {
  Err(
    DomainError {
      message: "لا يمكن تعديل وعد منشور".to_owned(),
      code: "promise_locked",
    }
    .into(),
  )
}

/// An error type that implements `IntoResponse` itself.
pub async fn response_error(Params(room): Params<String>) -> Result<Json<Value>, ResponseError> {
  match room.as_str() {
    "full" => Err(ResponseError::RoomFull),
    "open" => Ok(Json(json!({ "room": room }))),
    _ => Err(ResponseError::RoomMissing(room)),
  }
}
