use laravel::config::broadcasting::Reverb;
use laravel::config::{self, Env, Section};

// PORT NOTE: the framework section `laravel::config().broadcasting` holds the connections that publish. This app
// section holds the values that the app reads by key: the Reverb client fields of the root view and the keys that
// GuessWhoController signs with (DECISIONS, shared files). The `options` of a connection are in `broadcasting`
// below. The two `useTLS` keys and the two empty `client_options` have no field: no Rust code reads them, and the
// publisher takes TLS from the scheme of its endpoint. The `log` and `null` connections are the framework's `log`
// and `discard`: BROADCAST_CONNECTION=null reads as unset, which selects `discard`.
#[derive(Clone, Section)]
pub struct Broadcasting {
  // PORT NOTE: kept for parity with the PHP key and read by nothing. Its unset value is `null`, and the framework's
  // is `discard`: the connection in use is `laravel::config().broadcasting.default`.
  #[env("BROADCAST_CONNECTION", default = "null")]
  pub default: String,

  #[env("REVERB_APP_KEY")]
  pub connections_reverb_key: Option<String>,

  #[env("REVERB_APP_SECRET")]
  pub connections_reverb_secret: Option<String>,

  #[env("REVERB_APP_ID")]
  pub connections_reverb_app_id: Option<String>,

  #[env("REVERB_HOST")]
  pub connections_reverb_options_host: Option<String>,

  #[env("REVERB_PORT", default = 443)]
  pub connections_reverb_options_port: u16,

  #[env("REVERB_SCHEME", default = "https")]
  pub connections_reverb_options_scheme: String,

  // PORT NOTE: PHP `env('VITE_REVERB_*') ?? env('REVERB_*')` stops at a VITE variable that is set but empty, and
  // gives the browser that empty value. The env layer reads an empty value as unset, so the three client fields
  // fall back to REVERB_HOST, REVERB_PORT and REVERB_SCHEME for it.
  #[env("VITE_REVERB_HOST", "REVERB_HOST")]
  pub connections_reverb_client_host: Option<String>,

  #[env("VITE_REVERB_PORT", "REVERB_PORT", default = 443)]
  pub connections_reverb_client_port: u16,

  #[env("VITE_REVERB_SCHEME", "REVERB_SCHEME", default = "https")]
  pub connections_reverb_client_scheme: String,

  #[env("PUSHER_APP_KEY")]
  pub connections_pusher_key: Option<String>,

  #[env("PUSHER_APP_SECRET")]
  pub connections_pusher_secret: Option<String>,

  #[env("PUSHER_APP_ID")]
  pub connections_pusher_app_id: Option<String>,

  #[env("PUSHER_APP_CLUSTER")]
  pub connections_pusher_options_cluster: Option<String>,

  #[env(with = connections_pusher_options_host)]
  pub connections_pusher_options_host: String,

  #[env("PUSHER_PORT", default = 443)]
  pub connections_pusher_options_port: u16,

  #[env("PUSHER_SCHEME", default = "https")]
  pub connections_pusher_options_scheme: String,

  #[section(default = true)]
  pub connections_pusher_options_encrypted: bool,

  #[env("ABLY_KEY")]
  pub connections_ably_key: Option<String>,
}

// PORT NOTE: `Debug` is written by hand and prints no field: the keys and secrets must not reach a log, and the
// framework's own `Reverb` redacts them the same way.
impl std::fmt::Debug for Broadcasting {
  fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
    f.debug_struct("Broadcasting").finish_non_exhaustive()
  }
}

fn connections_pusher_options_host(env: &Env) -> Option<String> {
  Some(env.get::<String>("PUSHER_HOST").unwrap_or_else(|| {
    format!(
      "api-{}.pusher.com",
      env.get::<String>("PUSHER_APP_CLUSTER").unwrap_or_else(|| "mt1".to_owned())
    )
  }))
}

// PORT NOTE: the framework reads the `reverb` connection from the same variables, with the defaults
// http://localhost:8080. PHP defaults to port 443 and https, so the endpoint is built here. PHP has no default
// host. The framework has no pusher and no ably driver.
#[config::section]
fn broadcasting(env: &Env) -> laravel::config::broadcasting::Broadcasting {
  let mut broadcasting = laravel::config::broadcasting::Broadcasting::from_env(env);

  let host = env.get::<String>("REVERB_HOST").unwrap_or_else(|| "localhost".to_owned());
  let host = if host.parse::<std::net::Ipv6Addr>().is_ok() {
    format!("[{host}]")
  } else {
    host
  };
  let port = env.get::<u16>("REVERB_PORT").unwrap_or(443);
  let scheme = env.get::<String>("REVERB_SCHEME").unwrap_or_else(|| "https".to_owned());
  broadcasting.add_connection("reverb", Reverb::from_env(env).endpoint(format!("{scheme}://{host}:{port}")));

  broadcasting
}

// PORT STATUS
//   source:     config/broadcasting.php (61 lines)
//   confidence: medium
//   todos:      0
//   notes:      app section Broadcasting (same name as the framework type, which this file names by full path) plus a section function that keeps the PHP defaults 443 and https for the reverb endpoint; Debug is by hand and prints no field; useTLS and client_options have no field
//   review:     4 fixed, 0 rejected
