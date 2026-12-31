use laravel::config::cors::{Allowed, Cors};
use laravel::config::{self, Env};
use laravel::time::ToSpan;

#[config::section]
fn cors(env: &Env) -> Cors {
  let mut allowed_origins: Vec<String> = Vec::new();
  // PORT NOTE: an empty or `null` APP_ENV reads as unset here, so it counts as production and the two :3000 origins
  // are left out. PHP got '' or null, which is not 'production', and added them.
  if env.get::<String>("APP_ENV").unwrap_or_else(|| "production".to_owned()) != "production" {
    allowed_origins.push("http://localhost:3000".to_owned());
    allowed_origins.push("http://127.0.0.1:3000".to_owned());
  }
  if let Some(frontend_url) = env.get::<String>("FRONTEND_URL") {
    allowed_origins.push(frontend_url);
  }

  Cors {
    paths: vec![
      "api/*".to_owned(),
      "sanctum/csrf-cookie".to_owned(),
      "user".to_owned(),
      "logout".to_owned(),
      "auth/*".to_owned(),
    ],
    methods: Allowed::Any,
    // PORT NOTE: `Allowed::only` panics at startup when FRONTEND_URL is not a valid header value. PHP accepted any
    // string.
    origins: Allowed::only(allowed_origins),
    origin_patterns: Vec::new(),
    headers: Allowed::Any,
    exposed_headers: Vec::new(),
    max_age: Some(0.seconds().into()),
    credentials: true,
  }
}

// PORT STATUS
//   source:     config/cors.php (32 lines)
//   confidence: medium
//   todos:      0
//   notes:      Allowed::only takes a Vec<String>; the field order follows PHP, not the framework struct
//   review:     2 fixed, 0 rejected
