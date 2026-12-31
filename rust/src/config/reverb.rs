use laravel::config::reverb::Reverb;
use laravel::config::{self, Env};

use crate::support::php;

// PORT NOTE: the Rust app only publishes to Reverb, and the production WebSocket server is a deployment choice
// outside this port (DECISIONS, Services). This file keeps the PHP settings on the framework's `reverb` section,
// which its own `reverb:start` server reads when the `reverb` feature is on. No equivalent: the choice of a
// server (`default`), `hostname`, `options.tls` (the framework reads REVERB_SERVER_TLS_CERT and
// REVERB_SERVER_TLS_KEY), `scaling` over Redis, the Pulse and Telescope intervals, `apps.provider`, and the
// `options` of an app.
#[config::section]
fn reverb(env: &Env) -> Reverb {
  // Reverb matches the Origin header's host (not the full origin) against this
  // list with Str::is(), so entries are bare hosts and wildcards work
  // ("*.example.com"). A connection that sends no Origin header is rejected
  // unless "*" is allowed, so the fallback stays permissive only for local work:
  // production must set REVERB_ALLOWED_ORIGINS. Only the web client connects
  // today (resources/js/echo.js), so the default is this app's own host.
  let reverb_allowed_origins: Vec<String> = env
    .get::<String>("REVERB_ALLOWED_ORIGINS")
    .unwrap_or_default()
    .split(',')
    .map(php::trim)
    .filter(|origin| php::truthy_str(origin))
    .map(str::to_owned)
    .collect();

  let reverb_app_host = php::parse_url(&env.get::<String>("APP_URL").unwrap_or_else(|| "http://localhost".to_owned()))
    .and_then(|parts| parts.host)
    .filter(|host| !host.is_empty())
    .unwrap_or_else(|| "localhost".to_owned());

  // `from_env` reads host (REVERB_SERVER_HOST, 0.0.0.0), path (REVERB_SERVER_PATH), and for the app: key, secret,
  // id, ping_interval (60), activity_timeout (30), max_connections, accept_client_events_from (members) and the
  // rate limit, from the same variables and with the same defaults as PHP.
  let mut reverb = Reverb::from_env(env);

  // The container's nginx proxies /app/ to 127.0.0.1:6001
  // (docker/server-opts.d/app-websocket.conf), so 6001 is the default
  // and the s6 run script listens on this same value. Changing the
  // port means changing both.
  reverb.port = env.get::<u16>("REVERB_SERVER_PORT").unwrap_or(6001);
  reverb.max_request_size = env.get::<usize>("REVERB_MAX_REQUEST_SIZE").unwrap_or(65536);

  // PORT NOTE: PHP always lists one app. The framework lists it only when REVERB_APP_ID is set, and that rule
  // stays: an app without an id serves nobody.
  for app in &mut reverb.apps {
    app.allowed_origins = if reverb_allowed_origins.is_empty() {
      vec![reverb_app_host.clone()]
    } else {
      reverb_allowed_origins.clone()
    };
    app.max_message_size = env.get::<usize>("REVERB_APP_MAX_MESSAGE_SIZE").unwrap_or(65536);
  }

  reverb
}

// PORT STATUS
//   source:     config/reverb.php (86 lines)
//   confidence: medium
//   todos:      0
//   notes:      a section function over the framework's Reverb server section, inert while the `reverb` feature is off; the fields of reverb::App are assigned because the struct is non_exhaustive
//   review:     1 fixed, 0 rejected
