use laravel::Application;
use laravel::foundation::ApplicationBuilder;

/// Create a fresh application for tests, reading `.env.testing` or `.env` with the overrides below.
pub fn create() -> Application {
  configure().create()
}

pub fn configure() -> ApplicationBuilder {
  crate::configure()
    .for_testing(env!("CARGO_MANIFEST_DIR"))
    .with_envs([
      ("APP_ENV", "testing"),
      ("APP_DEBUG", "true"),
      ("BCRYPT_ROUNDS", "4"),
      ("BROADCAST_CONNECTION", "discard"),
      ("CACHE_STORE", "memory"),
      // NOTE: the Pest suite runs on SQLite, so this suite does too. Production runs MySQL.
      ("DB_CONNECTION", "sqlite"),
      ("DATABASE_URL", "sqlite://storage/app/testing.sqlite?mode=rwc"),
      ("DB_TIME_PRECISION", "0"),
      ("FEATURE_STORE", "memory"),
      ("INERTIA_SSR", "false"),
      ("MAIL_MAILER", "log"),
      ("OTEL_SDK_DISABLED", "true"),
      ("QUEUE_CONNECTION", "sync"),
      ("SEARCH_ENGINE", "database"),
      ("SESSION_DRIVER", "memory"),
      ("SMS_SENDER", "log"),
      ("WORKFLOW_STORE", "memory"),
    ])
    .refresh_database()
}
