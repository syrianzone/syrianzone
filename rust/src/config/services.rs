use laravel::config::{Env, Section};
use serde_json::Value;

// PORT NOTE: one field for each leaf, group and key joined with `_` (core.md section 11). There is no Sentry
// section (DECISIONS, Services). `Debug` is written by hand and prints no field, as in config/broadcasting.rs: the
// tokens and secrets must not reach a log.
//
// PORT NOTE: the env layer reads an empty value and `null` as unset (core/config/env.rs:207, 330). PHP `env()` gave
// '' for `X=`, and neither its default nor the reader's `config(key, default)` applied, because the key existed.
// - A String field with a default (`ses_region`, `openweather_url`, `answers_url`, `recipes_url`, `events_url`,
//   `prayer_url`, `x_tierlist_base_url`, `x_tierlist_poll_slug`) takes its default here, where PHP kept ''.
// - An `Option<String>` field is None here, where PHP kept ''. A reader that tests truthiness sees no difference:
//   the root view writes `window.GA_ID` only for a truthy `google_analytics_id`, so an empty GA_MEASUREMENT_ID still
//   turns analytics off. A reader that tests `=== null` or `isset` in PHP must test `None` for both cases here.
#[derive(Clone, Section)]
pub struct Services {
  #[env("POSTMARK_TOKEN")]
  pub postmark_token: Option<String>,

  #[env("AWS_ACCESS_KEY_ID")]
  pub ses_key: Option<String>,

  #[env("AWS_SECRET_ACCESS_KEY")]
  pub ses_secret: Option<String>,

  #[env("AWS_DEFAULT_REGION", default = "us-east-1")]
  pub ses_region: String,

  #[env("RESEND_KEY")]
  pub resend_key: Option<String>,

  #[env("SLACK_BOT_USER_OAUTH_TOKEN")]
  pub slack_notifications_bot_user_oauth_token: Option<String>,

  #[env("SLACK_BOT_USER_DEFAULT_CHANNEL")]
  pub slack_notifications_channel: Option<String>,

  #[env("GOOGLE_CLIENT_ID")]
  pub google_client_id: Option<String>,

  #[env("GOOGLE_CLIENT_SECRET")]
  pub google_client_secret: Option<String>,

  #[env("GOOGLE_REDIRECT_URL")]
  pub google_redirect: Option<String>,

  // Optional comma-separated list of OAuth Client IDs (Web, Android, iOS)
  // accepted as audience (aud) when verifying native Google id_tokens.
  // Defaults to GOOGLE_CLIENT_ID when GOOGLE_ALLOWED_CLIENT_IDS is unset.
  //
  // PORT NOTE: the env layer reads an empty value as unset, so `GOOGLE_ALLOWED_CLIENT_IDS=` falls back to
  // GOOGLE_CLIENT_ID here, where PHP gave an empty list. The framework split trims Unicode whitespace and keeps an
  // item `0`. PHP `trim` took ASCII whitespace and NUL, and `array_filter` dropped `0`.
  #[env("GOOGLE_ALLOWED_CLIENT_IDS", "GOOGLE_CLIENT_ID", separator = ",")]
  pub google_allowed_client_ids: Vec<String>,

  #[env("GOOGLE_PLACES_API_KEY")]
  pub google_places_key: Option<String>,

  // Site-wide ceiling on paid calls, shared by every endpoint that
  // reaches Google (crate::support::google::places_budget).
  //
  // PORT NOTE: PHP cast `(int) env(..)`. An empty value is unset here and gives the default (PHP: 0), and a value
  // that is not a whole integer stops the start (PHP took the leading digits).
  #[env("GOOGLE_PLACES_BUDGET_PER_MINUTE", default = 20)]
  pub google_places_budget_per_minute: i64,

  #[env("GOOGLE_PLACES_BUDGET_PER_DAY", default = 1000)]
  pub google_places_budget_per_day: i64,

  #[env("OPENWEATHER_API_KEY")]
  pub openweather_key: Option<String>,

  #[env("OPENWEATHER_API_URL", default = "https://api.openweathermap.org/data/2.5/weather")]
  pub openweather_url: String,

  // all proxied server-side for the same reason as the weather worker above:
  // the browser never calls a third-party host directly, and going through
  // the app gets us caching plus a payload we control.
  #[env("ANSWERS_API_URL", default = "https://answers.syrian.zone")]
  pub answers_url: String,

  #[env("RECIPES_BASE_URL", default = "https://food.syrian.zone")]
  pub recipes_url: String,

  // graphql proxy also does the today-only filtering the upstream query cannot express
  #[env("EVENTS_GRAPHQL_URL", default = "https://event-backend-production-18c4.up.railway.app/graphql")]
  pub events_url: String,

  #[env("PRAYER_API_URL", default = "https://api.aladhan.com/v1/timings")]
  pub prayer_url: String,

  // read at runtime, not baked into the bundle, so staging turns analytics off
  // by leaving GA_MEASUREMENT_ID empty in its .env. production keeps the id it
  // has always used.
  #[env("GA_MEASUREMENT_ID")]
  pub google_analytics_id: Option<String>,

  #[env("HALASYRIA_API")]
  pub halasyria_api_key: Option<String>,

  #[section(default = "https://cfooumftuesvlmphgyhb.supabase.co/rest/v1")]
  pub halasyria_base_url: String,

