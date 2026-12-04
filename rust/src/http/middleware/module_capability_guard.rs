//! Enforces a single module capability per admin route.
//!
//! WHY THIS EXISTS
//!
//! A group-level `hasAnyPermission` against a module's whole capability list
//! grants the entire module to anyone holding any one capability in it, so a
//! `phonebook.reorder`-only user could DELETE phonebook entries and a
//! `polls.create`-only user could DELETE polls, while the Filament form showed
//! five and three independent checkboxes respectively, implying the access was
//! separated. It was not.
//!
//! Transit gets this right by passing its capability as a route argument
//! (`transit_admin:transit.approve`) and adding governorate scoping in the
//! controller. This class generalises that, with one deliberate difference.
//!
//! ONE CLASS, MANY ALIASES
//!
//! The alias name and the module's capability ids both belong to the catalogue
//! and the alias table below, so they are data: every alias in ALIASES points at
//! this class, and the module is read from the alias or from the capability id
//! in the route tag. Adding a module is a catalogue entry plus one alias line,
//! not a new middleware.
//!
//! FAILS CLOSED, WHICH TRANSIT DOES NOT
//!
//! There is no group-level fallback to the whole module: a route with no
//! argument is denied. A group applies its alias bare (`phonebook_admin`) while
//! each route adds its own tagged instance (`phonebook_admin:phonebook.edit`).
//! Both resolve to this class and both run, the bare one first. It cannot simply
//! deny either: it would deny every tagged route too. Instead it looks at the
//! route it is guarding: if the route declares a tag for a guarded alias, the
//! tagged instance is in the pipeline and will enforce, so it passes through; if
//! it does not, the route is genuinely untagged and is denied.
//!
//! The cost is that adding a route now requires choosing its capability. That is
//! the point, and `ModuleCapabilityRoutesTest` independently fails the build if a
//! tag is missing or is not a real capability, so this runtime check and that
//! test agree rather than duplicating each other's blind spots.
//!
//! Role implications are NOT re-implemented here. User::hasPermission() already
//! resolves superadmin and the `*` wildcard, so this class only has to answer
//! the per-route question.
//!
//! PORT NOTE: a Laravel Rust middleware is a type, not an alias, so a route passes the alias as a parameter:
//! `'transit_admin:transit.approve'` is `module_capability_guard::handle("transit_admin", &["transit.approve"])`,
//! `'transit_admin:any'` is `handle("transit_admin", &[ANY])`, and the bare `'transit_admin'` of a group is
//! `module_capability_guard::group("transit_admin")` (auth.md 5.3, DECISIONS.md, Auth). Laravel Rust has no list of a
//! route's middleware at run time (auth.md section 2), so `guardedMiddleware` has no port: each of its three callers
//! sees this one guard only and says so. The bare instance cannot look for the tag behind it, so it lets a signed-in
//! user pass when ALIASES has its alias, and the deny of an untagged route moves to the port of
//! `ModuleCapabilityRoutesTest`, which reads the route table and fails where a route has `group` and no `handle`.
//! `RouteInfo::middleware` holds type names only (laravel-rust-http-0.1.3/src/routing/table.rs:159), with no alias and
//! no tag, so that test cannot check the tag text: a real capability of the guard's module, and no `any` on a
//! mutating route.

use laravel::auth::{Auth, Authenticate};
use laravel::http::{Next, middleware};
use laravel::prelude::*;
use serde_json::json;

use crate::models::user::User;
use crate::support::permissions::permission_catalogue;

/// Route argument meaning "any one capability in this module".
///
/// For page shells and read-only indexes, where the module membership is
/// itself the authorisation. Never use it on a mutating route.
pub const ANY: &str = "any";

/// Route-middleware alias => catalogue module guarded by that alias.
///
/// The alias name is the public contract: routes use it and
/// ModuleCapabilityRoutesTest reads it. It is asserted against
/// bootstrap/app.php, because a mismatch here is silent: every route would
/// 403.
///
/// PORT NOTE: Rust has no alias table to assert against. A route passes the alias text to `handle` or `group`.
pub const ALIASES: [(&str, &str); 16] = [
  ("transit_admin", "transit"),
  ("syofficial_admin", "syofficial"),
  ("abroad_admin", "abroad"),
  ("phonebook_admin", "phonebook"),
  ("places_admin", "places"),
  ("polls_admin", "polls"),
  ("compass_admin", "compass"),
  ("promises_admin", "promises"),
  ("govtcvs_admin", "govtcvs"),
  ("govapps_admin", "govapps"),
  ("users_admin", "users"),
  ("guesswho_admin", "guesswho"),
  ("assets_admin", "assets"),
  ("site_admin", "site"),
  ("wildlife_admin", "wildlife"),
  // No route uses this alias: the civic admin routes stay behind the
  // `superadmin` middleware. The civic capabilities only bound agent
  // tokens, and the alias keeps "every catalogue module has a guard" true.
  ("civic_admin", "civic"),
];

