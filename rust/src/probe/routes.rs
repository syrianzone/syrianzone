use laravel::auth::Authenticate;
use laravel::cookie::EncryptCookies;
use laravel::http::middleware::Throttle;
use laravel::prelude::*;
use laravel::session::StartSession;

use super::auth::{self, TokenGuard};
use super::middleware::{StampVersion, require_header, stamp_group, stamp_region};
use super::{database, http, inertia, measures, services, validation};

/// Mounted in `src/routes/api.rs` under `/probe`, so every URI here starts with `/api/probe`.
pub fn api(route: &mut Router) {
  route.get("/ping", http::ping);
  route
    .get("/limited", http::text)
    .middleware(Throttle::per_minute(2).bucket("probe-limited"));
  route.get("/aborts/{case}", http::aborts);
  route.get("/status-errors/{case}", http::status_error);
  route.get("/domain-error", http::domain_error);
  route.get("/rooms/{room}", http::response_error);
  route.get("/accepted", http::accepted);
  route.get("/teapot", http::teapot);
  route.post("/created", http::created);
  route.delete("/no-content", http::no_content);

  // Services.
  route.get("/cache/count", services::cached_count);
  route.delete("/cache/count", services::forget_count);
  route.get("/weather", services::weather);
  route.post("/export", services::export);
  route.post("/posts/{post}/announce", services::announce);
  route.post("/upload", validation::upload);
  route.get("/sectors/{sector}", http::show_sector);

  // The shared support files: `src/support`.
  route.get("/measures/{measure}", measures::show_measure);
  route.get("/numbers", measures::numbers);
  route.get("/people", measures::people);
  route.get("/people/simple", measures::people_simple);
  route.post("/photo", measures::photo);
  route.post("/raw-body", measures::raw_body);

  // PHP `statefulApi()`: API routes that also read the browser session. The api group has no session, so the group
  // adds the two middleware that make one. `Auth<User>` then answers `None` for a guest and not a 500.
  route
    .prefix("/stateful")
    .middleware((EncryptCookies::default(), StartSession))
    .group(|route| {
      route.get("/whoami", auth::whoami);
      route.get("/dashboard", auth::api_dashboard);
    });

  // A second version prefix, with a group middleware. PHP: Route::prefix('v1')->middleware(..)->group(..).
  route.prefix("/v1").middleware(stamp_group).group(|route| {
    route.get("/ping", http::ping_v1);
    route.get("/items/{id}", http::item);
    route.get("/kinds/{kind}", http::kind);
    route.delete("/quran-bookmarks/{surah}/{ayah}", http::ayah);
    route.get("/archive/{year?}", http::archive);
    route.get("/files/{*path}", http::files);
    route.get("/extractors/{id}", http::extractors);

    // Middleware on one route: with parameters, with extracted state, as a type, and opting out of the group's.
    route.get("/guarded", http::ping_v1).middleware(require_header("x-probe-key", "secret"));
    route.get("/stamped", http::ping_v1).middleware((stamp_region, StampVersion("1.0")));
    route.get("/unstamped", http::ping_v1).without_middleware::<stamp_group>();

    // Route model binding.
    route.get("/posts", database::index);
    route.get("/posts/simple", database::simple);
    route.get("/posts/resources", database::resources);
    route.get("/posts/envelope", database::envelope);
    route.get("/posts/stats", database::stats);
    route.get("/posts/by-slug/{post:slug}", http::show_post_by_slug);
    route.get("/posts/{post}", http::show_post);
    route.get("/posts/{post}/resource", database::resource);
    route.get("/posts/{post}/sections/{section}", http::post_section);
    route.get("/posts/{post}/full", database::show);
    route.post("/posts/{post}/vote", database::vote);
    route.post("/posts/{post}/comments", database::comment);
    route.post("/posts/{post}/tags/{tag}", database::tag);
    route.delete("/posts/{post}", database::destroy);
    route.post("/posts/{post}/restore", database::restore);

    // Validation.
    route.post("/items", validation::store);
    route.post("/coupons", validation::manual);
    route.post("/coupons/echo", validation::with_request);
    route.get("/search", validation::search);
    route.get("/strict-search", validation::strict_search);
    route.post("/sectors", validation::store_sector);
    route.put("/profile-open", validation::update_profile);

    // Token auth: required.
    route.middleware(Authenticate::via::<TokenGuard>()).group(|route| {
      route.get("/me", auth::me);
      route.put("/profile", validation::update_profile);
      route.post("/posts", database::store);
      route.patch("/posts/{post}", database::update);
      route.post("/posts/{post}/review", validation::review);
      route.post("/posts/{post}/publish", auth::publish);
      route.get("/posts/{post}/abilities", auth::abilities);
      route.get("/admin", auth::admin);
    });

    // Token auth: optional, and missing.
    route.middleware(auth::resolve_api_user).group(|route| {
      route.get("/navigation", auth::navigation);
      route.get("/navigation-auth", auth::navigation_auth);
    });
    route.get("/me-without-guard", auth::me_without_guard);
  });
}

/// Mounted in `src/routes/web.rs` under `/probe`.
pub fn web(route: &mut Router) {
  route.get("/target", http::target);
  route.get("/sitemap.xml", http::sitemap);
  route.get("/redirect/path", http::redirect_path);
  route.get("/redirect/route", http::redirect_route);
  route.get("/redirect/param", http::redirect_route_with_param);
  route.get("/redirect/permanent", http::redirect_permanent);
  route.get("/redirect/away", http::redirect_away);
  route.redirect("/old-target", "/probe/target");
  route.permanent_redirect("/older/{page}", "/probe/target?from={page}");
  route.get("/aborts/{case}", http::aborts);
  route.post("/session", http::session_put);
  route.get("/session", http::session_show);

  // Session auth.
  route.get("/login", auth::show_login);
  route.post("/login", auth::login);
  route.post("/login-as/{user}", auth::login_as);
  route.post("/logout", auth::logout);
  route.get("/whoami", auth::whoami);
  route.middleware(Authenticate).group(|route| {
    route.get("/dashboard", auth::dashboard);
    route.get("/admin", auth::admin);
    route.post("/posts/{post}/publish", auth::publish);
  });

  // Inertia.
  route.get("/inertia/posts/{post}", inertia::show);
  route.get("/inertia/notes/create", inertia::create);
  route.post("/inertia/notes", inertia::store);
  route.post("/inertia/notes/chained", inertia::store_chained);
  route.post("/inertia/status", inertia::store_with_status);
  route.inertia("/inertia/about", "Probe/About");
}