  // Optional bearer token guarding /api/v1/metrics; unset = public scrape.
  #[env("METRICS_TOKEN")]
  pub metrics_token: Option<String>,

  // PORT NOTE: PHP kept the raw value and XApiClient read it by truthiness. This field uses the framework bool
  // parse (DECISIONS: keep the framework behavior): `off` and `no` are false (PHP: true), and any other word stops
  // the start (PHP: true).
  #[env("X_TIERLIST_ENABLED", default = false)]
  pub x_tierlist_enabled: bool,

  #[env(with = x_tierlist_poll_slug)]
  pub x_tierlist_poll_slug: String,

  // PORT NOTE: PHP kept the raw value of these three and each reader cast it with `(int)`. They parse an i64 here:
  // an empty value gives the default (PHP: 0), and a value that is not a whole integer stops the start.
  #[env("X_TIERLIST_SETTLE_MINUTES", default = 15)]
  pub x_tierlist_settle_minutes: i64,

  #[env("X_TIERLIST_MIN_POST_INTERVAL_MINUTES", default = 720)]
  pub x_tierlist_min_post_interval_minutes: i64,

  #[env("X_TIERLIST_DAILY_POST_LIMIT", default = 2)]
  pub x_tierlist_daily_post_limit: i64,

  #[env(with = x_tierlist_base_url)]
  pub x_tierlist_base_url: String,

  // PORT NOTE: u64 for `Duration::from_secs` in `configure_transport`, and i64 for `.seconds()` (services.md 5.2).
  #[section(default = 5)]
  pub x_tierlist_connect_timeout: u64,

  #[section(default = 10)]
  pub x_tierlist_timeout: i64,

  #[env("X_API_KEY")]
  pub x_tierlist_api_key: Option<String>,

  #[env("X_API_SECRET")]
  pub x_tierlist_api_secret: Option<String>,

  #[env("X_ACCESS_TOKEN")]
  pub x_tierlist_access_token: Option<String>,

  #[env("X_ACCESS_TOKEN_SECRET")]
  pub x_tierlist_access_token_secret: Option<String>,

  #[env("X_EXPECTED_USER_ID")]
  pub x_tierlist_expected_user_id: Option<String>,
}

impl std::fmt::Debug for Services {
  fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
    f.debug_struct("Services").finish_non_exhaustive()
  }
}

// PORT NOTE: PHP `env('X_TIERLIST_POLL_SLUG', Facts::polls()['core_slug'])`. A section is built before the
// application context exists, and `crate::support::facts::json` reads `laravel::config()`, so the default reads the
// same file with `std::fs` (core.md section 11). The differences:
// - PHP threw a RuntimeException for a missing or malformed file while the config loaded. This panics with the same
//   message, because no public API records an env problem (`EnvInternals` is private to the framework).
// - PHP read the file also when the variable was set, and this reads it only for the default.
// - An empty or `null` X_TIERLIST_POLL_SLUG is unset here and gives `core_slug`, so the rank detector runs on the
//   core poll. PHP kept '', found no poll and failed the command.
// - The path mirrors `App::resource_path` from APP_BASE_PATH, the value of `app.base_path` when the section is built.
//   A config file that changes `app.base_path` later moves `facts::json` and not this reader.
// - A file without a text `core_slug` gives '' here. PHP gave null, or the value as it was.
fn x_tierlist_poll_slug(env: &Env) -> Option<String> {
  if let Some(poll_slug) = env.get::<String>("X_TIERLIST_POLL_SLUG") {
    return Some(poll_slug);
  }

  let path = env
    .get::<std::path::PathBuf>("APP_BASE_PATH")
    .unwrap_or_else(|| ".".into())
    .join("resources/data/polls.json");
  let Ok(json) = std::fs::read(&path) else {
    panic!("Missing shared facts file: {}", path.display());
  };

  let decoded = serde_json::from_slice::<Value>(&json)
    .ok()
    .filter(|decoded| decoded.is_array() || decoded.is_object());
  let Some(polls) = decoded else {
    panic!("Malformed shared facts file: {}", path.display());
  };

  polls.get("core_slug").and_then(Value::as_str).map(str::to_owned)
}

// PORT NOTE: an empty or `null` X_API_BASE_URL is unset here and gives `https://api.x.com`. PHP `rtrim(env(..), '/')`
// gave '', and XApiClient posted to a URL without a host.
fn x_tierlist_base_url(env: &Env) -> Option<String> {
  let base_url = env.get::<String>("X_API_BASE_URL").unwrap_or_else(|| "https://api.x.com".to_owned());

  Some(base_url.trim_end_matches('/').to_owned())
}

// PORT STATUS
//   source:     config/services.php (107 lines)
//   confidence: medium
//   todos:      0
//   notes:      section Services replaces the skeleton's Sentry section (DECISIONS); Debug is by hand and prints no field; x_tierlist_poll_slug comes from a `with` function that reads resources/data/polls.json under APP_BASE_PATH with std::fs and panics with the PHP message for a missing or malformed file (plain Rust, no framework API); `with = fn(&Env) -> Option<T>` is from the framework docs (core/config/mod.rs:125), and two env names with a separator and `#[section(default = ..)]` are from the macro source, none is in verified.md; x_tierlist_connect_timeout is u64 and x_tierlist_timeout is i64; an empty env value is unset everywhere (top note)
//   review:     7 fixed, 0 rejected
