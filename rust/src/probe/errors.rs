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
  errors.render(|error: &DomainError, _request, status| Some(Json(json!({ "message": error.message, "code": error.code })).with_status(status)));
}
