use laravel::config::{Env, Section};

#[derive(Debug, Clone, Section)]
pub struct Sanctum {
  // PORT NOTE: the PHP default list (localhost, the host of APP_URL, the host of the request) needs the request,
  // so `support::auth::sanctum::from_frontend` builds it when this list is empty (auth.md 6). This is not parity for
  // a variable that is set but empty: in PHP `SANCTUM_STATEFUL_DOMAINS=` means no stateful domain at all, and here
  // it brings the default list back, because the env layer reads an empty value as unset.
  #[env("SANCTUM_STATEFUL_DOMAINS", separator = ",")]
  pub stateful: Vec<String>,

  #[section(default = vec!["web".to_owned()])]
  pub guard: Vec<String>,

  // Deliberately null: agent API tokens carry a per-token "expires_at" that
  // the minting superadmin chooses (see App\Http\Controllers\ApiTokenAdminController),
  // so a blanket global would silently override that choice. Leave it null
  // unless you want a hard ceiling.
  #[env(with = expiration)]
  pub expiration: Option<i64>,

  // Days a mobile session token (ability `mobile`, minted by the Google
  // token exchange) stays valid. The app extends it before then with
  // POST /api/v1/auth/token/refresh. Applied per token as "expires_at", so
  // agent tokens keep the lifetime their minting admin chose.
  //
  // PORT NOTE: PHP cast `(int) env(..)`, and this field parses an i64. An empty value is unset here and gives 90
  // (PHP: 0, which MobileTokenIssuer raises to 1 day), and a value such as `30d` stops the start (PHP: 30).
  #[env("SANCTUM_MOBILE_TOKEN_TTL_DAYS", default = 90)]
  pub mobile_token_ttl_days: i64,

  // PORT NOTE: an empty SANCTUM_TOKEN_PREFIX is unset here and gives `sz_`. PHP minted tokens with no prefix.
  #[env("SANCTUM_TOKEN_PREFIX", default = "sz_")]
  pub token_prefix: String,
  // PORT NOTE: the `middleware` key names three PHP classes. Their Rust forms are in `app.rs` (auth.md 4, 7).
}

// PORT NOTE: Sanctum's guard tests `! $this->expiration`, so 0 is "no ceiling", the same as unset.
fn expiration(env: &Env) -> Option<i64> {
  env.get::<i64>("SANCTUM_EXPIRATION").filter(|minutes| *minutes != 0)
}

// PORT STATUS
//   source:     config/sanctum.php (41 lines)
//   confidence: high
//   todos:      0
//   notes:      section Sanctum with the fields of auth.md 5.4, plus `guard`; an empty `stateful` means the default list of from_frontend; `expiration` is None for 0; `with` on an Option field is from the macro source, not verified.md
//   review:     3 fixed, 0 rejected
