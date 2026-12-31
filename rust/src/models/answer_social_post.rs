use laravel::model::{Draft, Hooks, model};
use laravel::time::Timestamp;

use crate::support::eloquent;

#[model(hooks, table = "answer_social_posts")]
pub struct AnswerSocialPost {
  pub id: String,
  pub answer_id: String,
  pub question_id: String,
  pub title: String,
  pub url: String,
  pub caption: String,
  #[default]
  pub status: String,
  pub x_post_id: Option<String>,
  pub last_error: Option<String>,
  #[serde(serialize_with = "eloquent::datetime_opt")]
  pub posted_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,
}

// PORT NOTE: `use HasUuids`. The framework makes no `String` key, so this hook does (models.md, decision M1).
impl Hooks for AnswerSocialPost {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    eloquent::uuid_key(draft, Self::id);

    Ok(())
  }
}

// PORT STATUS
//   source:     app/Models/AnswerSocialPost.php (30 lines)
//   confidence: high
//   todos:      0
//   notes:      HasUuids key hook (M1), the form of ballot.rs; status has the database default "sending"; posted_at is a nullable timestamp with the datetime cast (eloquent::datetime_opt); a hooks model checks the required columns of a create! at run time.
//   review:     0 fixed, 0 rejected
