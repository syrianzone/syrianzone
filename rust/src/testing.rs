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
      // NOTE: in memory, not a file. With a file, `refresh_database` hands numbered copies of it from one test to the
      // next, and on SQLite the next test sometimes found the copy still locked by the previous one: "the SQLite
      // database is locked by another connection's write" while booting, in 4 or 5 tests of each CI run. An in-memory
      // database belongs to one test, which migrates it when it boots.
      ("DATABASE_URL", "sqlite::memory:"),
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
