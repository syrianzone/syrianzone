//! Domain refusal from the promises services. Transport-agnostic: controllers map `http_status()` onto a response
//! code (the renderer of `app.rs` renders it as `{message}`), and an MCP tool can map it onto an error result.

use serde_json::{Map, Value};

use crate::exceptions::domain_action_exception::DomainActionException;

pub const NOT_FOUND: &str = "not_found";

pub const NOT_PENDING: &str = "not_pending";

pub const NOT_PUBLISHED: &str = "not_published";

pub const ALREADY_PUBLISHED: &str = "already_published";

pub const SOURCE_REQUIRED: &str = "source_required";

pub const DATE_OUT_OF_ORDER: &str = "date_out_of_order";

pub const LOG_IS_PERMANENT: &str = "log_is_permanent";

pub const ONLY_LATEST_STATUS: &str = "only_latest_status";

pub const VOTING_CLOSED: &str = "voting_closed";

pub const MISSING_VOTER: &str = "missing_voter";

pub const SPEAKER_NOT_APPROVED: &str = "speaker_not_approved";

pub const SPEAKER_IN_USE: &str = "speaker_in_use";

pub const SECTOR_IN_USE: &str = "sector_in_use";

pub const BAD_SPEAKER_REF: &str = "bad_speaker_ref";

pub const BAD_RESTATEMENT: &str = "bad_restatement";

pub const BANNED: &str = "banned";

pub const STALE: &str = "stale";

pub const DEADLINE_NEEDS_RULING: &str = "deadline_needs_ruling";

/// PHP defaults `what` to `"الوعد"`: a caller that left it out passes `"الوعد"`.
pub fn not_found(what: &str) -> DomainActionException {
  new(NOT_FOUND, format!("{what} غير موجود"), Map::new())
}

pub fn not_pending(status: &str) -> DomainActionException {
  new(
    NOT_PENDING,
    "تمت مراجعة هذا العنصر مسبقاً",
    [("status".to_owned(), Value::from(status))].into_iter().collect(),
  )
}

pub fn already_published() -> DomainActionException {
  new(ALREADY_PUBLISHED, "الوعد منشور مسبقاً", Map::new())
}

pub fn not_published() -> DomainActionException {
  new(NOT_PUBLISHED, "الوعد غير منشور", Map::new())
}

pub fn source_required() -> DomainActionException {
  new(SOURCE_REQUIRED, "يجب إرفاق رابط مصدر لهذا التحديث", Map::new())
}

pub fn promise_needs_source() -> DomainActionException {
  new(SOURCE_REQUIRED, "لا يمكن نشر وعد بلا مصدر واحد على الأقل", Map::new())
}

pub fn date_out_of_order(earliest: &str) -> DomainActionException {
  new(
    DATE_OUT_OF_ORDER,
    format!("لا يمكن أن يسبق تاريخ الحالة الجديدة {earliest}: سجل الوعد يُقرأ بترتيب التواريخ"),
    [("earliest".to_owned(), Value::from(earliest))].into_iter().collect(),
  )
}

pub fn statement_after_log(first_entry: &str) -> DomainActionException {
  new(
    DATE_OUT_OF_ORDER,
    format!("لا يمكن أن يأتي تاريخ التصريح بعد أول بند في سجل الوعد ({first_entry})"),
    [("first_entry".to_owned(), Value::from(first_entry))].into_iter().collect(),
  )
}

pub fn same_status() -> DomainActionException {
  new(NOT_PENDING, "هذه هي الحالة الحالية للوعد", Map::new())
}

pub fn log_is_permanent() -> DomainActionException {
  new(
    LOG_IS_PERMANENT,
    "لا يمكن حذف تغيير الحالة من سجل وعد نُشر سابقاً، أضف تغييراً جديداً لتصحيحه",
    Map::new(),
  )
}

pub fn only_latest_status() -> DomainActionException {
  new(ONLY_LATEST_STATUS, "يمكن التراجع عن آخر تغيير للحالة فقط", Map::new())
}

pub fn voting_closed() -> DomainActionException {
  new(VOTING_CLOSED, "أُغلق التصويت على هذا الوعد بعد حسمه", Map::new())
}

