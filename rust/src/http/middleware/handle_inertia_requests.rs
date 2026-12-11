//! Shared props, the root view and the no-store headers of every Inertia page.

use laravel::http::{Next, middleware};
use laravel::inertia::{self, Props, RootPage, props};
use laravel::prelude::*;
use laravel::view::Html;
use serde_json::{Value, json};

use crate::config::{broadcasting::Broadcasting, seo::Seo, services::Services};
use crate::http::middleware::auto_login_dev_user;
use crate::models::{site_setting::SiteSetting, user::User};
use crate::support::seo::seo_meta::{self, SeoAttributes, SeoRequest};
use crate::support::{client_hints, facts, php};

/// Keep in sync with DEFERRED_PAGES in resources/js/Lib/pages.ts.
const DEFERRED_PREFIXES: [&str; 1] = ["Transit/admin"];

pub struct HandleInertiaRequests;

// PORT NOTE: no error_page(): the app has no Error component, and every error except the 404 page keeps the framework
// page (inertia.md section 2).
impl inertia::Middleware for HandleInertiaRequests {
  /// The root template that's loaded on the first page visit.
  ///
  /// PORT NOTE: PHP `$rootView = 'app'`. The data is that of `RootPage::view`, plus `root` (what app.blade.php read
  /// with `config(..)` and `Facts::themes()`) and `vite_tags` (its second @php block). `View` has no method that adds
  /// data, so the view is built here. No caller uses `withViewData`, so none is passed.
  fn root_view(&self, page: &RootPage<'_>) -> laravel::Result<Html> {
    // TODO(port): not compiled in CI yet: page.page().component, laravel::view::vite and
    // view(..).with_html(..).render() inside root_view come from the framework source, not from verified.md.
    let object = page.page();
    let root = root_data()?;
    let vite_tags = laravel::view::vite(vite_entries(&object.component));

    view("app", data! { page => object, root })
      .with_html("inertia", page.body())
      .with_html("inertia_head", page.head())
      .with_html("vite_tags", vite_tags)
      .render()
  }

  /// Define the props that are shared by default.
  ///
  /// PORT NOTE: the framework adds `errors` first (PHP `...parent::share($request)`) and `head` last.
  async fn share(&self, request: &Request) -> laravel::Result<Props> {
    let dev_mode = auto_login_dev_user::is_dev_mode();

    let site = SiteSetting::shared().await?;
    // Once-prop keys are a hash of the content itself, not the stored
    // `version` alone: the navigation is merged with the
    // `resources/data/site-modules.json` defaults, so a deploy that adds a
    // module changes it without an admin edit bumping the version.
    let nav_key = content_key(&site.navigation);
    let popup_key = content_key(&site.popup);

    // TODO(port): not compiled in CI yet: request.user() on a &Request. The trait wants a Send future, and this one
    // holds `request` across the awaits here and above, so Request must be Sync.
    let user: Option<User> = request.user().await?;
    let auth_user = user.map(|user| user.to_auth_payload());
    let roles = if dev_mode { auto_login_dev_user::presets() } else { Vec::new() };
    let current_role = dev_mode.then(|| auto_login_dev_user::resolve_role(request));
    let popup = site.popup;
    let navigation = site.navigation;
    // PORT NOTE: a prop callback cannot borrow `request`, so SeoMeta gets an owned snapshot. It shares the bag that
    // `handle` put on the request, so it sees what the handler remembers later.
    let seo_request = SeoRequest::from_request(request);

    Ok(props! {
      auth => json!({
        "user": auth_user,
      }),
      // What the browser will render with (platform, theme, font), so the
      // server renders the same thing and nothing changes on hydration.
      // Only the first page's value is read (Lib/clientHints.tsx).
      client => client_hints::from_request(request)?,
      dev => json!({
        "enabled": dev_mode,
        "roles": roles,
        "currentRole": current_role,
      }),
      // TODO(port): not compiled in CI yet: inertia::once(..).once_as(..), here and for siteNavigation.
      sitePopup => inertia::once(move || async move { popup }).once_as(format!("sitePopup:{popup_key}")),
      // The site-module catalogue merged with the admin's stored override
      // row: `resources/data/site-modules.json` is the default, so the
      // browser never falls back to a second, hand-written list. Sent once:
      // Inertia omits it on later visits until its content key changes.
      siteNavigation => inertia::once(move || async move { navigation }).once_as(format!("siteNavigation:{nav_key}")),
      // One resolved SEO object per request, rendered by the single
      // <SeoHead> component. The root view renders the same values
      // server-side when SSR is off. See docs/guidelines/seo.md.
      // Lazy, so it runs after the controller: a page that already loaded its
      // record (SeoMeta::remember) is not queried for it a second time, and
      // JSON responses on the web stack never resolve it at all.
      seo => inertia::lazy(move || async move { seo_meta::resolve(&seo_request).await }),
    })
  }
}

/// A short, stable key for a once-prop's content.
///
/// PORT NOTE: PHP cut an xxh128 hash to 12 digits. The port cuts SHA-256 (DECISIONS.md), so the keys differ from the
/// PHP ones: a browser that holds a PHP key asks for both props once more.
fn content_key(value: &Value) -> String {
  let mut hash = php::sha256_hex(php::json_encode(value, php::JsonFlags::NONE));
  hash.truncate(12);

  hash
}

