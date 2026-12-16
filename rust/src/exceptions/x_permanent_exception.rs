use crate::exceptions::x_api_exception::XApiException;

/// PORT NOTE: PHP `class XPermanentException extends XApiException {}`. The port has one `XApiException` struct, and
/// `kind` holds the PHP class name. This is the inherited constructor: PHP `new XPermanentException($message)` passes
/// `None` for the default `statusCode`.
pub fn new(message: impl Into<String>, status_code: Option<i64>) -> XApiException {
  XApiException {
    kind: "XPermanentException",
    ..XApiException::new(message, status_code)
  }
}

// PORT STATUS
//   source:     app/Exceptions/XPermanentException.php (5 lines)
//   confidence: high
//   todos:      0
//   notes:      a constructor for the one XApiException struct (kind "XPermanentException"); throw is `return Err(x_permanent_exception::new(message, None).into());`, a catch is `e.downcast_ref::<XApiException>().is_some_and(|x| x.instance_of("XPermanentException"))`; no caller of XApiException is compiled yet: `.into()` of an error without `Status` compiles in the pilot (place_moderation_service.rs:215) and `downcast_ref` in http/middleware/throttle.rs:197, with the same bounds (core/error.rs:238, 452)
//   review:     0 fixed, 1 rejected
