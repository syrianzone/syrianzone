use laravel::config::app::App;
use laravel::config::{self, Env, Section};

// PORT NOTE: `name`, `env`, `debug`, `url`, `cipher`, `key` and `previous_keys` are the framework section
// `laravel::config().app`. It differs from config/app.php in three points. `cipher` is the constant AES-256-CBC in
// PHP, and the framework reads APP_CIPHER. `url` loses its trailing slash. APP_DEBUG goes through the framework
// bool parse: `off` and `no` are false where PHP `(bool)` made them true, and an unknown word stops the start.
// The `maintenance` keys have no reader: the framework has its own maintenance mode.
#[config::section]
fn app(env: &Env) -> App {
  let mut app = App::from_env(env);
  // The framework default is `Laravel`. The Rust test app sets no APP_NAME, and the PHP suite ran with this name.
  if env.get::<String>("APP_NAME").is_none() {
    app.name = "Syrian Zone".to_owned();
  }

  app
}

#[derive(Debug, Clone, Section)]
pub struct AppSettings {
  #[env("SUPERADMIN_EMAIL", default = "")]
  pub superadmin_email: String,

  #[env("APP_TIMEZONE", default = "UTC")]
  pub timezone: String,

  #[env("APP_LOCALE", default = "ar")]
  pub locale: String,

  #[env("APP_FALLBACK_LOCALE", default = "ar")]
  pub fallback_locale: String,

  #[env("APP_FAKER_LOCALE", default = "ar_SA")]
  pub faker_locale: String,

  // PORT NOTE: not in config/app.php. bootstrap/app.php:15 reads env('API_PREFIX', 'api') and
  // AutoLoginDevUser.php:139 reads env('AUTO_LOGIN_DEV', false). A Rust section is the only place that reads the
  // environment, so both are here (core.md section 11).
  #[env("API_PREFIX", default = "api")]
  pub api_prefix: String,

  #[env(with = auto_login_dev)]
  pub auto_login_dev: bool,
}

// PORT NOTE: PHP tests `env('AUTO_LOGIN_DEV', false) === true`, and env() makes a bool only of `true` and `(true)`.
// The framework bool parse also takes `1`, `on` and `yes`, which would open the superadmin login wider than PHP.
fn auto_login_dev(env: &Env) -> Option<bool> {
  Some(
    env
      .get::<String>("AUTO_LOGIN_DEV")
      .is_some_and(|value| matches!(value.to_ascii_lowercase().as_str(), "true" | "(true)")),
  )
}

// PORT STATUS
//   source:     config/app.php (37 lines)
//   confidence: medium
//   todos:      0
//   notes:      section AppSettings, and a section function that keeps the PHP default name `Syrian Zone` on the framework `app` section (a function that returns `App` is from the macro source, not verified.md); `with` on a bool field is from the macro source too
//   review:     5 fixed, 0 rejected
