/// A drawn card on disk, and whether it is the card's final drawing.
#[derive(Debug, Clone)]
pub struct StoredCard {
  pub file: String,
  pub complete: bool,
}

// PORT STATUS
//   source:     app/Support/Seo/Og/StoredCard.php (12 lines)
//   confidence: high
//   todos:      0
//   notes:      file is a String as in PHP; the unit of og/card_cache.rs may want a PathBuf
//   review:     0 fixed, 0 rejected
