//! Dev-only identity switching.
//!
//! A "dev role" here is a PRESET, not a `users.role` value: each preset is a
//! plain `user` account carrying an explicit capability list, named after the
//! module it previews. The switcher UI is unchanged: it still lists presets, and
//! `/dev/impersonate/{preset}` still accepts them.

use laravel::auth::Auth;
use laravel::http::{Next, middleware};
use laravel::model::{create, update};
use laravel::prelude::*;
use serde::Serialize;
use serde_json::json;

use crate::config::app::AppSettings;
use crate::models::user::User;
use crate::routes::names;
use crate::support::permissions::permission_catalogue;
use crate::support::php;

/// One row of `DEV_USERS`, in the key order of the PHP array.
#[derive(Clone, Copy, Debug)]
pub struct DevUser {
  pub label: &'static str,
  pub icon: &'static str,
  pub name: &'static str,
  pub email: &'static str,
  pub permissions: &'static [&'static str],
}

/// The one preset table. Each entry is the account the preset logs in as, the
/// capabilities it holds, and how the switcher presents it.
///
/// A module preset holds exactly its module, so it previews that panel's real
/// access rather than a role string that happens to unlock it. `icon` is a key
/// from a small vocabulary (`user`, `bus`, `settings`, `shield`) that the
/// switcher resolves to its own icon set; the label is the Arabic name the
/// switcher prints, so adding a preset is this array and nothing else.
pub const DEV_USERS: [(&str, DevUser); 9] = [
  (
    "user",
    DevUser {
      label: "مستخدم (User)",
      icon: "user",
      name: "Dev User",
      email: "dev-user@syrian.zone",
      permissions: &[],
    },
  ),
  (
    "transit_admin",
    DevUser {
      label: "مشرف تنقل (Transit)",
      icon: "bus",
      name: "Dev Transit Admin",
      email: "dev-transit@syrian.zone",
      permissions: &["module:transit"],
    },
  ),
  (
    "syofficial_admin",
    DevUser {
      label: "مشرف الحسابات الرسمية",
      icon: "settings",
      name: "Dev SyOfficial Admin",
      email: "dev-syofficial@syrian.zone",
      permissions: &["module:syofficial"],
    },
  ),
  (
    "govapps_admin",
    DevUser {
      label: "مشرف التطبيقات الحكومية",
      icon: "settings",
      name: "Dev Gov Apps Admin",
      email: "dev-govapps@syrian.zone",
      permissions: &["module:govapps"],
    },
  ),
  (
    "phonebook_admin",
    DevUser {
      label: "مشرف دليل الهاتف",
      icon: "settings",
      name: "Dev Phonebook Admin",
      email: "dev-phonebook@syrian.zone",
      permissions: &["module:phonebook"],
    },
  ),
  (
    "places_admin",
    DevUser {
      label: "مشرف مشوار",
      icon: "settings",
      name: "Dev Places Admin",
      email: "dev-places@syrian.zone",
      permissions: &["module:places"],
    },
  ),
  (
    "users_admin",
    DevUser {
      label: "مشرف المستخدمين",
      icon: "settings",
      name: "Dev Users Admin",
      email: "dev-users@syrian.zone",
      permissions: &["module:users"],
    },
  ),
  (
    "admin",
    DevUser {
      label: "مدير (Admin)",
      icon: "settings",
      name: "Dev Admin",
      email: "dev-admin@syrian.zone",
      // The whole catalogue explicitly, so this preset previews "staff
      // with everything".
      permissions: &["catalogue"],
    },
  ),
  (
    "superadmin",
    DevUser {
      label: "مدير عام (Superadmin)",
      icon: "shield",
      name: "Dev Superadmin",
      email: "dev-superadmin@syrian.zone",
      permissions: &["catalogue"],
    },
  ),
];

/// A preset as the switcher renders it: `array{id, label, icon}`.
#[derive(Clone, Debug, Serialize)]
pub struct Preset {
  pub id: &'static str,
  pub label: &'static str,
  pub icon: &'static str,
}

