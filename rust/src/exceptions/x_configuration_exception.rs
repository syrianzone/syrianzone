use crate::exceptions::x_api_exception::XApiException;

/// PORT NOTE: PHP `class XConfigurationException extends XPermanentException {}`. The port has one `XApiException`
/// struct, and `kind` holds the PHP class name. This is the inherited constructor: PHP
/// `new XConfigurationException($message)` passes `None` for the default `statusCode`. `XApiException::instance_of`
/// holds the parent link: this kind also answers `true` for "XPermanentException".
pub fn new(message: impl Into<String>, status_code: Option<i64>) -> XApiException {
  XApiException {
    kind: "XConfigurationException",
    ..XApiException::new(message, status_code)
  }
}

// PORT STATUS
//   source:     app/Exceptions/XConfigurationException.php (5 lines)
//   confidence: high
//   todos:      0
//   notes:      a constructor for the one XApiException struct (kind "XConfigurationException"); throw is `return Err(x_configuration_exception::new(message, None).into());`, a catch is `e.downcast_ref::<XApiException>().is_some_and(|x| x.instance_of("XConfigurationException"))`, and a catch of XPermanentException matches it too, so a caller with both catches (app/Jobs/PostTierlistChangeToX.php:99, 108) tests "XConfigurationException" first, as PHP does; no caller of XApiException is compiled yet (services/x_api_client.rs and jobs/post_tierlist_change_to_x.rs do not exist): `.into()` of an error without `Status` compiles in the pilot (place_moderation_service.rs:215) and `downcast_ref` in http/middleware/throttle.rs:197, with the same bounds (core/error.rs:238, 452)
//   review:     1 fixed, 0 rejected
