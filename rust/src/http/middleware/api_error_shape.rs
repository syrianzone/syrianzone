use laravel::axum::body::Body;
use laravel::axum::http;
use laravel::http::{Next, header, middleware};
use laravel::prelude::*;
use serde_json::{Map, Value};

/// Gives every /api error one shape: `{message, code, errors?}`.
///
/// Errors reach a client from several places (the exception handler, a guard
/// middleware answering by itself, a handler's own refusal), and each wrote
/// what it liked: three different 404 bodies, an empty message, a model class
/// name, English framework defaults next to Arabic copy. This runs outside all
/// of them, so the shape is decided once:
///
///   - `code` names the kind of error by its status, for a client to switch
///     on (and to localise) without reading text;
///   - `message` is what the endpoint wrote. Product copy is Arabic. Where the
///     endpoint wrote nothing, or the framework's 404/405 text naming a model
///     class or a route, it is the standard English sentence for the status.
///     The web client shows an Arabic message as it is and words everything
///     else itself (Lib/api.ts), so a standard sentence must stay non-Arabic:
///     an Arabic one would replace the client's own action-specific wording
///     and its retry countdown;
///   - a 422's `errors` and anything else the endpoint added stay as they are.
///
/// Global, not in the `api` group: an unknown /api path never enters a group.
///
/// status => (code, standard message)
pub const STATUSES: [(u16, (&str, &str)); 13] = [
  (400, ("bad_request", "Bad request.")),
  (401, ("unauthenticated", "Unauthenticated.")),
  (403, ("forbidden", "Forbidden.")),
  (404, ("not_found", "Not found.")),
  (405, ("method_not_allowed", "Method not allowed.")),
  (409, ("conflict", "Conflict.")),
  (413, ("payload_too_large", "Payload too large.")),
  (419, ("session_expired", "Session expired.")),
  (422, ("validation_failed", "The given data was invalid.")),
  (429, ("too_many_requests", "Too many requests.")),
  (500, ("server_error", "Server error.")),
  (502, ("upstream_failed", "Upstream service failed.")),
  (503, ("unavailable", "Service unavailable.")),
];

#[middleware]
pub async fn handle(request: Request, next: Next) -> laravel::Result<Response> {
  // PORT NOTE: `next.run` takes the request, so the path is tested before it runs.
  let is_api = request.resembles("api") || request.resembles("api/*");
  let response = next.run(request).await;

  // PORT NOTE: `instanceof JsonResponse` is a JSON content type.
  let is_json = response
    .headers()
    .get(header::CONTENT_TYPE)
    .is_some_and(|value| value.as_bytes().starts_with(b"application/json"));
  if !is_json || response.status().as_u16() < 400 || !is_api {
    return Ok(response);
  }

  // PORT NOTE: `getData(true)`. The body is a stream: read it, then build the response again. PHP also passed on a
  // JSON object whose keys are 0, 1, 2.. (it decodes to a list): no endpoint writes such an error body. PHP's decode
  // and `setData` also turned a nested `{}` into `[]`, and this keeps `{}`: no known error body nests an empty object.
  // Numbers keep their form: serde_json prints `36` and `36.0` back as they came, as PHP's decode and encode did.
  let (mut parts, body) = response.into_http().into_parts();
  let bytes = laravel::axum::body::to_bytes(body, usize::MAX).await?;
  let body = match serde_json::from_slice::<Value>(&bytes) {
    Ok(Value::Object(fields)) => fields,
    Ok(Value::Array(items)) if items.is_empty() => Map::new(),
    _ => return Ok(Response::from_http(http::Response::from_parts(parts, Body::from(bytes)))),
  };

  let status = parts.status.as_u16();
  let (code, standard) = standard(status);

  let mut message = match body.get("message") {
    Some(Value::String(message)) => message.clone(),
    _ => String::new(),
  };
  if says_nothing(&message, status) {
    message = standard.to_owned();
  }

  // `message` and `code` first, whatever order the endpoint wrote them in.
  let code = match body.get("code") {
    Some(Value::String(written)) => written.clone(),
    _ => code.to_owned(),
  };
  let mut shaped = Map::new();
  shaped.insert("message".to_owned(), Value::String(message));
  shaped.insert("code".to_owned(), Value::String(code));
  shaped.extend(body.into_iter().filter(|(key, _)| key != "message" && key != "code"));
  // The body has a new length.
  parts.headers.remove(header::CONTENT_LENGTH);
  let body = Body::from(serde_json::to_vec(&shaped)?);

  Ok(Response::from_http(http::Response::from_parts(parts, body)))
}

/// `self::STATUSES[$status] ?? [..]` of `handle`: the code and the standard sentence of a status.
///
/// PORT NOTE: the expression is a function, because the responder of `app.rs` words the errors that no route renders
/// with it (core.md section 3).
pub fn standard(status: u16) -> (&'static str, &'static str) {
  if let Some(known) = known(status) {
    return known;
  }
  let (_, standard) = known(if status >= 500 { 500 } else { 400 }).unwrap_or_default();

  (if status >= 500 { "server_error" } else { "error" }, standard)
}

/// `self::STATUSES[$status]`, or `None` for a status without a row.
fn known(status: u16) -> Option<(&'static str, &'static str)> {
  STATUSES.iter().find(|(row, _)| *row == status).map(|&(_, entry)| entry)
}

fn says_nothing(message: &str, status: u16) -> bool {
  if message.is_empty() {
    return true;
  }

  // The framework's 404 and 405 texts name a model class or the route.
  // PORT NOTE: PHP wrote "" for a bare `abort(404)` or `abort(403)`. Laravel Rust writes the status reason ("Not
  // Found"), which says as little. A 500 is left alone: both frameworks write "Server Error". Its query 404 is "No query
  // results for model `Place` ..", and also "No query results." without a model, so the prefix is shorter (core.md
  // section 8).
  // TODO(port): the reason test also replaces a message that a handler wrote on purpose when it equals the reason.
  // Known case: MetricsController writes `Forbidden` (403) and `Unauthorized` (401), which PHP kept and this turns into
  // `Forbidden.` and `Unauthenticated.` (MetricsAccessTest checks the status only). Text alone cannot tell the two
  // apart, and the framework's `Handled` mark on a rendered error is not public (laravel-rust-0.1.3/src/errors.rs:59).
  // A fix: an `errors.respond` hook in app.rs puts a mark of this module on every rendered error, and this test runs
  // only on a marked response.
  // PERF(port): PHP compared literals. `abort(status)` builds a framework error for each message it tests, to read the
  // framework's own reason text (`reason()` of core/error.rs:789 is not exported).
  (status != 500 && message == laravel::abort(status).to_string())
    || (status == 404 && (message.starts_with("No query results") || message.starts_with("The route ")))
    || (status == 405 && message.contains("method is not supported for route"))
}

// PORT STATUS
//   source:     app/Http/Middleware/ApiErrorShape.php (91 lines)
//   confidence: high
//   todos:      1
//   notes:      global, appended last (core.md section 3); standard() is the line-68 lookup that app.rs's errors.respond calls; body rebuild via laravel::axum::body::to_bytes and Response::from_http/into_http is from core.md section 8, not verified.md; the TODO is the reason-text rule against a handler that writes the reason itself (MetricsController 401 and 403).
//   review:     4 fixed, 0 rejected
