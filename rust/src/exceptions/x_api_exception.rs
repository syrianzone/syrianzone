/// PORT NOTE: PHP has this class and 4 subclasses (`XPermanentException`, `XTransientException`,
/// `XAmbiguousException`, and `XConfigurationException extends XPermanentException`). The port has one struct:
/// `kind` holds the PHP class name, a subclass file holds its constructor, and `instance_of` is the PHP `catch` test.
#[derive(Debug, thiserror::Error)]
#[error("{message}")]
pub struct XApiException {
  pub kind: &'static str,
  pub message: String,
  pub status_code: Option<i64>,
}

impl XApiException {
  pub fn new(message: impl Into<String>, status_code: Option<i64>) -> Self {
    Self {
      kind: "XApiException",
      message: message.into(),
      status_code,
    }
  }

  /// PORT NOTE: no PHP source. It is `$e instanceof <class>` for the class hierarchy that the struct flattens. The
  /// hierarchy is written by hand here: a new PHP subclass with children needs an arm, and a name that is not one of
  /// the 5 classes gives `false` without a compile error.
  pub fn instance_of(&self, class: &str) -> bool {
    match class {
      "XApiException" => true,
      "XPermanentException" => matches!(self.kind, "XPermanentException" | "XConfigurationException"),
      _ => self.kind == class,
    }
  }

  pub fn diagnostic_message(&self) -> String {
    format!(
      "{}{}",
      self.message,
      match self.status_code {
        None => String::new(),
        Some(status_code) => format!(" (HTTP {status_code})"),
      }
    )
  }
}

// PORT STATUS
//   source:     app/Exceptions/XApiException.php (18 lines)
//   confidence: high
//   todos:      0
//   notes:      the 4 subclass files are units of wave 1 and do not exist yet; a subclass constructor is `XApiException { kind: "XTransientException", ..XApiException::new(message, status_code) }`; a subclass catch is `e.downcast_ref::<XApiException>().is_some_and(|x| x.instance_of("XPermanentException"))` (core/error.rs:238, not in verified.md)
//   review:     2 fixed, 0 rejected
