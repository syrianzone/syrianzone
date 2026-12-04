use laravel::console::{Console, command};

use crate::models::answer_social_post::AnswerSocialPost;
use crate::support::php;

/// Show the recorded answer card posts, newest first
#[command("answers:card-status")]
pub async fn handle(
  /// show only this answer
  answer_id: Option<String>,
  console: &mut Console,
) -> laravel::Result<u8> {
  let mut query = AnswerSocialPost::query().latest(AnswerSocialPost::created_at);
  if let Some(answer_id) = answer_id.filter(|answer_id| php::truthy_str(answer_id)) {
    query = query.filter(AnswerSocialPost::answer_id.eq(answer_id));
  }

  let rows = query.limit(10).get().await?;
  if rows.is_empty() {
    console.info("No recorded answer posts.");

    return Ok(0);
  }

  for row in &rows {
    console.line(format!(
      "{}  {:<8}  x_post={}  posted_at={}  error={}",
      row.answer_id,
      row.status,
      row.x_post_id.as_deref().unwrap_or("-"),
      row.posted_at.as_ref().map_or_else(|| "-".to_owned(), php::to_date_time_string),
      row.last_error.as_deref().unwrap_or("-"),
    ));
  }

  Ok(0)
}

// PORT STATUS
//   source:     app/Console/Commands/AnswersCardStatus.php (41 lines)
//   confidence: high
//   todos:      0
//   notes:      handle returns laravel::Result<u8>; info goes to stderr and line to stdout (verified.md 14.7); the query is reassigned after .filter, so latest() and filter() must return the same builder type; latest, limit and get are verified.md 11.5; php::to_date_time_string takes &Timestamp (impl PhpDate)
//   review:     0 fixed, 0 rejected
