use laravel::console::{Console, command};

use crate::models::answer_social_post::AnswerSocialPost;

/// Delete a failed answer card row so the next run retries it
#[command("answers:release-card")]
pub async fn handle(
  /// the frozen answer to release
  answer_id: String,
  console: &mut Console,
) -> laravel::Result<u8> {
  let row = AnswerSocialPost::query()
    .filter(AnswerSocialPost::answer_id.eq(answer_id))
    .first()
    .await?;
  let Some(row) = row else {
    console.error("No row for that answer.");

    return Ok(1);
  };

  // Only failed rows release. A posted row is history and a sending row
  // is ambiguous: the tweet may exist, so a human checks the account and
  // clears it in the database directly if a repost really is wanted.
  if row.status != "failed" {
    console.error(format!("Row is {}, not failed; refusing to release it.", row.status));

    return Ok(1);
  }

  // `delete` consumes the model, and the message still names the answer.
  let released = row.answer_id.clone();
  row.delete().await?;
  console.info(format!("Released answer {released}; the next run may post it again."));

  Ok(0)
}

// PORT STATUS
//   source:     app/Console/Commands/ReleaseAnswerCard.php (37 lines)
//   confidence: high
//   todos:      0
//   notes:      handle returns laravel::Result<u8>; filter, first and the consuming model delete are verified.md 11.4 and 11.5; eq takes the owned String (database model/column.rs:623)
//   review:     0 fixed, 0 rejected
