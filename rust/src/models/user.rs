use laravel::auth::{Authenticatable, RememberToken};
use laravel::db::Condition;
use laravel::hash::PasswordHash;
use laravel::model::{Deleted, Faker, IntoCreate, create, factory, model, update};
use laravel::time::Timestamp;
use serde::Serialize;
use serde_json::{Map, Value, json};

use crate::support::permissions::permission_catalogue;
use crate::support::{eloquent, json_map, php, user_settings};

/// `deleted_by`: `self` or `admin` on a deleted account; null on one deleted before the marker existed
/// (AccountDeletion). `purged_at`: when a self-deleted account's personal data was erased. `permissions`:
/// capabilities granted directly. `permission_scopes`: per-module scope, e.g. `transit` => governorate ids.
/// `settings`: the account's device settings (UserSettingsController lists the accepted keys).
///
/// PORT NOTE: `HasApiTokens` is `crate::support::auth::sanctum` (auth.md section 3), `Notifiable` has no caller, and
/// `SoftDeletes` is written out below (models.md section 7).
#[model(table = "users")]
#[derive(Authenticatable)]
pub struct User {
  pub id: i64,
  pub name: String,
  pub email: String,
  #[default]
  pub role: String,
  pub permissions: Option<Value>,
  pub permission_scopes: Option<Value>,
  #[serde(serialize_with = "eloquent::array")]
  pub settings: Option<Value>,
  pub google_id: Option<String>,
  pub avatar_url: Option<String>,
  #[serde(serialize_with = "eloquent::datetime_opt")]
  pub email_verified_at: Option<Timestamp>,
  #[serde(skip)]
  pub password: PasswordHash,
  #[serde(skip)]
  pub remember_token: Option<RememberToken>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub deleted_at: Option<Timestamp>,
  #[default]
  pub is_banned: bool,
  pub deleted_by: Option<String>,
  #[serde(serialize_with = "eloquent::datetime_opt")]
  pub purged_at: Option<Timestamp>,
}

/// The `auth.user` shape of `to_auth_payload()`, keys in the PHP order.
#[derive(Clone, Debug, Serialize)]
pub struct AuthPayload {
  pub id: i64,
  pub name: String,
  pub email: String,
  pub role: String,
  pub is_banned: bool,
  pub avatar_url: Option<String>,
  pub permissions: Value,
  pub effective_permissions: Vec<String>,
  pub permission_scopes: Map<String, Value>,
  pub transit_scope: Option<Vec<String>>,
  pub settings: Option<Value>,
}

impl User {
  // ***** SoftDeletes *****

  /// The SoftDeletes scope. PHP adds it to every query that has no `withTrashed()`.
  pub fn not_trashed() -> Condition {
    Self::deleted_at.is_null()
  }

  pub fn trashed(&self) -> bool {
    self.deleted_at.is_some()
  }

  /// `$user->delete()`. PHP writes `deleted_at` and `updated_at` with no `updating` or `updated`, then fires `deleted`.
  ///
  /// TODO(port): unverified by a compile: `.quietly()` on `update!` (framework tests/queue_models.rs:129) and a
  /// `Deleted` dispatched by hand (models.md section 7).
  pub async fn trash(&mut self) -> laravel::Result<()> {
    update!(self { deleted_at: laravel::now() }).quietly().await?;
    laravel::event::dispatch(Deleted { model: self.clone() }).await
  }

  /// `$user->restore()`. `Updated` fires, as PHP fires `updated` and `saved`.
  pub async fn restore(&mut self) -> laravel::Result<()> {
    update!(self {
      deleted_at: None::<Timestamp>
    })
    .await
  }

  // ***** User.php *****

  /// The `auth.user` shape shared with every Inertia page and the JSON API.
  ///
  /// `effective_permissions` is the resolved list, role implications already
  /// applied by effective_permissions(). The frontend uses it as the single
  /// source of truth for capability checks instead of re-deriving which
  /// modules a role implies, which is how the TS mirror drifted out of sync
  /// with the PHP rules. `permissions` is still sent for the admin UI, which
  /// needs the raw stored values to render its checkboxes.
  ///
  /// `transit_scope` is the resolved governorate scope (null = unrestricted),
  /// so the browser never re-implements the superadmin bypass or the trimming
  /// `allowed_transit_cities()` does; `permission_scopes` stays for the raw
  /// editor.
  pub fn to_auth_payload(&self) -> AuthPayload {
    AuthPayload {
      id: self.id,
      name: self.name.clone(),
      email: self.email.clone(),
      role: self.role.clone(),
      is_banned: self.is_banned,
      avatar_url: self.avatar_url.clone(),
      permissions: stored(&self.permissions).cloned().unwrap_or_else(|| json!([])),
      effective_permissions: self.effective_permissions(),
      // Always a JSON object: an empty PHP array would encode as `[]`
      // and a filled one as `{}`, two shapes for one field.
      permission_scopes: match json_map::of(stored(&self.permission_scopes).cloned().unwrap_or_else(|| json!([]))) {
        Value::Object(map) => map,
        // PHP `(object)` of a scalar puts it under the key `scalar`.
        scalar => [("scalar".to_owned(), scalar)].into_iter().collect(),
      },
      transit_scope: self.allowed_transit_cities(),
      // Typed as documented, every keyed map a JSON object (UserSettings).
      settings: self
        .settings
        .as_ref()
        .filter(|settings| is_array(settings))
        .map(|settings| user_settings::present(settings.clone())),
    }
  }

