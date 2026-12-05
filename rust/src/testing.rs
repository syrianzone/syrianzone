use laravel::Application;
use laravel::foundation::ApplicationBuilder;

/// Create a fresh application for tests, reading `.env.testing` or `.env` with the overrides below.
pub fn create() -> Application {
  configure().create()
}

/// Whether this test run uses MySQL. CI runs the suite twice: on SQLite, as the Pest suite did, and on MySQL 8.4,
/// the production database. A test that asserts a value which differs between the two reads this.
pub fn on_mysql() -> bool {
  std::env::var("TEST_DATABASE_URL").is_ok_and(|url| url.starts_with("mysql:"))
}

pub fn configure() -> ApplicationBuilder {
  // NOTE: in memory, not a file. With a file, `refresh_database` hands numbered copies of it from one test to the
  // next, and on SQLite the next test sometimes found the copy still locked by the previous one: "the SQLite
  // database is locked by another connection's write" while booting, in 4 or 5 tests of each CI run. An in-memory
  // database belongs to one test, which migrates it when it boots.
  let database_url = std::env::var("TEST_DATABASE_URL").unwrap_or_else(|_| "sqlite::memory:".to_owned());
  let connection = if on_mysql() { "mysql" } else { "sqlite" };

  crate::configure()
    .for_testing(env!("CARGO_MANIFEST_DIR"))
    .with_envs([
      ("APP_ENV", "testing"),
      ("APP_DEBUG", "true"),
      ("APP_URL", "http://localhost"),
      ("AUTO_LOGIN_DEV", "false"),
      ("BCRYPT_ROUNDS", "4"),
      ("BROADCAST_CONNECTION", "discard"),
      ("CACHE_STORE", "memory"),
      ("DB_TIME_PRECISION", "0"),
      ("FEATURE_STORE", "memory"),
      ("INERTIA_SSR", "false"),
      ("MAIL_MAILER", "log"),
      ("MCP_ENABLED", "true"),
      ("OTEL_SDK_DISABLED", "true"),
      ("QUEUE_CONNECTION", "sync"),
      ("SEARCH_ENGINE", "database"),
      ("SESSION_DRIVER", "memory"),
      ("SMS_SENDER", "log"),
      ("WORKFLOW_STORE", "memory"),
    ])
    .with_env("DB_CONNECTION", connection)
    .with_env("DATABASE_URL", database_url)
    .refresh_database()
}
