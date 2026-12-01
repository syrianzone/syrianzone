use laravel::prelude::*;
use serde_json::json;

pub fn routes(route: &mut Router) {
  route.get("/version", async || Json(json!({ "laravel": laravel::VERSION })));

  // The framework probes of porting/verified.md. Remove this line together with src/probe.
  route.prefix("/probe").group(crate::probe::routes::api);

  route.fallback(async || laravel::abort(404));
}
