use laravel::http::{Next, header, middleware};
use laravel::prelude::*;

/// Marks JSON answered under /api as not for search results.
///
/// Crawlers that render pages discover the /api URLs the browser bundle calls
/// and fetch them. robots.txt must not block them, because a rendering crawler
/// needs those responses to see the page as a visitor does, so the response
/// itself says `noindex` instead. Only JSON is marked: an image an endpoint
/// serves (an app icon) may still appear in image search.
///
/// Covers both route files: some /api paths are registered in routes/web.rs.
/// See docs/guidelines/seo.md.
#[middleware]
pub async fn handle(request: Request, next: Next) -> Response {
  // PORT NOTE: `next.run` takes the request, so the path is tested before it runs.
  let is_api = request.resembles("api") || request.resembles("api/*");
  let response = next.run(request).await;

  if is_api
    && !response.headers().contains_key("x-robots-tag")
    && response
      .headers()
      .get(header::CONTENT_TYPE)
      .and_then(|value| value.to_str().ok())
      .unwrap_or_default()
      .contains("json")
  {
    return response.with_header("x-robots-tag", "noindex");
  }

  response
}

// PORT STATUS
//   source:     app/Http/Middleware/NoindexApiResponses.php (37 lines)
//   confidence: high
//   todos:      0
//   notes:      global, appended (core.md section 3); an error that no route renders (405, a 413 before routing) never passes here (core.md gotcha 3).
//   review:     0 fixed, 0 rejected
