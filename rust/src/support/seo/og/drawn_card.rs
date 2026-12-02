/// The result of drawing a card.
///
/// `complete` is false when a photograph the card should show could not be
/// loaded and the card was drawn without it. Such a drawing is good enough to
/// serve, but must not be kept as the card's final version.
///
/// PORT NOTE: PHP defaults `complete` to true. A caller that leaves it out writes `complete: true`.
#[derive(Debug, Clone)]
pub struct DrawnCard {
  pub bytes: Vec<u8>,
  pub complete: bool,
}

// PORT STATUS
//   source:     app/Support/Seo/Og/DrawnCard.php (18 lines)
//   confidence: high
//   todos:      0
//   notes:      bytes is Vec<u8> (PHP string of image bytes); no Default, callers name both fields
//   review:     0 fixed, 0 rejected
