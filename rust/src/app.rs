//! PORT NOTE: the pilot part of bootstrap/app.php is wired: the middleware, the error handling and the head block of
//! core.md section 3, auth.md section 4 and inertia.md section 2, in the PHP order. The full port of this file comes
//! later, so it has no PORT STATUS trailer. What is left is in the flags of `configure` and `with_routing` below.
//!
//! PORT NOTE: not in this file, each for the reason core.md section 3 gives: `\Sentry\Laravel\Integration::handles`
//! (errors go out through OTLP, DECISIONS.md), `URL::forceScheme`, the three `prependToPriorityList` calls (a Rust
//! route lists its middleware in the order they run), the `alias` table (a middleware is a type, not a name) and
//! `shouldRenderJsonWhen` (the first `errors.respond` below).

use laravel::config::Config;
use laravel::config::app::Environment;
use laravel::cookie::EncryptCookies;
use laravel::foundation::ApplicationBuilder;
use laravel::head::Head;
use laravel::http::middleware::{LimitBody, LimitUploads, PreventRequestForgery, Timeout, TrustHosts};
use laravel::http::{Middleware, Next};
use laravel::prelude::*;
use laravel::session::StartSession;
use laravel::{Application, inertia};
use serde_json::json;

use crate::config::app::AppSettings;
use crate::exceptions::domain_action_exception::DomainActionException;
use crate::http::middleware::handle_inertia_requests::{self, HandleInertiaRequests};
use crate::http::middleware::when_stateful::WhenStateful;
use crate::http::middleware::{
  api_error_shape, auto_login_dev_user, default_cache_control, end_banned_session, no_cookies_on_public_cache, noindex_api_responses,
  redirect_trailing_slash, security_headers,
};
use crate::support::auth::users::Users;
use crate::support::errors::not_found_page;
use crate::{probe, routes};

