use serde_json::{Map, Value};

/// Base type for transport-agnostic domain refusal exceptions.
///
/// Services return it when an operation is refused by a business rule (e.g. a draft is no longer pending, a record
/// does not exist, or a user cannot ban themselves). The renderer of core.md section 3 (`app.rs`) maps `status` to a
/// standardized JSON error response (`{"message": "..."}`), while MCP tools catch the error to report an
/// agent-readable refusal.
///
/// PORT NOTE: PHP has an abstract class with 10 subclasses. DECISIONS.md makes it one struct: `class` holds the PHP
/// subclass name for a subclass catch, and the constructor of a subclass module computes `status` from the kind,
/// which is the body of its PHP `httpStatus()`. No `Status` derive: the one renderer sets the status.
///
/// TODO(port): `app.rs` (coordinator file) has no `errors.dont_report::<DomainActionException>()` and no
/// `errors.render(..)` block of core.md section 3 yet. Until it has them, every refusal is a reported 500, with the
/// body `Server Error` in production. PHP answered `{"message"}` with `httpStatus()` and did not report it.
#[derive(Debug, thiserror::Error)]
#[error("{message}")]
pub struct DomainActionException {
  pub class: &'static str,
  pub kind: &'static str,
  pub message: String,
  pub context: Map<String, Value>,
  pub status: u16,
}

impl DomainActionException {
  pub fn new(class: &'static str, kind: &'static str, message: impl Into<String>, context: Map<String, Value>, status: u16) -> Self {
    Self {
      class,
      kind,
      message: message.into(),
      context,
      status,
    }
  }

  /// HTTP status code for this domain refusal.
  pub fn http_status(&self) -> u16 {
    self.status
  }
}

// PORT STATUS
//   source:     app/Exceptions/DomainActionException.php (34 lines)
//   confidence: high
//   todos:      1
//   notes:      one struct for the base and its 10 subclasses; a subclass module (other units) passes class, kind, message, context (Map::new() for the PHP default) and the status of its httpStatus() match to new(); needs the dont_report and render block of core.md section 3 in app.rs, without it every refusal is a reported 500; `.into()` and `downcast_ref` of a type without `Status` come from core/error.rs:227, 238, 452, not from verified.md
//   review:     3 fixed, 1 rejected