pub fn missing_voter() -> DomainActionException {
  new(MISSING_VOTER, "تعذّر تسجيل التصويت، أعد تحميل الصفحة وحاول مجدداً", Map::new())
}

pub fn speaker_not_approved() -> DomainActionException {
  new(SPEAKER_NOT_APPROVED, "صاحب التصريح غير معتمد، اعتمده أولاً أو اختر شخصاً معتمداً", Map::new())
}

pub fn speaker_in_use(count: i64) -> DomainActionException {
  new(
    SPEAKER_IN_USE,
    format!("لا يمكن حذف هذا الشخص لأنه مرتبط بـ {count} من الوعود"),
    [("count".to_owned(), Value::from(count))].into_iter().collect(),
  )
}

pub fn speaker_has_published_promises() -> DomainActionException {
  new(SPEAKER_IN_USE, "لا يمكن رفض هذا الشخص لأن له وعوداً منشورة", Map::new())
}

pub fn sector_in_use(count: i64) -> DomainActionException {
  new(
    SECTOR_IN_USE,
    format!("لا يمكن حذف هذا القطاع لأنه مستخدم في {count} من الوعود"),
    [("count".to_owned(), Value::from(count))].into_iter().collect(),
  )
}

pub fn bad_speaker_ref() -> DomainActionException {
  new(BAD_SPEAKER_REF, "تعذّر العثور على الشخص المختار", Map::new())
}

pub fn bad_restatement() -> DomainActionException {
  new(BAD_RESTATEMENT, "لا يمكن ربط الوعد بهذا الوعد السابق", Map::new())
}

pub fn banned() -> DomainActionException {
  new(BANNED, "حسابك موقوف عن المشاركة", Map::new())
}

pub fn stale_edit(version: i64) -> DomainActionException {
  new(
    STALE,
    "عدّل أحدٌ الوعد بعد أن فتحته، أعد تحميل الصفحة ثم طبّق تعديلك",
    [("version".to_owned(), Value::from(version))].into_iter().collect(),
  )
}

/// The deadline decides when a public promise shows as overdue, so moving it is a ruling: it goes through the
/// sourced, logged reschedule.
pub fn deadline_needs_ruling() -> DomainActionException {
  new(
    DEADLINE_NEEDS_RULING,
    "لا يمكن تغيير موعد وعد نُشر سابقاً من نموذج التعديل، استخدم «تأجيل الموعد» مع ذكر المصدر (يتطلب صلاحية الحكم على الوعود)",
    Map::new(),
  )
}

/// PORT NOTE: PHP reads `$this->kind`. The struct stores the status when it is built, so this takes the kind.
/// A caller with an exception in hand ports `$e->httpStatus()` as `e.http_status()` on the struct, not as this function.
pub fn http_status(kind: &str) -> u16 {
  match kind {
    NOT_FOUND => 404,
    NOT_PENDING | NOT_PUBLISHED | ALREADY_PUBLISHED | VOTING_CLOSED | LOG_IS_PERMANENT | ONLY_LATEST_STATUS | STALE => 409,
    BANNED | DEADLINE_NEEDS_RULING => 403,
    _ => 422,
  }
}

/// PORT NOTE: PHP `new self(..)`, with the base constructor. The one `DomainActionException` struct also holds the
/// class name, for a `catch (PromiseActionException $e)`, and the status of `http_status()`.
fn new(kind: &'static str, message: impl Into<String>, context: Map<String, Value>) -> DomainActionException {
  DomainActionException::new("PromiseActionException", kind, message, context, http_status(kind))
}

// PORT STATUS
//   source:     app/Exceptions/Promises/PromiseActionException.php (192 lines)
//   confidence: high
//   todos:      0
//   notes:      a module of constructors for the one DomainActionException struct (class "PromiseActionException"); PHP default `what = 'الوعد'` is an explicit argument; int arguments are i64; throw is `return Err(promise_action_exception::not_found("الوعد").into());`; the status reaches the client through the DomainActionException renderer of app.rs (dont_report and render in with_errors)
//   review:     1 fixed, 1 rejected
