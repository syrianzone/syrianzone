use laravel::config::{Env, Section};

// PORT NOTE: spatie/laravel-backup is not ported. `backup:run` and `backup:clean` are hand-written (DECISIONS,
// Services) and read this section. A key whose value is a PHP class has no field. Each one is named in place.
#[derive(Clone, Section)]
pub struct Backup {
  #[env("APP_NAME", default = "syrianzone")]
  pub backup_name: String,

  pub backup_source_files_include: Vec<String>,

  pub backup_source_files_exclude: Vec<String>,

  #[section(default = false)]
  pub backup_source_files_follow_links: bool,

  #[section(default = false)]
  pub backup_source_files_ignore_unreadable_directories: bool,

  pub backup_source_files_relative_path: Option<String>,

  #[env(with = backup_source_databases)]
  pub backup_source_databases: Vec<String>,

  // PORT NOTE: `backup.database_dump_compressor` is GzipCompressor::class. The command runs gzip.

  // ZipArchive::CM_DEFAULT
  #[section(default = -1)]
  pub backup_destination_compression_method: i64,

  #[section(default = 9)]
  pub backup_destination_compression_level: i64,

  #[section(default = "")]
  pub backup_destination_filename_prefix: String,

  // r2-backups only when the bucket is configured, so local/dev backups still work
  #[env(with = backup_destination_disks)]
  pub backup_destination_disks: Vec<String>,

  // PORT NOTE: PHP held the absolute storage_path('app/backup-temp'). A section is built before the application
  // context exists, so this is the path under storage: read it with `config.app.storage_path(..)`.
  #[section(default = "app/backup-temp")]
  pub backup_temporary_directory: String,

  #[env("BACKUP_ARCHIVE_PASSWORD")]
  pub backup_password: Option<String>,

  #[section(default = "default")]
  pub backup_encryption: String,

  #[section(default = 1)]
  pub backup_tries: i64,

  #[section(default = 0)]
  pub backup_retry_delay: i64,

  // no webhook configured = no channels: an empty webhook_url makes guzzle
  // throw on every backup, which pollutes sentry every 6h for nothing
  #[env(with = notification_channels)]
  pub notifications_notifications_backup_has_failed_notification: Vec<String>,

  #[env(with = notification_channels)]
  pub notifications_notifications_backup_was_successful_notification: Vec<String>,

  #[env(with = notification_channels)]
  pub notifications_notifications_cleanup_has_failed_notification: Vec<String>,

  #[env(with = notification_channels)]
  pub notifications_notifications_cleanup_was_successful_notification: Vec<String>,

  // PORT NOTE: `notifications.notifiable` is Notifiable::class.
  #[section(default = "backup@syrian.zone")]
  pub notifications_mail_to: String,

  #[section(default = "noreply@syrian.zone")]
  pub notifications_mail_from_address: String,

  #[section(default = "Backup")]
  pub notifications_mail_from_name: String,

  #[section(default = "")]
  pub notifications_slack_webhook_url: String,

  pub notifications_slack_channel: Option<String>,

  pub notifications_slack_username: Option<String>,

  pub notifications_slack_icon: Option<String>,

  #[env("DISCORD_BACKUP_WEBHOOK", default = "")]
  pub notifications_discord_webhook_url: String,

  #[section(default = "SyrianZone Backup")]
  pub notifications_discord_username: String,

  #[section(default = "")]
  pub notifications_discord_avatar_url: String,

  #[env(with = monitor_backups)]
  pub monitor_backups: Vec<MonitorBackup>,

  // PORT NOTE: `cleanup.strategy` is DefaultStrategy::class. The numbers below are its rules.
  #[section(default = 7)]
  pub cleanup_default_strategy_keep_all_backups_for_days: i64,

  #[section(default = 16)]
  pub cleanup_default_strategy_keep_daily_backups_for_days: i64,

  #[section(default = 8)]
  pub cleanup_default_strategy_keep_weekly_backups_for_weeks: i64,

  #[section(default = 4)]
  pub cleanup_default_strategy_keep_monthly_backups_for_months: i64,

  #[section(default = 2)]
  pub cleanup_default_strategy_keep_yearly_backups_for_years: i64,

  #[section(default = 50000)]
  pub cleanup_default_strategy_delete_oldest_backups_when_using_more_megabytes_than: i64,

  #[section(default = 1)]
  pub cleanup_tries: i64,

  #[section(default = 0)]
  pub cleanup_retry_delay: i64,
}

/// One entry of `monitor_backups`. The two health checks are keyed by class in PHP.
#[derive(Debug, Clone)]
pub struct MonitorBackup {
  pub name: String,
  pub disks: Vec<String>,
  pub health_checks_maximum_age_in_days: i64,
  pub health_checks_maximum_storage_in_megabytes: i64,
}

// PORT NOTE: `Debug` is written by hand and prints no field: `backup_password` and the Discord webhook are secrets,
// and the framework's own sections redact theirs.
impl std::fmt::Debug for Backup {
  fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
    f.debug_struct("Backup").finish_non_exhaustive()
  }
}

// PHP truthiness of `env(..)`: unset, empty, `null`, `false`, `(false)` and `0` are falsy.
fn env_truthy(env: &Env, key: &str) -> bool {
  env
    .get::<String>(key)
    .is_some_and(|value| !matches!(value.to_ascii_lowercase().as_str(), "false" | "(false)" | "0"))
}

// TODO(port): the PHP default 'pgsql' is kept as written, but it names no connection of the Rust app. The framework
// default connection is `postgres` (core/config/database.rs), production is MySQL, and `backup:run` is a hand-written
// mysqldump (DECISIONS, Services). The unit of console/commands/backup.rs decides if it reads this field at all.
fn backup_source_databases(env: &Env) -> Option<Vec<String>> {
  Some(vec![env.get::<String>("DB_CONNECTION").unwrap_or_else(|| "pgsql".to_owned())])
}

fn backup_destination_disks(env: &Env) -> Option<Vec<String>> {
  let mut disks = vec!["backups".to_owned()];
  if env_truthy(env, "R2_BACKUP_BUCKET") {
    disks.push("r2-backups".to_owned());
  }

  Some(disks)
}

fn notification_channels(env: &Env) -> Option<Vec<String>> {
  Some(if env_truthy(env, "DISCORD_BACKUP_WEBHOOK") {
    vec!["discord".to_owned()]
  } else {
    Vec::new()
  })
}

fn monitor_backups(env: &Env) -> Option<Vec<MonitorBackup>> {
  Some(vec![MonitorBackup {
    name: env.get::<String>("APP_NAME").unwrap_or_else(|| "syrianzone".to_owned()),
    disks: vec!["backups".to_owned()],
    health_checks_maximum_age_in_days: 1,
    health_checks_maximum_storage_in_megabytes: 50000,
  }])
}

// PORT STATUS
//   source:     config/backup.php (71 lines)
//   confidence: medium
//   todos:      1
//   notes:      section Backup, nested keys joined with _; class-valued keys have no field; temporary_directory is relative to storage; Debug is by hand and prints no field; `with` on a non-Option field is from the macro source, not verified.md
//   review:     2 fixed, 0 rejected