  pub fn is_super_admin(&self) -> bool {
    self.role == "superadmin"
  }

  pub fn has_permission(&self, permission: &str) -> bool {
    if self.is_super_admin() {
      return true;
    }

    let user_perms = permission_list(&self.permissions);

    // PORT NOTE: PHP's loose `in_array` also matched a stored `true`, and a numeric string equal as a number
    // (`'10' == '1e1'`). The stored list holds strings only (UserRules: `permissions.*` is `string`), and no catalogue
    // id or `*` is numeric, so the strict compare gives the same answer for every real id.
    in_array(permission, &user_perms) || in_array("*", &user_perms)
  }

  /// Every capability this user can exercise.
  ///
  /// Shared with the frontend so the browser never has to re-derive the rules:
  /// that duplication is what let the TS mirror fall behind the PHP rules. A user
  /// with the `*` wildcard is reported as holding the whole catalogue, which is
  /// what the wildcard means.
  ///
  /// `superadmin` is the only role that still adds anything, and it resolves
  /// the entire catalogue. Every other account's access is exactly its stored
  /// `permissions` array. The six module roles stopped conferring capabilities
  /// in Phase D and the `admin` alias in Phase G, once Phase A had materialised
  /// what each of them granted.
  pub fn effective_permissions(&self) -> Vec<String> {
    let catalogue = permission_catalogue::all();

    if self.is_super_admin() || in_array("*", &permission_list(&self.permissions)) {
      return catalogue.into_iter().map(str::to_owned).collect();
    }

    let granted = permission_list(&self.permissions);

    catalogue
      .into_iter()
      .filter(|permission| in_array(permission, &granted))
      .map(str::to_owned)
      .collect()
  }

  pub fn has_any_permission(&self, permissions: &[impl AsRef<str>]) -> bool {
    for perm in permissions {
      if self.has_permission(perm.as_ref()) {
        return true;
      }
    }

    false
  }

  /// Governorate (transit city) scope for this user's transit capabilities.
  ///
  /// Returns null when the user is unrestricted (superadmin, no scope stored,
  /// or an empty scope list). A non-null array limits every transit.* action
  /// to those city ids. Scopes are stored per module so other modules can
  /// adopt the same pattern later:
  ///   {"transit": ["damascus", "aleppo"]}
  pub fn allowed_transit_cities(&self) -> Option<Vec<String>> {
    if self.is_super_admin() {
      return None;
    }

    let scopes = stored(&self.permission_scopes).map_or(&Value::Null, |scopes| &scopes["transit"]);

    if !is_array(scopes) || is_empty_array(scopes) {
      return None;
    }

    // `array_values(array_unique(array_filter(array_map(..))))`: trimmed strings, no empty one, the first of each.
    let mut cities: Vec<String> = Vec::new();
    for city in values(scopes) {
      let city = city.as_str().map_or("", php::trim);
      if !city.is_empty() && !cities.iter().any(|seen| seen == city) {
        cities.push(city.to_owned());
      }
    }

    if cities.is_empty() { None } else { Some(cities) }
  }

  pub fn is_transit_scope_restricted(&self) -> bool {
    self.allowed_transit_cities().is_some()
  }

  /// Capability check with governorate scoping for transit.* permissions.
  ///
  /// Non-transit capabilities ignore the scope. When the user is scoped and
  /// the city is unknown, the check fails closed so a missing/renamed city
  /// never widens access.
  pub fn has_permission_in_city(&self, permission: &str, city_id: Option<&str>) -> bool {
    if self.is_super_admin() {
      return true;
    }

    if !self.has_permission(permission) {
      return false;
    }

    if !permission.starts_with("transit.") {
      return true;
    }

    let Some(allowed) = self.allowed_transit_cities() else {
      return true;
    };

    city_id.is_some_and(|city_id| allowed.iter().any(|city| city == city_id))
  }