/// Handle the incoming request and prevent caching of Inertia responses to avoid back-button JSON issues.
///
/// `no-store` is used (not `no-cache`) because it is the only Cache-Control directive
/// that instructs the browser NOT to store the response in the Back/Forward Cache (bfcache).
/// Without this, navigating back can surface the raw Inertia JSON payload.
/// We only apply these headers to Inertia XHR requests so full-page responses are unaffected.
///
/// PORT NOTE: PHP overrode `Middleware::handle`. `inertia::Middleware` has no such method, so this is a middleware
/// of its own, registered right before the adapter (inertia.md section 2). It also puts PHP's `$request->attributes`
/// (the `SeoAttributes` bag of `seo_meta`) on the request, before `share` and the handler read it.
///
/// PORT NOTE: it sits outside the adapter, so it also stamps two Inertia visits that PHP's override never stamped
/// (they kept Symfony's `no-cache, private`, with no Vary): the 404 of an unmatched URL, which PHP rendered outside
/// the web group and Rust renders in the web fallback route, and the error response when `share` fails.
// TODO(port): not compiled in CI yet: `mut request` with request.extensions_mut().insert(..) in a #[middleware] fn.
#[middleware]
pub async fn handle(mut request: Request, next: Next) -> Response {
  request.extensions_mut().insert(SeoAttributes::default());
  let inertia_visit = request.header("x-inertia").is_some_and(php::truthy_str);

  let response = next.run(request).await;

  if inertia_visit {
    return response.with_headers([("cache-control", "no-store, private"), ("vary", "X-Inertia")]);
  }

  response
}

// ***** the root view (the @php blocks of resources/views/app.blade.php) *****

/// The Vite entries of a first visit: the app, and the page's own module when it can be preloaded.
fn vite_entries(page_component: &str) -> Vec<String> {
  let mut vite_entries = vec!["resources/js/app.tsx".to_owned()];
  let is_deferred_component = DEFERRED_PREFIXES
    .iter()
    .any(|prefix| page_component == *prefix || page_component.starts_with(&format!("{prefix}/")));

  if !page_component.is_empty()
    && !page_component.contains("..")
    && !is_deferred_component
    && laravel::config().app.resource_path(format!("js/Pages/{page_component}.tsx")).is_file()
  {
    // PORT NOTE: outside hot mode PHP added the entry only when public/build/manifest.json listed it. `vite()` skips
    // an entry that the manifest lacks by itself, with a warning in the log (laravel-vite-rust lib.rs:236). In hot
    // mode both add the entry with no manifest check. The skip also holds for resources/js/app.tsx: where PHP's
    // @vite threw on a manifest without it, Rust prints the other tags and logs the warning.
    vite_entries.push(format!("resources/js/Pages/{page_component}.tsx"));
  }

  vite_entries
}

/// What app.blade.php read with `config(..)` and `Facts::themes()`. The template reads it as `root`.
fn root_data() -> laravel::Result<Value> {
  let config = laravel::config();
  let seo = config.section::<Seo>();
  let services = config.section::<Services>();
  let broadcasting = config.section::<Broadcasting>();

  // An unset value printed as '' in Blade. A JSON null prints as "none" in app.html, so host and key are strings.
  Ok(json!({
    "site_name": seo.site_name,
    "twitter_site": seo.twitter_site,
    "ga_id": services.google_analytics_id,
    "reverb": {
      "host": broadcasting.connections_reverb_client_host.as_deref().unwrap_or_default(),
      "port": broadcasting.connections_reverb_client_port,
      "scheme": broadcasting.connections_reverb_client_scheme,
      "key": broadcasting.connections_reverb_key.as_deref().unwrap_or_default(),
    },
    "themes": facts::themes()?,
  }))
}

// PORT STATUS
//   source:     app/Http/Middleware/HandleInertiaRequests.php (101 lines)
//   confidence: medium
//   todos:      4
//   notes:      follows inertia.md section 15 with the real sibling signatures (client_hints::from_request and facts::themes return Result, SharedSettings has popup and navigation as Value); also holds root_view, vite_entries and root_data, the port of the @php blocks of resources/views/app.blade.php that app.html expects (root, vite_tags); app.rs must register handle_inertia_requests::handle right before inertia::middleware(HandleInertiaRequests) in the same web.append tuple (without it no SeoAttributes bag exists and seo_meta remember and r#override do nothing, silently), and must call .with_head(|head, _| { head.defaults(Head::new().exact_title("")); head.errors(Head::new().exact_title("")); }) or the root view prints a second title tag (inertia.md section 2); the skeleton props name and status and its error_page are gone, so these change with it: tests/probe/http_core.rs::web_errors_are_pages_and_json_on_request (Error page and error prop), tests/probe/inertia.rs (name, and the status prop probe at 152-160) and the first branch of app.html; handle also stamps the fallback 404 and a failed share, which PHP did not; PHP's unmatched-URL 404 ran share with no session, so its auth.user was probably null where Rust shares the logged-in user (for the not_found_page unit); the 4 TODO(port) mark the APIs taken from the framework source and not from verified.md, plus config.app.resource_path
//   review:     6 fixed, 0 rejected
