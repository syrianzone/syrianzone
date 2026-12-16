use serde_json::Value;

use crate::support::php;
use crate::support::seo::og::static_cards;

/// The share card of one record: what to draw, and the address it is served at.
///
/// `model` is the description the renderer draws (see scripts/og/lib/cards.mjs).
/// Images in it are still plain URLs here; they are fetched when the card is
/// actually drawn, so building a RecordCard for a page view costs no I/O.
///
/// PORT NOTE: no `Default`. PHP defaults `format` to 'png': a caller that leaves it out writes
/// `format: "png".to_owned()`.
#[derive(Debug, Clone)]
pub struct RecordCard {
  pub r#type: String,
  pub key: String,
  /// PORT NOTE: PHP `array<string, mixed>` is a `serde_json::Value` object, so a caller passes a `json!({ .. })`
  /// literal with the keys in the PHP order. `version()` hashes its bytes, and the hash is the `?v=` of the card URL.
  /// `php::json_encode` prints every `Value::Object` as an object, also an empty one (`{}`), where PHP printed an
  /// empty array as `[]`: an empty PHP array inside the model is `json!([])`, never an empty map.
  pub model: Value,
  /// 'png' or 'jpg': photographs are served as JPEG to stay small
  pub format: String,
}

impl RecordCard {
  /// Changes whenever the card would look different: any field of the record
  /// shown on it, or the templates and artwork every card is drawn from.
  pub fn version(&self) -> String {
    let model = php::json_encode(&self.model, php::JsonFlags::UNESCAPED_UNICODE | php::JsonFlags::UNESCAPED_SLASHES);
    let hash = php::sha1_hex(format!("{model}|{}", static_cards::recipe()));

    php::substr(&hash, 0, Some(10)).to_owned()
  }

  /// Site-relative, versioned URL of the card.
  pub fn url(&self) -> String {
    format!("/og/r/{}/{}.{}?v={}", self.r#type, self.key, self.format, self.version())
  }
}

// PORT STATUS
//   source:     app/Support/Seo/Og/RecordCard.php (41 lines)
//   confidence: high
//   todos:      0
//   notes:      plain struct, callers name all four fields (format "png" is the PHP default); field `type` is r#type; model is a serde_json::Value hashed with php::json_encode (UNESCAPED_UNICODE | UNESCAPED_SLASHES), so its floats print the PHP way; the callers (the card resolvers of waves 6 to 8) must build the model so php::json_encode prints it as PHP printed the array: an empty PHP array is json!([]), not an empty map (PORT NOTE on model); static_cards::recipe() needs an application context on its first call
//   review:     1 fixed, 0 rejected
