/// PHP `class InvalidTokenAbilities extends RuntimeException`. No status, so an uncaught one is a 500
/// (laravel-rust-core error.rs:201). `ApiTokenAdminController` catches it and answers 422 with the message.
#[derive(Debug, thiserror::Error)]
#[error("{message}")]
pub struct InvalidTokenAbilities {
  pub message: String,
}

// PORT STATUS
//   source:     app/Support/Agents/InvalidTokenAbilities.php (7 lines)
//   confidence: high
//   todos:      0
//   notes:      throw is `Err(InvalidTokenAbilities { message: "..".to_owned() }.into())`, catch is `e.downcast_ref::<InvalidTokenAbilities>()`; for a type without Status both come from core/error.rs:452 and :238 and the 500 from :201, not from verified.md (6.5 shows only types that derive Status), so the first caller's compile and test confirm them
//   review:     1 fixed, 0 rejected
