//! The `Errors/NotFound` page for a GET HTML 404.
//!
//! The page picks its own variant from the path (`detectSectionFromPath` in
//! `Pages/Errors/NotFound.tsx`), so the server sends no section and cannot
//! disagree with the client about which 404 a visitor sees.
//!
//! PORT NOTE: PHP raised a 404 after the web middleware group had unwound, so `render` replayed the shared props
//! (`HandleInertiaRequests::share`) and the CSP nonce and headers (`SecurityHeaders`). Here a responder runs in the
//! error boundary of the code that failed, inside the web group: the adapter shared the props before the handler,
//! and the page leaves through `security_headers::handle`. Both replays are dropped (inertia.md section 10).
//!
//! PORT NOTE: PHP answered an unmatched URL before the web group ran: `share` had no session, so `auth.user` was
//! null and the response set no cookie. Here the fallback route of routes/web.rs runs the web group, so the page of
//! an unmatched URL shares the signed-in user (`AuthPayload`) and the response sets the session and XSRF cookies.

use laravel::inertia::{self, props};
use laravel::prelude::*;

use crate::services::transit::transit_cities::{CityCard, TransitCities};
use crate::support::seo::seo_meta::{self, SeoChanges};

const TITLE: &str = "الصفحة غير موجودة (404) | Syrian Zone";
// PORT NOTE: the PHP literal holds a long dash (U+2014) before "استكشف". PORTING rule 9 bans the character in the
// file, so it is an escape here. The bytes on the wire are the PHP bytes.
const DESCRIPTION: &str = "الصفحة التي تبحث عنها غير موجودة أو تم نقلها \u{2014} استكشف أدوات ومشاريع المساحة السورية.";

/// PHP `$exceptions->respond(..)` of `bootstrap/app.php:154`.
///
/// PORT NOTE: no PHP method. The closure of bootstrap/app.php is here so that `app.rs` has one line for it.
pub fn respond(response: Response, request: &Request) -> Response {
  if !replaces(request, &response) {
    return response;
  }

  render(request).unwrap_or(response)
}

/// Whether this response is a 404 the page should replace. Gated, kept,
/// ephemeral and JSON responses are left alone: only a real navigation gets
/// the Inertia page.
pub fn replaces(request: &Request, response: &Response) -> bool {
  response.status() == 404
    && request.method().as_str() == "GET"
    && !request.expects_json()
    && !request.resembles("api/*")
    && !request.resembles("superadmin*")
}

/// PORT NOTE: `None` outside the web group and for an error raised before the Inertia adapter, where no page can
/// render: the framework's 404 stays. PHP rendered the page there too.
///
/// TODO(port): a responder that returns a `Page` is from docs/inertia.md (rendering an error as a page) and
/// inertia.md section 10, not from verified.md: the page must still pass the Inertia adapter and
/// `security_headers::handle` of the web group. Its first check is
/// `an_unknown_web_path_is_the_not_found_page` in tests/foundation/pilot_routes.rs. Remove this flag when that test
/// passes in CI. If the CSP header or the nonce is missing there, call `security_headers::begin_response()` and
/// `apply_headers()` here as PHP did.
pub fn render(request: &Request) -> Option<Response> {
  let inertia = request.inertia()?;

  seo_meta::r#override(
    request,
    SeoChanges {
      title: Some(TITLE.to_owned()),
      description: Some(DESCRIPTION.to_owned()),
      robots: Some("noindex, follow".to_owned()),
      ..SeoChanges::default()
    },
  );

  let page = inertia.render(
    "Errors/NotFound",
    props! {
      status => 404,
      path => format!("/{}", request.path().trim_matches('/')),
      // The transit variant draws the landing page's city cards, whose
      // "N خط" badge and link are only right with the table's counts.
      // Sent on every 404 rather than re-deriving the page's own
      // section rule here, so the two cannot disagree about which 404
      // a visitor sees.
      // TODO(port): PHP computed the cards here, inside its try. A lazy prop runs when the adapter resolves the
      // page, after this responder returned. `transit_city_cards` cannot fail, so the 404 stays a 404, but no test
      // breaks the read to prove it, and that the adapter resolves a lazy prop of a page with the status 404 is
      // unverified (the same test as `render`).
      transitCities => inertia::lazy(transit_city_cards),
    },
  );

  Some(page.with_status(404).into_response())
}

/// The cards the transit variant draws. A 404 has to render whatever is
/// wrong with the database (an unseeded or unreachable table must not turn
/// a missing page into a 500), so a failed read leaves the grid empty.
///
/// PORT NOTE: a lazy prop, because a responder is sync and cannot await.
async fn transit_city_cards() -> Vec<CityCard> {
  let cards: laravel::Result<Vec<CityCard>> = async { laravel::resolve::<TransitCities>().await?.for_cards().await }.await;

  match cards {
    Ok(cards) => cards,
    Err(error) => {
      tracing::warn!(error = %error, "404 transit city cards unavailable");

      Vec::new()
    }
  }
}

// PORT STATUS
//   source:     app/Support/Errors/NotFoundPage.php (89 lines)
//   confidence: medium
//   todos:      2
//   notes:      the code of inertia.md section 10, with respond(response, &Request) -> Response for the errors.respond line of app.rs (which skips the probe paths in the test environment); not from verified.md: request.inertia() and Inertia::render in a responder (docs/inertia.md, rendering an error as a page), Page::with_status(404).into_response(), inertia::lazy with an async fn item that returns a Vec (inertia props/mod.rs:274), request.method().as_str(), tracing::warn! with a % field (tracing must be a direct dependency); the two flags are the page from a responder and the lazy transitCities, both first checked by an_unknown_web_path_is_the_not_found_page of tests/foundation/pilot_routes.rs; request.path() is raw (not percent-decoded), as PHP path() was (Symfony getPathInfo), so the `path` prop has the PHP bytes; an unmatched URL now shares the signed-in user and sets cookies, where PHP had a guest page
//   review:     5 fixed, 1 rejected
