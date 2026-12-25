use laravel::config::Section;

/// A typed config section read from the environment. `Section` implements `Default` itself, do not derive it.
#[derive(Debug, Clone, Section)]
pub struct ProbeSettings {
  #[env("PROBE_REGION", default = "damascus")]
  pub region: String,

  #[env("PROBE_GREETING", default = "Marhaba")]
  pub greeting: String,

  #[env("PROBE_LIMIT", default = 25)]
  pub limit: u64,

  #[env("PROBE_ENABLED", default = true)]
  pub enabled: bool,

  #[env("PROBE_TOKEN")]
  pub token: Option<String>,

  #[env("PROBE_TAGS", separator = ",")]
  pub tags: Vec<String>,
}
