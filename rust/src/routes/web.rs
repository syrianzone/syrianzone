use laravel::http::middleware::PreventRequestForgery;
use laravel::prelude::*;

use crate::http::handlers::welcome;

pub fn routes(route: &mut Router) {
  route.get("/", welcome::show);

  // The framework probes of porting/verified.md. Remove this line together with src/probe.
  route.prefix("/probe").group(crate::probe::routes::web);

  route.fallback(async || laravel::abort(404)).without_middleware::<PreventRequestForgery>();
}
