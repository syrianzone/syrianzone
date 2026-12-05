//! Domain refusal from the Government CVs services (`السير الذاتية للمسؤولين`).
//!
//! Transport-agnostic: HTTP controllers and the renderer of `app.rs` map `http_status()` onto a JSON error response
//! (`{message}`), while MCP tools catch it to return an agent-readable refusal.

use serde_json::{Map, Value};

use crate::exceptions::domain_action_exception::DomainActionException;

pub const NOT_FOUND: &str = "not_found";

pub const ALREADY_PUBLISHED: &str = "already_published";

pub const ALREADY_ARCHIVED: &str = "already_archived";

pub const SLOT_IN_USE: &str = "slot_in_use";

pub const SLUG_TAKEN: &str = "slug_taken";

pub const DATE_OUT_OF_ORDER: &str = "date_out_of_order";

pub const STALE: &str = "stale";

pub const INVALID_ACTION: &str = "invalid_action";

/// PHP defaults `what` to `"المسؤول"`: a caller that left it out passes `"المسؤول"`.
pub fn not_found(what: &str) -> DomainActionException {
  new(NOT_FOUND, format!("{what} غير موجود"), Map::new())
}

pub fn already_published() -> DomainActionException {
  new(ALREADY_PUBLISHED, "ملف المسؤول منشور مسبقاً", Map::new())
}

pub fn already_archived() -> DomainActionException {
  new(ALREADY_ARCHIVED, "ملف المسؤول مؤرشف مسبقاً", Map::new())
}

pub fn slot_in_use(count: i64) -> DomainActionException {
  new(
    SLOT_IN_USE,
    format!("لا يمكن حذف هذا المنصب لأنه مرتبط بـ {count} من فترات الخدمة"),
    [("count".to_owned(), Value::from(count))].into_iter().collect(),
  )
}

pub fn slug_taken(slug: &str) -> DomainActionException {
  new(
    SLUG_TAKEN,
    format!("المعرّف الرابطي ({slug}) مستخدم مسبقاً"),
    [("slug".to_owned(), Value::from(slug))].into_iter().collect(),
  )
}

pub fn date_out_of_order(started_at: &str, ended_at: &str) -> DomainActionException {
  new(
    DATE_OUT_OF_ORDER,
    format!("لا يمكن أن يسبق تاريخ انتهاء المنصب ({ended_at}) تاريخ بدايته ({started_at})"),
    [
      ("started_at".to_owned(), Value::from(started_at)),
      ("ended_at".to_owned(), Value::from(ended_at)),
    ]
    .into_iter()
    .collect(),
  )
}

pub fn stale_edit(version: i64) -> DomainActionException {
  new(
    STALE,
    "عدّل أحدٌ ملف المسؤول بعد أن فتحته، أعد تحميل الصفحة ثم طبّق تعديلك",
    [("version".to_owned(), Value::from(version))].into_iter().collect(),
  )
}

pub fn invalid_action(message: &str) -> DomainActionException {
  new(INVALID_ACTION, message, Map::new())
}

/// PORT NOTE: PHP reads `$this->kind`. The struct stores the status when it is built, so this takes the kind.
/// A caller with an exception in hand ports `$e->httpStatus()` as `e.http_status()` on the struct, not as this function.
pub fn http_status(kind: &str) -> u16 {
  match kind {
    NOT_FOUND => 404,
    ALREADY_PUBLISHED | ALREADY_ARCHIVED | SLOT_IN_USE | SLUG_TAKEN | STALE => 409,
    _ => 422,
  }
}

/// PORT NOTE: PHP `new self(..)`, with the base constructor. The one `DomainActionException` struct also holds the
/// class name, for a `catch (GovtCvActionException $e)`, and the status of `http_status()`.
fn new(kind: &'static str, message: impl Into<String>, context: Map<String, Value>) -> DomainActionException {
  DomainActionException::new("GovtCvActionException", kind, message, context, http_status(kind))
}

// PORT STATUS
//   source:     app/Exceptions/GovtCvActionException.php (94 lines)
//   confidence: high
//   todos:      0
//   notes:      a module of constructors for the one DomainActionException struct (class "GovtCvActionException"); PHP default `what = 'المسؤول'` is an explicit argument; int arguments are i64; throw is `return Err(govt_cv_action_exception::not_found("المسؤول").into());`; the status reaches the client through the DomainActionException renderer of app.rs (dont_report and render in with_errors); `http_status(kind)` stays pub: PHP `httpStatus()` is public, and a test that builds the struct by hand needs it for the status argument
//   review:     1 fixed, 2 rejected
