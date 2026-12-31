/// Uploaded bytes that cannot become a stored image: not one of the accepted
/// formats, not decodable, or too large to decode within the memory limit.
///
/// PORT NOTE: PHP `new UnprocessableImage('cannot be decoded: ..', previous: $e)` loses `previous` here. Its message
/// is already in the text, and both callers catch this error and read nothing from it.
#[derive(Debug, thiserror::Error)]
#[error("{message}")]
pub struct UnprocessableImage {
  pub message: String,
}

// PORT STATUS
//   source:     app/Support/Images/UnprocessableImage.php (9 lines)
//   confidence: high
//   todos:      0
//   notes:      throw is `Err(UnprocessableImage { message: "..".to_owned() }.into())`, catch is `e.is::<UnprocessableImage>()`; no status, so an uncaught one is a 500
//   review:     0 fixed, 0 rejected
