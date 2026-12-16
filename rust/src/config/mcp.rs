use laravel::config::Section;

// PORT NOTE: the keys without an env variable are constants (mcp.md section 8) and also fields of the section
// (core.md section 11), so a caller of either form compiles.
pub const RATE_LIMITER: &str = "mcp";

// Redact these argument keys before they reach the audit table, at any
// depth. Arguments are stored as JSON, so an unredacted prompt or a
// freshly minted token pasted into a tool argument would otherwise be
// persisted in plaintext.
pub const AUDIT_REDACT: [&str; 8] = [
  "token",
  "plain_text_token",
  "plainTextToken",
  "password",
  "secret",
  "authorization",
  "api_key",
  "apiKey",
];

pub const TOOL_SEARCH_MAX_TOOL_CALLS: usize = 10;

pub const TOOL_SEARCH_MAX_OUTPUT_BYTES: usize = 65_536;

#[derive(Debug, Clone, Section)]
pub struct Mcp {
  // Master switch for the /mcp/* surface. When false, no MCP route is
  // registered at all and the endpoint 404s.
  //
  // PORT NOTE: PHP read `enabled` and `audit.enabled` by truthiness of the raw value, and these fields use the
  // framework bool parse (DECISIONS: keep the framework behavior). The inputs that differ: an empty value, `null`
  // and `empty` are unset here and give the default (PHP: false, so `MCP_AUDIT_ENABLED=` no longer turns the audit
  // off: write `false`), `off` and `no` are false (PHP: true), and any other word stops the start (PHP: true).
  #[env("MCP_ENABLED", default = false)]
  pub enabled: bool,

  // Named limiter applied to the /mcp/* routes.
  #[section(default = RATE_LIMITER.to_owned())]
  pub rate_limiter: String,

  // See the header of routes/ai.php before changing these.
  #[env("MCP_AUDIT_ENABLED", default = true)]
  pub audit_enabled: bool,

  #[section(default = AUDIT_REDACT.iter().map(|key| (*key).to_owned()).collect())]
  pub audit_redact: Vec<String>,

  // PORT NOTE: the three OAuth keys below are kept for parity with the PHP file. Nothing reads them (mcp.md
  // section 8).
  #[section(default = vec!["*".to_owned()])]
  pub redirect_domains: Vec<String>,

  pub custom_schemes: Vec<String>,

  pub authorization_server: Option<String>,

  #[section(default = TOOL_SEARCH_MAX_TOOL_CALLS)]
  pub tool_search_max_tool_calls: usize,

  #[section(default = TOOL_SEARCH_MAX_OUTPUT_BYTES)]
  pub tool_search_max_output_bytes: usize,
}

// PORT STATUS
//   source:     config/mcp.php (84 lines)
//   confidence: high
//   todos:      0
//   notes:      section Mcp plus the constants RATE_LIMITER, AUDIT_REDACT, TOOL_SEARCH_*; the bool fields keep the framework parse; `#[section(default = <expression>)]` is from the macro source, not verified.md
//   review:     2 fixed, 0 rejected
