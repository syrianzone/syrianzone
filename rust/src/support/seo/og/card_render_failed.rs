/// The renderer could not draw a card; the caller serves the fallback card.
///
/// PORT NOTE: `previous` is the PHP `previous:` argument. `OgCardController::draw` reports this error
/// (OgCardController.php:83), and the report logs the cause chain, so the wrapped error of
/// NodeCardRenderer.php:47 (a timeout, a missing Node binary) must stay as the source. The direct throws pass `None`.
#[derive(Debug, thiserror::Error)]
#[error("{message}")]
pub struct CardRenderFailed {
  pub message: String,
  #[source]
  pub previous: Option<Box<dyn std::error::Error + Send + Sync>>,
}

// PORT STATUS
//   source:     app/Support/Seo/Og/CardRenderFailed.php (8 lines)
//   confidence: medium
//   todos:      0
//   notes:      throw is `Err(CardRenderFailed { message: "..".to_owned(), previous: None }.into())`, the wrap of a caught laravel::Error is `previous: Some(error.into())` (core/error.rs:465), catch is `e.is::<CardRenderFailed>()`; `#[source]` on an Option<Box<dyn Error + Send + Sync>> is not in verified.md, CI has not compiled it yet
//   review:     2 fixed, 0 rejected