/// The tagged instance of a route: `name` is the alias (`transit_admin`), and `perms` are the capability ids of the
/// tag, or the ANY sentinel.
#[middleware]
pub async fn handle(auth: Auth<User>, request: Request, next: Next, name: &'static str, perms: &'static [&'static str]) -> laravel::Result<Response> {
  // PORT NOTE: `$request->user()` is `Auth<User>`. Every guarded route is behind `auth:web,sanctum` or `auth:sanctum`
  // (`Authenticate::via::<SanctumGuard>()`), which puts the user where `Auth<User>` reads it. On an api route without
  // that guard the argument is a 500 (verified.md 12.5).
  let user = auth.user().await?;
  let module = module(name, perms);

  let Some(user) = user else {
    // A guest hitting an admin page should be sent to log in, not told it
    // is forbidden. An XHR to the same route wants a machine-readable
    // answer instead of a redirect to an HTML page.
    if wants_json(&request) {
      return Ok(Json(json!({ "message": "Unauthenticated." })).with_status(401));
    }

    // PORT NOTE: `redirect()->guest(route('login'))` is `Authenticate`, which refuses the guest. The error handler sends
    // a browser to the handler marked `page(login)` and remembers a GET page as the intended one (auth.md 5.6).
    // TODO(port): unverified, `Authenticate.handle` refusing a guest from inside a middleware. auth.md 5.6 reads it from
    // laravel-rust-http-0.1.3/src/auth/middleware.rs:31 to 40, and no test runs it.
    return if module == Some("transit") {
      Ok(Redirect::to("/dashboard").into_response())
    } else {
      Authenticate.handle(request, next).await
    };
  };

  let required = resolve(perms, module);

  if required.is_empty() {
    // The bare group instance. If this route carries a tag for a guarded
    // alias, a tagged instance is queued behind this one and does the
    // real check.
    if route_is_tagged(name) {
      return Ok(next.run(request).await);
    }

    let method = request.method().as_str();
    // `$request->path()`: no slash at either end, and `/` for the root.
    let path = match request.path().trim_matches('/') {
      "" => "/",
      path => path,
    };
    let alias = alias(name, perms).map_or_else(|| ALIASES.map(|(alias, _)| alias).join("|"), str::to_owned);
    let message = format!(
      "This route ({method} {path}) is inside the {alias} admin group but declares no required capability, \
       so it is denied by default. Add a capability or \"{ANY}\" to the route middleware."
    );

    return forbid(&request, module, &message);
  }

  if !user.has_any_permission(required.as_slice()) {
    return forbid(&request, module, "Unauthorized.");
  }

  Ok(next.run(request).await)
}

/// The bare instance of a group (`'transit_admin'`): the same guard without a route argument.
///
/// PORT NOTE: PHP had one class for both. A Laravel Rust middleware with parameters takes all of them, so the bare
/// alias is its own type (DECISIONS.md, Auth). It runs `handle` with no capability.
#[middleware]
pub async fn group(request: Request, next: Next, name: &'static str) -> laravel::Result<Response> {
  // TODO(port): unverified, a `#[middleware]` type built by hand and run through `Middleware::handle` (core.md gotcha
  // 10). The macro makes `handle` a tuple struct of its parameters (laravel-rust-http-macros-0.1.3/src/middleware.rs).
  handle(name, &[]).handle(request, next).await
}

/// Which catalogue module this route is being guarded for.
///
/// Taken from the capability tag when there is one, otherwise from the bare
/// group alias, so a route inside `transit_admin` is recognised as transit
/// even on the untagged group instance.
fn module(name: &str, perms: &'static [&'static str]) -> Option<&'static str> {
  for &permission in perms {
    if permission != ANY && permission.contains('.') {
      return permission.split('.').next();
    }
  }

  // PORT NOTE: PHP took the first guard of the route, the bare alias of its group, and read the module from its tag
  // or from ALIASES. Rust sees this guard only, and no route tags another alias than its group's. A dotted tag
  // returned above, so ALIASES decides here.
  ALIASES.iter().find(|(alias, _)| *alias == name).map(|(_, module)| *module)
}

