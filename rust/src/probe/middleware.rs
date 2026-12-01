use laravel::config::Section;
use laravel::http::{Middleware, Next, middleware};
use laravel::prelude::*;

use super::config::ProbeSettings;

/// Registered globally in `src/app.rs`. It runs before routing, so it sees no route and no session.
#[middleware]
pub async fn stamp_global(request: Request, next: Next) -> Response {
  let probed = request.resembles("api/probe/*") || request.resembles("probe/*");
  let response = next.run(request).await;

  if probed { response.with_header("x-probe-global", "1") } else { response }
}

/// Registered on a route group.
#[middleware]
pub async fn stamp_group(request: Request, next: Next) -> Response {
  next.run(request).await.with_header("x-probe-group", "v1")
}

/// Parameters come after `next`. The route calls `require_header("x-probe-key", "secret")`.
#[middleware]
pub async fn require_header(request: Request, next: Next, name: &'static str, value: &'static str) -> laravel::Result<Response> {
  if request.header(name) != Some(value) {
    laravel::abort!(403, "The {} header is missing or wrong.", name);
  }

  Ok(next.run(request).await)
}

/// Extracted arguments (a config section, a service, `Auth<User>`) come before `request`.
#[middleware]
pub async fn stamp_region(settings: Section<ProbeSettings>, request: Request, next: Next) -> Response {
  let region = settings.region.clone();

  next.run(request).await.with_header("x-probe-region", region)
}

/// A middleware written as a type that holds state, without the attribute.
#[derive(Debug, Clone)]
pub struct StampVersion(pub &'static str);

impl Middleware for StampVersion {
  async fn handle(&self, request: Request, next: Next) -> laravel::Result<Response> {
    Ok(next.run(request).await.with_header("x-probe-version", self.0))
  }
}
