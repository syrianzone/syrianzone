//! Domain refusal from the places moderation layer.
//!
//! Deliberately transport-agnostic: the HTTP controller maps `status` onto a response code, the MCP tool maps it onto
//! an error response. Neither knows about the other, and a third caller would not have to care either.

use serde_json::{Map, Value};

use crate::exceptions::domain_action_exception::DomainActionException;

pub const NOT_PENDING: &str = "not_pending";

pub const NOT_FOUND: &str = "not_found";

pub const NOT_APPROVED: &str = "not_approved";

pub const PHOTO_LIMIT: &str = "photo_limit";

pub const LAST_PHOTO: &str = "last_photo";

pub const PHOTO_FILE_MISSING: &str = "photo_file_missing";

pub const MERGE_SAME_PLACE: &str = "merge_same_place";

pub const ALREADY_MERGED: &str = "already_merged";

pub const MERGED: &str = "merged";

pub const MERGE_REQUIRES_APPROVED: &str = "merge_requires_approved";

pub const INVALID_MERGE_OPTION: &str = "invalid_merge_option";

pub fn not_pending(status: &str) -> DomainActionException {
  // Wording is pinned by the dashboard's contract (PlacesAdminTest asserts on it verbatim). Agents get the "only
  // pending can be moderated" hint from the MCP tool layer instead of from here.
  new(
    NOT_PENDING,
    format!("Place is already {status}"),
    [("status".to_owned(), Value::from(status))].into_iter().collect(),
  )
}

pub fn not_approved(status: &str) -> DomainActionException {
  new(
    NOT_APPROVED,
    format!("Place is {status}, only approved places can be unpublished"),
    [("status".to_owned(), Value::from(status))].into_iter().collect(),
  )
}

/// PORT NOTE: PHP takes `int|string`. The parameter is generic so that `id` keeps its JSON type in `context`.
pub fn not_found(id: impl std::fmt::Display + Into<Value>) -> DomainActionException {
  let message = format!("No place exists with id {id}.");

  new(NOT_FOUND, message, [("id".to_owned(), id.into())].into_iter().collect())
}

pub fn photo_limit(limit: i64) -> DomainActionException {
  new(
    PHOTO_LIMIT,
    format!("لا يمكن إضافة أكثر من {limit} صور"),
    [("limit".to_owned(), Value::from(limit))].into_iter().collect(),
  )
}

pub fn last_photo() -> DomainActionException {
  new(LAST_PHOTO, "لا يمكن حذف الصورة الأخيرة", Map::new())
}

/// A photo whose file is gone from disk. The dashboard and the agent surface follow it with what to do next; the
/// owner endpoint has never included that sentence, and both wordings are pinned by their tests. PHP defaults
/// `with_recovery_hint` to `true`.
pub fn photo_file_missing(with_recovery_hint: bool) -> DomainActionException {
  new(
    PHOTO_FILE_MISSING,
    if with_recovery_hint {
      "ملف الصورة مفقود على الخادم، استخدم إعادة الرفع"
    } else {
      "ملف الصورة مفقود على الخادم"
    },
    Map::new(),
  )
}

pub fn cannot_merge_same_place(id: i64) -> DomainActionException {
  new(
    MERGE_SAME_PLACE,
    format!("Cannot merge place {id} into itself: source_id and target_id must be different."),
    [("id".to_owned(), Value::from(id))].into_iter().collect(),
  )
}

pub fn already_merged(source_id: i64, merged_into_id: i64) -> DomainActionException {
  new(
    ALREADY_MERGED,
    format!("Place {source_id} has already been merged into place {merged_into_id}."),
    [
      ("source_id".to_owned(), Value::from(source_id)),
      ("merged_into_id".to_owned(), Value::from(merged_into_id)),
    ]
    .into_iter()
    .collect(),
  )
}

/// A change that would reopen a place already merged into another one.
pub fn merged() -> DomainActionException {
  new(MERGED, "تم دمج هذا المكان مع مكان آخر ولا يمكن تعديله", Map::new())
}

pub fn merge_requires_approved(role: &str, id: i64, status: &str) -> DomainActionException {
  new(
    MERGE_REQUIRES_APPROVED,
    format!("Merge {role} place {id} has status '{status}'; both source and target must be approved."),
    [
      ("role".to_owned(), Value::from(role)),
      ("id".to_owned(), Value::from(id)),
      ("status".to_owned(), Value::from(status)),
    ]
    .into_iter()
    .collect(),
  )
}

pub fn invalid_merge_option(field: &str, value: &str) -> DomainActionException {
  new(
    INVALID_MERGE_OPTION,
    format!("Invalid {field} option '{value}'."),
    [("field".to_owned(), Value::from(field)), ("value".to_owned(), Value::from(value))]
      .into_iter()
      .collect(),
  )
}

/// HTTP status the web admin has always returned for this refusal. Kept here so the HTTP mapping is a lookup rather
/// than a scattered if-chain.
///
/// PORT NOTE: PHP reads `$this->kind`. The struct stores the status when it is built, so this takes the kind.
pub fn http_status(kind: &str) -> u16 {
  match kind {
    NOT_FOUND => 404,
    NOT_PENDING | NOT_APPROVED => 400,
    ALREADY_MERGED | MERGED => 409,
    _ => 422,
  }
}

/// PORT NOTE: PHP `new self(..)`, with the base constructor. The one `DomainActionException` struct also holds the
/// class name, for a `catch (PlaceActionException $e)`, and the status of `http_status()`.
fn new(kind: &'static str, message: impl Into<String>, context: Map<String, Value>) -> DomainActionException {
  DomainActionException::new("PlaceActionException", kind, message, context, http_status(kind))
}

// PORT STATUS
//   source:     app/Exceptions/Places/PlaceActionException.php (160 lines)
//   confidence: high
//   todos:      0
//   notes:      a module of constructors for the one DomainActionException struct (class "PlaceActionException"); not_found is generic over Display + Into<Value> for the PHP int|string, every caller passes an i64 by value (place_moderation_service.rs:215, 377 and place_merge_service.rs:144, 147, 237, both in the pilot that is green in CI); PHP default `withRecoveryHint = true` is an explicit argument
//   review:     0 fixed, 2 rejected
