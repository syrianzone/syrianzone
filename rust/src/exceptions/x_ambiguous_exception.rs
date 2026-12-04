use crate::exceptions::x_api_exception::XApiException;

/// PORT NOTE: PHP `class XAmbiguousException extends XApiException {}`. The port has one `XApiException` struct, and
/// `kind` holds the PHP class name. This is the inherited constructor: PHP `new XAmbiguousException($message)` passes
/// `None` for the default `statusCode`.
pub fn new(message: impl Into<String>, status_code: Option<i64>) -> XApiException {
  XApiException {
    kind: "XAmbiguousException",
    ..XApiException::new(message, status_code)
  }
}

// PORT STATUS
//   source:     app/Exceptions/XAmbiguousException.php (5 lines)
//   confidence: high
//   todos:      0
//   notes:      a constructor for the one XApiException struct (kind "XAmbiguousException"); throw is `return Err(x_ambiguous_exception::new(message, None).into());`, a catch is `e.downcast_ref::<XApiException>().is_some_and(|x| x.instance_of("XAmbiguousException"))`
//   review:     0 fixed, 0 rejected
