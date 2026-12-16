//! One answer for an admin write: what was written as `data`, the confirmation as `meta.message`.
//!
//! PORT NOTE: the PHP trait is a module of free functions (`php-to-rust.md`, `trait X` used by controllers). A handler
//! calls `answers_admin_writes::done(..)` in place of `$this->done(..)`.

use serde::Serialize;
use serde_json::json;

use crate::http::responses::envelope::Envelope;

/// PORT NOTE: Rust has no default arguments. PHP `$data = null` and `$status = 200` are written out at each call:
/// `$this->done('..')` is `done("..", Value::Null, 200)`, and `$this->done('..', $d)` is `done("..", d, 200)`.
pub fn done(message: &str, data: impl Serialize, status: u16) -> Envelope {
  Envelope::make(data).status(status).meta(json!({ "message": message }))
}

// PORT STATUS
//   source:     app/Http/Controllers/Concerns/AnswersAdminWrites.php (18 lines)
//   confidence: high
//   todos:      0
//   notes:      free function done(message, data, status) -> Envelope over the ported Envelope builder (make, status, meta); callers pass Value::Null and 200 for the PHP defaults and return the Envelope (it implements IntoResponse)
//   review:     0 fixed, 0 rejected