// TODO(port): the `boot` of AppServiceProvider is not here yet: the `saved` and `deleted` closures that flush a cache
// for Promise, PromiseUpdate, PromiseSpeaker and PromiseSector (`events.listen`, services.md section 6), and the
// GovAppObserver and PromiseObserver listeners. The units of those files reported them (needs of the pilot waves).
pub fn configure() -> ApplicationBuilder {
  Application::configure()
    .with_migrations(laravel::db::migrations!("database/migrations"))
    .with_schema(laravel::db::schema!("database/schema"))
    .with_auth(|auth, _| {
      // PORT NOTE: the Eloquent provider of config/auth.php plus the SoftDeletes scope of User: a trashed user has no
      // session (auth.md section 4).
      auth.session::<Users>();
    })
    .with_routing(|routing, config| {
      // TODO(port): these route files are not in the pilot and do not exist yet. When they do: `web::routes` calls
      // admin_console, admin_users and admin_civic_pages, `api::routes` calls api_public_civic, api_bootstrap,
      // api_civic_crud and admin, `.routes(routes::web::stateless)` goes after `.web(..)` for the 5 routes that PHP
      // marks withoutMiddleware('web'), and `if config.section::<Mcp>().enabled { routing.routes(routes::ai::routes); }`
      // goes after this chain (core.md section 3).
      routing
        .web(routes::web::routes)
        .api(routes::api::routes)
        .api_prefix(&config.section::<AppSettings>().api_prefix)
        .channels(routes::channels::routes)
        .health("/up");

      // The framework probes of porting/verified.md, and the skeleton's version route. PHP has neither, and
      // `POST /probe/login-as/{user}` signs any user in, so they exist in the test environment only. Remove these
      // lines together with src/probe, tests/probe, tests/api.rs and the probe routes that tests/foundation reads.
      if probes_enabled(config) {
        routing.web(probe_web_routes).api(probe_api_routes);
      }
    })
    .with_middleware(|middleware, config| {
      let probes = probes_enabled(config);

      // Trust private-network proxies (Docker gateway, Nginx sidecar,
      // localhost) so the client address reflects X-Forwarded-For from our own
      // edge. Trusting '*' would let any client spoof X-Forwarded-For and
      // bypass IP-keyed throttles (voting, public-api) and ip_hash fraud
      // signals, so public ranges are deliberately not trusted.
      // The theme and font preferences mirrored from localStorage by the
      // browser (Lib/theme.ts, Lib/font.ts, app.html), read by
      // support::client_hints. Written by JavaScript, so never encrypted.
      middleware.replace(EncryptCookies::except(["sz_theme", "sz_font"]));

      middleware.trust_proxies(["127.0.0.1", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"]);
      // PORT NOTE: no PHP line. In production the framework answers 400 to a host other than the one of APP_URL. PHP
      // trusted every host, and the container health check calls http://localhost:8080/healthcheck (DECISIONS.md).
      middleware.remove::<TrustHosts>();
      middleware.prepend(OutsideProbe(probes, redirect_trailing_slash::handle));
      // PORT NOTE: no PHP line. Symfony wrote `Cache-Control: no-cache, private` on a response that set none. It is
      // the outermost middleware, so it sees the final headers (DECISIONS.md, Wire format).
      middleware.prepend(default_cache_control::handle);
      // PORT NOTE: no PHP line. The limits of the production PHP: post_max_size, upload_max_filesize and
      // max_execution_time (DECISIONS.md, Validation).
      middleware.append((LimitBody::megabytes(64), LimitUploads::megabytes(64), Timeout::after(60.seconds())));
      // The framework probes of porting/verified.md. Remove these lines together with src/probe.
      if probes {
        middleware.append(probe::middleware::stamp_global);
      }
      middleware.append(noindex_api_responses::handle);
      middleware.append(no_cookies_on_public_cache::handle);
      middleware.append(OutsideProbe(probes, api_error_shape::handle));

      // Order is significant: SecurityHeaders generates the CSP nonce that
      // the Inertia root view stamps onto its script tags, so it has to run
      // before HandleInertiaRequests renders the response.
      // PORT NOTE: `handle_inertia_requests::handle` is the PHP `handle()` override of HandleInertiaRequests, and the
      // adapter after it is the class itself (inertia.md section 2).
      middleware.web(|web| {
        web.append((
          auto_login_dev_user::handle,
          end_banned_session::handle,
          security_headers::handle,
          handle_inertia_requests::handle,
          inertia::middleware(HandleInertiaRequests),
        ));
      });

      // Guest submissions and stateless mobile token exchange.
      // Note: /api/* routes are stateless (no session CSRF), these entries
      // cover same-path web-group hits. Guest vote fraud is mitigated by
      // throttle:voting (10/min/IP) + the ballots (poll_id, vote_day,
      // voter_key) unique index, not by CSRF. Do not add CAPTCHA here
      // without a UX review, it would block legitimate guest voting.
      let csrf = PreventRequestForgery::new().except([
        "api/v1/transit/studio/routes",
        "api/v1/auth/google/token",
        // Echo's presence-channel auth sends only its session header.
        "api/v1/guesswho/broadcasting/auth",
      ]);
      middleware.replace(csrf.clone());

      // PORT NOTE: PHP `statefulApi()`: session, cookies and CSRF on /api only for a request from our own pages
      // (when_stateful.rs). `auto_login_dev_user::handle` and `end_banned_session::handle` read `Auth<User>`, which
      // answers 500 without a session, so both run only for such a request. PHP logged a stateless dev request in
      // for that one request (auth.md section 4, dev only).
      middleware.api(|api| {
        api.prepend((
          WhenStateful(EncryptCookies::except(["sz_theme", "sz_font"])),
          WhenStateful(StartSession),
          WhenStateful(csrf),
          WhenStateful(auto_login_dev_user::handle),
        ));
        api.append(WhenStateful(end_banned_session::handle));
      });
    })
    .with_errors(|errors, config| {
      let probes = probes_enabled(config);

      // The framework probes of porting/verified.md. Remove these lines together with src/probe. It is first, so its
      // responder words the errors of `api/probe/*` before the responder of the app sees them.
      if probes {
        probe::errors::configure(errors);
      }

      errors.dont_report::<DomainActionException>();

      errors.render(|error: &DomainActionException, request, _status| {
        if error.http_status() == 404 && !request.expects_json() {
          // PORT NOTE: `throw new NotFoundHttpException`. An error as the answer of a renderer makes the framework
          // render that error (laravel-rust-http-0.1.3/src/errors/mod.rs:364), and the responders below then see a
          // plain 404.
          return Some(laravel::abort_with(404, error.to_string()).into_response());
        }

        Some(Json(json!({ "message": error.to_string() })).with_status(error.http_status()))
      });

      // An /api path answers JSON whatever `Accept` says: a client that
      // forgot the header gets a 401 or a 422 it can read, never a redirect
      // to an HTML page. An Inertia visit keeps its redirect-with-errors.
      // PORT NOTE: PHP `shouldRenderJsonWhen`. An error of an api-group route is JSON already, and
      // `api_error_shape::handle` shapes it. An error that no route renders (a 405, a 413 before routing) is an HTML
      // page, or the framework's `{"message"}` for a client that asked for JSON, and the global middleware never see
      // its body (core.md section 13, gotcha 3). This writes the body that ApiErrorShape gave it, keeps `Allow`, and
      // adds the `Cache-Control` of Symfony that `default_cache_control::handle` cannot add there (gotcha 7).
      // The message is the error's own text unless it is the framework's reason for the status, as `saysNothing`
      // decided in PHP. A 5xx that is JSON already stays as it is: with APP_DEBUG it has the debug keys.
      // TODO(port): from the framework source, not verified.md: `request.current_route()` is `None` in a responder
      // for an error that no route renders, and `Some` for every error of a route (routing/table.rs:738 records the
      // route before the middleware of the route run). The first check is
      // `a_wrong_method_on_an_api_path_is_a_json_405_in_the_api_shape` of tests/foundation/pilot_routes.rs, the port of
      // ApiErrorShapeTest.php:55. tests/probe/http_core.rs asserts the framework's own 405 on `/api/version`, which
      // this responder skips with the other probe paths.
      // TODO(port): a redirect that the error handler renders for a web-group route on an /api path (a failed form
      // without `Accept`) is left as it is. PHP answered a JSON 422 there. No pilot route is such a route.
      errors.respond(move |response, error, request| {
        if !(request.resembles("api") || request.resembles("api/*")) || (probes && is_probe_path(request)) {
          return response;
        }

        let status = response.status();
        let is_json = response
          .headers()
          .get("content-type")
          .is_some_and(|value| value.as_bytes().starts_with(b"application/json"));
        let unrouted = request.current_route().is_none();
        if status.as_u16() < 400 || (is_json && !(unrouted && status.is_client_error())) {
          return response;
        }
        // `! $request->headers->has('X-Inertia')`: an Inertia visit that did not ask for JSON keeps its page.
        if !is_json && request.header("x-inertia").is_some() {
          return response;
        }

        let allow = response.headers().get("allow").and_then(|value| value.to_str().ok()).map(str::to_owned);
        let (code, standard) = api_error_shape::standard(status.as_u16());
        let written = error.to_string();
        let message = if status.is_server_error() || written.is_empty() || written == laravel::abort(status.as_u16()).to_string() {
          standard.to_owned()
        } else {
          written
        };
        let json = Json(json!({ "message": message, "code": code }))
          .with_status(status)
          .with_header("cache-control", "no-cache, private");

        match allow {
          Some(allow) => json.with_header("allow", allow),
          None => json,
        }
      });

      errors.respond(move |response, _error, request| {
        // tests/probe asserts the framework's own 404 page on `/probe/*`.
        if probes && is_probe_path(request) {
          return response;
        }

        not_found_page::respond(response, request)
      });
    })
    // PORT NOTE: no PHP line. Without it `{{ inertia_head }}` prints the framework's own title tag next to the
    // `<title inertia>` of the root view. An empty title renders no tag (inertia.md section 2).
    .with_head(|head, _| {
      head.defaults(Head::new().exact_title(""));
      head.errors(Head::new().exact_title(""));
    })
}

pub fn create() -> Application {
  configure().create()
}

/// Whether the framework probes of src/probe are part of the application: in the test environment only.
///
/// PORT NOTE: no PHP source. The probes are test code of the port. The benchmark and production run with
/// `APP_ENV=production`, where the app must not serve a path that PHP does not have.
fn probes_enabled(config: &Config) -> bool {
  matches!(config.app.env, Environment::Testing)
}

/// The paths of the probes: `/probe/*`, `/api/probe/*` and the skeleton's `/api/version`.
fn is_probe_path(request: &Request) -> bool {
  request.resembles("api/probe/*") || request.resembles("probe/*") || request.resembles("api/version")
}

fn probe_web_routes(route: &mut Router) {
  route.prefix("/probe").group(probe::routes::web);
}

fn probe_api_routes(route: &mut Router) {
  // The skeleton's version route, which rust/tests/api.rs and tests/probe/http_core.rs read.
  route.get("/version", async || Json(json!({ "laravel": laravel::VERSION })));
  route.prefix("/probe").group(probe::routes::api);
}

/// Runs the wrapped middleware on every path but the framework probes, when the probes are on.
///
/// PORT NOTE: no PHP source. tests/probe asserts the framework's own answers on `/api/probe` and `/probe`: the error
/// bodies that `api_error_shape` rewrites, and a trailing slash that `redirect_trailing_slash` redirects. The other
/// global middleware are not wrapped, and a grep of tests/probe for x-robots, cookie and cache-control says they need
/// not be: no test asserts that `X-Robots-Tag` is missing, the cookie assertions are on the web route
/// `/probe/session`, and the one `Cache-Control` assertion reads a `no-store` that the handler writes. Remove this
/// type together with src/probe.
#[derive(Debug, Clone)]
struct OutsideProbe<M>(bool, M);

impl<M: Middleware> Middleware for OutsideProbe<M> {
  async fn handle(&self, request: Request, next: Next) -> laravel::Result<Response> {
    if self.0 && is_probe_path(&request) {
      return Ok(next.run(request).await);
    }

    self.1.handle(request, next).await
  }
}