/// The presets the switcher renders, in table order.
pub fn presets() -> Vec<Preset> {
  let mut presets = Vec::new();

  for (id, spec) in DEV_USERS {
    presets.push(Preset {
      id,
      label: spec.label,
      icon: spec.icon,
    });
  }

  presets
}

/// The preset names `/dev/impersonate/{preset}` accepts.
pub fn names() -> Vec<&'static str> {
  DEV_USERS.into_iter().map(|(id, _)| id).collect()
}

/// The environments that may turn this on. An allow-list, not "anything but
/// production": a misnamed or new environment (`prod`, `preview`, `demo`)
/// must not log every visitor in as a superadmin because the flag was left
/// set. Staging is listed because it has no Google OAuth client and sits
/// behind basic auth (docs/getting-started/staging.md).
pub const ENVIRONMENTS: [&str; 2] = ["local", "staging"];

/// PORT NOTE: `env('AUTO_LOGIN_DEV', false) === true` is `AppSettings::auto_login_dev`, which reads the variable the
/// same way (src/config/app.rs). `config('app.env')` is `env.as_str()`: `APP_ENV=staging` parses to
/// `Environment::Staging`, whose name is `staging`, and any other name is kept as written (core/config/app.rs:114,
/// 143), so the `contains` is PHP's strict `in_array`.
pub fn is_dev_mode() -> bool {
  let config = laravel::config();

  ENVIRONMENTS.contains(&config.app.env.as_str()) && config.section::<AppSettings>().auto_login_dev
}

/// PORT NOTE: PHP ran `Authenticate` and `ThrottleRequests` before this middleware on a guarded route: its
/// `prependToPriorityList` named a class outside the priority list. Here it runs with its group, before every route
/// guard, so the dev login also works on the first request to a guarded route (auth.md gotcha 5). PHP also logged a
/// stateless `/api` request in for that one request. Rust cannot: the `Auth<User>` argument needs a session, so this
/// runs in the web group and inside `WhenStateful` on the api group (auth.md section 4). Dev only, no test covers it.
#[middleware]
pub async fn handle(auth: Auth<User>, request: Request, next: Next) -> laravel::Result<Response> {
  if !is_dev_mode() {
    return Ok(next.run(request).await);
  }

  // The impersonation route sets the dev_role cookie itself; let it run.
  // PORT NOTE: `->named('dev.impersonate')` reads the PHP route name from `routes::names` (core.md D2), so this file
  // does not depend on the handler of `DevController::impersonate`, which is not ported yet. A group middleware sees
  // the matched route: the group is applied inside the layer that records it (http/routing/table.rs:733 to 741, 809).
  let impersonating = request
    .current_route()
    .is_some_and(|route| names::name_of(request.method().as_str(), route.uri()) == Some("dev.impersonate"));
  if impersonating {
    return Ok(next.run(request).await);
  }

  let role = resolve_role(&request);
  let user = ensure_dev_user(role).await?;

  // Always enforce the chosen preset as the active identity. The preset
  // name is deliberately not compared against the account's role, because
  // every preset is now a `user`; the email is what distinguishes them.
  if !auth.check().await? || auth.user().await?.is_none_or(|current| current.email != user.email) {
    auth.login(&user).remember(true).await?;
  }

  Ok(next.run(request).await)
}

/// PORT NOTE: the answer is the matching entry of `names()`, so it is `&'static str` (auth.md 5.2).
pub fn resolve_role(request: &Request) -> &'static str {
  // Prefer the session choice (set by DevController); fall back to the
  // dev_role cookie. Both are written together on impersonation.
  // PORT NOTE: `hasSession() && isStarted()` is `request.session().ok()`: a Rust session is always started, and the
  // `try` has nothing left to catch.
  let mut role = request.session().ok().and_then(|session| session.get::<String>("dev_role"));
  if !role.as_deref().is_some_and(php::truthy_str) {
    role = request.cookie("dev_role");
  }

  names().into_iter().find(|name| role.as_deref() == Some(*name)).unwrap_or("superadmin")
}