/// Whether the current route declares its own capability tag for a guard.
///
/// PORT NOTE: PHP searched every guard of the route. Rust sees this guard only, so a guard whose alias ALIASES has
/// counts as tagged, and an unknown alias is denied, as in PHP, where `guardedMiddleware` skipped it.
///
/// TODO(port): fails open. The bare instance of a known alias passes every signed-in user, so an untagged route in
/// its group is no longer denied. Only the port of ModuleCapabilityRoutesTest
/// (tests/feature_g_r/module_capability_routes.rs, not written yet) catches such a route.
fn route_is_tagged(name: &str) -> bool {
  ALIASES.iter().any(|(alias, _)| *alias == name)
}

/// The bare alias this route is inside, for error messages.
///
/// PORT NOTE: PHP searched every guard of the route. Rust sees this guard only: its alias when it is the bare
/// instance and ALIASES has it. The deny message is reached only for an alias that ALIASES does not have
/// (`route_is_tagged`), so this is `None` there and the message lists every alias, as PHP did for such a route. The
/// PHP message that names the group of an untagged route has no Rust path, see the flag on `route_is_tagged`.
fn alias(name: &'static str, perms: &[&str]) -> Option<&'static str> {
  (perms.is_empty() && ALIASES.iter().any(|(alias, _)| *alias == name)).then_some(name)
}

/// Turn route arguments into the capability list to check.
fn resolve(perms: &[&'static str], module: Option<&str>) -> Vec<&'static str> {
  if perms.is_empty() {
    return Vec::new();
  }

  for &perm in perms {
    if perm == ANY {
      return module.map_or_else(Vec::new, permission_catalogue::for_module);
    }
  }

  // Unknown ids are kept as-is. hasAnyPermission() denies them, because
  // no user can hold an id that is not in their permission list, so a typo
  // fails closed. ModuleCapabilityRoutesTest is what turns that silent
  // denial into a build failure.
  let mut required = Vec::new();
  for &perm in perms {
    if !required.contains(&perm) {
      required.push(perm);
    }
  }

  required
}

fn forbid(request: &Request, module: Option<&str>, message: &str) -> laravel::Result<Response> {
  if wants_json(request) {
    return Ok(Json(json!({ "message": message })).with_status(403));
  }

  // The transit page is one click from the main navigation, so a user who
  // cannot moderate lands somewhere useful instead of on an error page.
  // That behaviour predates this class (TransitRedirectTest pins it); the
  // other module groups have always shown a 403.
  if module == Some("transit") {
    return Ok(Redirect::to("/dashboard").into_response());
  }

  laravel::abort!(403, message);
}

/// Whether this caller should get a JSON error rather than an HTML 403.
fn wants_json(request: &Request) -> bool {
  request.expects_json() || request.resembles("api/*")
}

/// Guard against a middleware alias or catalogue group pointing at something
/// that does not exist, which would make every route using it unreachable.
///
/// PORT NOTE: PHP threw a `LogicException`. This returns an error with the same text.
pub fn assert_capabilities_are_real() -> laravel::Result<()> {
  let groups = permission_catalogue::groups();

  for (alias, module) in ALIASES {
    if !groups.contains_key(module) {
      return Err(laravel::Error::msg(format!(
        "Middleware alias \"{alias}\" guards unknown module \"{module}\". Add it to PermissionCatalogue."
      )));
    }
  }

  for module in groups.keys() {
    if !ALIASES.iter().any(|(_, guarded)| guarded == module) {
      return Err(laravel::Error::msg(format!(
        "PermissionCatalogue module \"{module}\" has no admin middleware alias, so its routes cannot be guarded."
      )));
    }
  }

  Ok(())
}

// PORT STATUS
//   source:     app/Http/Middleware/ModuleCapabilityGuard.php (301 lines)
//   confidence: medium
//   todos:      3
//   notes:      routes call handle("x_admin", &["x.cap"]) for a tag and group("x_admin") for a bare group alias, after the auth guard; group passes a signed-in user when ALIASES has its alias (no route middleware list at run time), so an untagged route fails open until the port of ModuleCapabilityRoutesTest fails a route with group and no handle; RouteInfo::middleware holds type names only, so that test cannot check the tag text (a real capability of the module, no any on a mutating route); an unknown alias is denied as in PHP; group calls handle through the Middleware trait from inside a #[middleware] fn (trap 17) and Authenticate.handle refuses a browser guest, neither form is in verified.md, each carries a flag.
//   review:     4 fixed, 0 rejected
