use laravel::config::Section;

#[derive(Debug, Clone, Section)]
pub struct Security {
  // Content-Security-Policy (report-only)
  //
  // The policy is shipped report-only first: the browser gathers violations
  // but nothing is blocked, so it can be observed against real traffic before
  // it is ever enforced. Set CSP_REPORT_ONLY=false and the header is not sent
  // at all. That is the kill switch, and it needs no code deploy.
  //
  // See crate::http::middleware::security_headers for the directives themselves.
  //
  // PORT NOTE: PHP cast `(bool) env(..)`, and both fields use the framework bool parse (DECISIONS: keep the framework
  // behavior). The inputs that differ: an empty value, `null` and `empty` are unset here and give the default (PHP:
  // false, so `CSP_REPORT_ONLY=` no longer turns the header off: write `false`), `off` and `no` are false (PHP:
  // true), and any other word stops the start (PHP: true).
  #[env("CSP_ENFORCE", default = false)]
  pub csp_enforce: bool,

  #[env("CSP_REPORT_ONLY", default = true)]
  pub csp_report_only: bool,

  // CSP report endpoint
  //
  // Optional. When set, `report-uri <value>` is appended to the policy so the
  // browser posts violations there. Empty = no reporting, which is fine: the
  // report-only header still shows violations in the visitor's DevTools.
  #[env("CSP_REPORT_URI")]
  pub csp_report_uri: Option<String>,
}

// PORT STATUS
//   source:     config/security.php (36 lines)
//   confidence: high
//   todos:      0
//   notes:      section Security; the bool fields keep the framework parse; tests that set these keys build an application with with_envs
//   review:     2 fixed, 0 rejected