  pub fn has_any_permission_in_city(&self, permissions: &[impl AsRef<str>], city_id: Option<&str>) -> bool {
    for permission in permissions {
      if self.has_permission_in_city(permission.as_ref(), city_id) {
        return true;
      }
    }

    false
  }
}

// ***** PHP array idioms over a decoded JSON column (no PHP source) *****

/// A JSON column as PHP's `array` cast read it: SQL NULL and a stored JSON `null` are both `null`.
fn stored(column: &Option<Value>) -> Option<&Value> {
  column.as_ref().filter(|value| !value.is_null())
}

/// PHP `$this->permissions ?? []` as `in_array` walks it: the items of a list, or the values of a map.
fn permission_list(permissions: &Option<Value>) -> Vec<&Value> {
  stored(permissions).map(values).unwrap_or_default()
}

/// PHP `in_array($needle, $haystack, true)` for a string needle.
fn in_array(needle: &str, haystack: &[&Value]) -> bool {
  haystack.iter().any(|value| value.as_str() == Some(needle))
}

/// PHP `is_array` for a decoded JSON value: a list or a map.
fn is_array(value: &Value) -> bool {
  value.is_array() || value.is_object()
}

/// PHP `$array === []`: an empty list or an empty map.
fn is_empty_array(value: &Value) -> bool {
  match value {
    Value::Array(items) => items.is_empty(),
    Value::Object(map) => map.is_empty(),
    _ => false,
  }
}

/// What a PHP `foreach` visits: the items of a list, or the values of a map.
fn values(value: &Value) -> Vec<&Value> {
  match value {
    Value::Array(items) => items.iter().collect(),
    Value::Object(map) => map.values().collect(),
    _ => Vec::new(),
  }
}

// ***** database/factories/UserFactory.php *****

#[factory(User)]
pub struct UserFactory;

impl UserFactory {
  fn definition(fake: &mut Faker) -> impl IntoCreate<User> {
    // PORT NOTE: `static::$password ??= Hash::make('password')`. A factory caches the hash of a plain-text password per
    // application (the framework's docs/factories.md), as PHP did per process.
    create!(User {
      name: fake.name(),
      email: fake.unique().email(),
      email_verified_at: laravel::now(),
      password: "password",
      remember_token: laravel::str::random(10),
      // An ordinary member of the community, holding nothing.
      //
      // This defaulted to `admin`, which meant every bare
      // User::factory()->create() in the suite was a full-capability
      // account via the isAdmin() short-circuit. Tests asserting that a
      // capability-gated route admits a caller therefore passed for the
      // wrong reason: they would have passed with the capability check
      // deleted outright. Defaulting to `user` makes an under-specified
      // test fail, which is the only way the assertion means anything.
      //
      // Staff accounts are explicit: superadmin(), admin() for the
      // deprecated alias, or moduleStaff()/agentUser() with a capability
      // list.
      role: "user",
      permissions: json!([]),
    })
  }

  /// A full-capability account, for tests about authority rather than access
  /// control. Named so the grant is visible at the call site.
  pub fn superadmin(self) -> Self {
    self.state(|user, _| user.role("superadmin"))
  }

  /// A staff account holding exactly one module's capabilities.
  pub fn module(self, module: &str) -> Self {
    let permissions = json!(permission_catalogue::for_module(module));
    self.state(move |user, _| user.permissions(permissions.clone()))
  }

  /// A staff account holding an explicit capability list.
  pub fn with_permissions(self, capabilities: &[&str]) -> Self {
    let permissions = json!(capabilities);
    self.state(move |user, _| user.permissions(permissions.clone()))
  }

  pub fn unverified(self) -> Self {
    self.state(|user, _| user.email_verified_at(None::<Timestamp>))
  }
}

// PORT STATUS
//   source:     app/Models/User.php (217 lines), database/factories/UserFactory.php (79 lines)
//   confidence: medium
//   todos:      1
//   notes:      replaces the probe User (created_at and updated_at are now Option<Timestamp>); permissions, permission_scopes, settings are Option<serde_json::Value>, settings with eloquent::array; to_auth_payload returns AuthPayload (auth.md section 3); soft deletes are not_trashed, trashed, trash, restore with update! (trash uses .quietly() and a hand dispatch of Deleted, the TODO); the factory fills remember_token with a String (FillValue<Option<RememberToken>> for String, database write.rs token_values!); app.rs still registers model::Users<User>, auth.md section 4 wants support::auth::users::Users.
//   review:     5 fixed, 0 rejected