pub async fn ensure_dev_user(preset: &str) -> laravel::Result<User> {
  let preset = if names().contains(&preset) { preset } else { "superadmin" };
  // `names()` lists the keys of DEV_USERS, so the lookup finds the preset.
  let spec = DEV_USERS
    .iter()
    .find(|(id, _)| *id == preset)
    .map(|&(_, spec)| spec)
    .expect("every preset name is a key of DEV_USERS");
  let permissions = resolve_permissions(spec.permissions);

  // PORT NOTE: `User::firstOrCreate` applied the SoftDeletes scope to its lookup (models.md section 7). `bcrypt` is
  // `hash::make`, and the model stores that hash as it is (auth.md 5.8). PHP built the values array, the hash with it,
  // before the call, so the hash is made first here too.
  let password = laravel::hash::make("password").await?;
  let mut user = User::first_or_create(
    User::email.eq(spec.email) & User::not_trashed(),
    create!(User {
      name: spec.name,
      google_id: format!("dev-{preset}"),
      avatar_url: None::<String>,
      password,
      role: if preset == "superadmin" { "superadmin" } else { "user" },
      permissions: json!(permissions),
      ..
    }),
  )
  .await?;

  // firstOrCreate only inserts, so an account that predates this change
  // would keep the old role and whatever the July backfill gave it. Sync
  // on every hit: the preset is the source of truth, and this is
  // dev-only code so re-applying is free.
  let has_broken_identicon = user
    .avatar_url
    .as_deref()
    .is_some_and(|avatar_url| avatar_url.starts_with("https://github.com/identicons/"));
  // PORT NOTE: `$user->permissions !== $permissions`. The column reads as decoded JSON (`Option<Value>`,
  // src/models/user.rs), and `Value` equality is structural: the same strings in the same order, as PHP's `!==` on two
  // lists. SQL NULL (`None`) and a stored JSON `null` both differ from the list, as PHP's `null` did. A stored object
  // with keys 0, 1, 2.. also differs here, where PHP decoded it to an equal list: the sync then writes the same list.
  if user.permissions != Some(json!(permissions)) || (preset == "superadmin") != user.is_super_admin() || has_broken_identicon {
    // PORT NOTE: `forceFill([..])->save()`. The value is read before `update!` borrows the model.
    let avatar_url = if has_broken_identicon { None } else { user.avatar_url.clone() };
    update!(user {
      permissions: json!(permissions),
      role: if preset == "superadmin" { "superadmin" } else { "user" },
      avatar_url,
    })
    .await?;
  }

  Ok(user)
}

/// Expand the shorthand in DEV_USERS against the live catalogue.
fn resolve_permissions(spec: &[&'static str]) -> Vec<&'static str> {
  let catalogue = permission_catalogue::all();

  let mut resolved = Vec::new();

  for &entry in spec {
    if entry == "catalogue" {
      return catalogue;
    }

    if let Some(module) = entry.strip_prefix("module:") {
      let prefix = format!("{module}.");

      for &capability in &catalogue {
        if capability.starts_with(&prefix) {
          resolved.push(capability);
        }
      }

      continue;
    }

    resolved.push(entry);
  }

  // `array_values(array_unique(..))`: the first of each, in order.
  let mut unique = Vec::new();
  for permission in resolved {
    if !unique.contains(&permission) {
      unique.push(permission);
    }
  }

  unique
}

// PORT STATUS
//   source:     app/Http/Middleware/AutoLoginDevUser.php (258 lines)
//   confidence: medium
//   todos:      0
//   notes:      register as auto_login_dev_user::handle in web and WhenStateful(auto_login_dev_user::handle) in api; is_dev_mode, presets, names, resolve_role, ensure_dev_user are pub for handlers::dev and HandleInertiaRequests (auth.md 5.2); the route check uses routes::names::name_of on current_route().uri(); not from verified.md: auth.login(..).remember(true), User::first_or_create with a not_trashed() condition and a create! that lists fields then `..` (models.md section 6), the update! shorthand `avatar_url,` (model-macros write.rs:131 expands it).
//   review:     3 fixed, 1 rejected
