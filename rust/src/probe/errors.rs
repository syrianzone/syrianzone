use laravel::errors::{Errors, Status};
use laravel::prelude::*;
use serde_json::json;

/// An error enum whose variants carry their own status. `?` turns it into a `laravel::Error`, and the framework
/// renders `{"message": <Display text>}` with that status.
#[derive(Debug, thiserror::Error, Status)]
pub enum StatusError {
  #[error("The promise is already resolved.")]
  #[status(409)]
  AlreadyResolved,

  #[error("The vote quota is used up.")]
  #[status(StatusCode::TOO_MANY_REQUESTS)]
  QuotaExceeded,

  // No status, so a 500. The message stays in the log.
  #[error("the storage disk failed")]
  Storage(#[from] std::io::Error),
}

/// An error that a renderer in `configure` turns into the app's own JSON shape, `{message, code}`.
#[derive(Debug, thiserror::Error, Status)]
#[error("{message}")]
#[status(403)]
pub struct DomainError {
  pub message: String,
  pub code: &'static str,
}

/// An error that is a response by itself. A handler returns `Result<T, ResponseError>`, without `laravel::Result`.
#[derive(Debug, thiserror::Error)]
pub enum ResponseError {
  #[error("The room is full.")]
  RoomFull,
  #[error("The room `{0}` does not exist.")]
  RoomMissing(String),
}

impl IntoResponse for ResponseError {
  fn into_response(self) -> Response {
    let (status, code) = match &self {
      Self::RoomFull => (StatusCode::CONFLICT, "room_full"),
      Self::RoomMissing(_) => (StatusCode::NOT_FOUND, "room_missing"),
    };

    Json(json!({ "message": self.to_string(), "code": code })).with_status(status)
  }
}

/// Called from `with_errors` in `src/app.rs`.
pub fn configure(errors: &mut Errors) {
  errors.render(|error: &DomainError, _request, status| {
    let body = json!({ "message": error.message, "code": error.code });

    Some(Json(body).with_status(status))
  });

  // An error raised before a route matched, such as a 405, belongs to no route group. The framework renders it as an
  // HTML page unless the client asked for JSON. PHP answered JSON for every path under /api, so this responder turns
  // such a page into the JSON body. The port widens the pattern to `api/*`.
  errors.respond(|response, error, request| {
    let is_json = response
      .headers()
      .get("content-type")
      .is_some_and(|value| value.as_bytes().starts_with(b"application/json"));
    if is_json || !request.resembles("api/probe/*") {
      return response;
    }

    let status = response.status();
    let message = if status.is_client_error() {
      error.to_string()
    } else {
      "Server Error".to_owned()
    };
    let allow = response.headers().get("allow").and_then(|value| value.to_str().ok()).map(str::to_owned);
    let json = Json(json!({ "message": message })).with_status(status);

    match allow {
      Some(allow) => json.with_header("allow", allow),
      None => json,
    }
  });
}
