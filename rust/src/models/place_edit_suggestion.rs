use laravel::db::Condition;
use laravel::model::{BelongsTo, model};
use laravel::numeric::Decimal;
use laravel::time::Timestamp;

use crate::models::place::Place;
use crate::models::user::User;
use crate::support::eloquent;

/// Visitor-proposed structured edit to a published Mishwar place.
/// Approving applies the proposed non-null fields directly to the place.
#[model(table = "place_edit_suggestions")]
pub struct PlaceEditSuggestion {
  pub id: i64,
  pub place_id: i64,
  pub user_id: i64,
  pub name: Option<String>,
  pub category: Option<String>,
  pub description: Option<String>,
  #[serde(serialize_with = "eloquent::float_opt")]
  pub lat: Option<Decimal>,
  #[serde(serialize_with = "eloquent::float_opt")]
  pub lng: Option<Decimal>,
  pub note: Option<String>,
  #[default]
  pub status: String,
  pub reviewed_by: Option<i64>,
  #[serde(serialize_with = "eloquent::datetime_opt")]
  pub reviewed_at: Option<Timestamp>,
  pub resolution_note: Option<String>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[belongs_to]
  pub place: BelongsTo<Place>,
  // PORT NOTE: PHP hides a trashed parent here. `user_id` is NOT NULL, so the relation takes no filter: with one, a
  // load fails on a trashed user (models.md section 7). A PHP null check on `$suggestion->user` is
  // `suggestion.user.trashed()`.
  // TODO(port): no caller is ported yet. Each PHP reader of `$suggestion->user` must treat `user.trashed()` as the
  // PHP null: IncomingSuggestionsOverviewService.php:504 (`$edit->user?->name`), PlacePresenter.php:243
  // (`$s->user ? [..] : null`) and the `with`/`fresh` loads of PlaceEditSuggestionService.php:84, 148, 190.
  #[belongs_to]
  pub user: BelongsTo<User>,
  // PORT NOTE: the filter is the SoftDeletes scope of `User`: a trashed reviewer reads as `None`, as in PHP.
  // TODO(port): `foreign_key` together with `filter` in one attribute is from models.md sections 5 and 7 and
  // models/wildlife_species.rs, not from verified.md. Probe a `with()` of `reviewer` with a trashed user.
  #[belongs_to(foreign_key = "reviewed_by", filter = User::not_trashed())]
  pub reviewer: BelongsTo<Option<User>>,
}

impl PlaceEditSuggestion {
  pub const STATUSES: &'static [&'static str] = &["pending", "approved", "rejected"];

  pub fn scope_pending() -> Condition {
    Self::status.eq("pending")
  }
}

// PORT STATUS
//   source:     app/Models/PlaceEditSuggestion.php (57 lines)
//   confidence: medium
//   todos:      2
//   notes:      i64 key; lat and lng are nullable DECIMAL(10,7): Option<Decimal> with eloquent::float_opt; reviewed_at prints through eloquent::datetime_opt; status has a database default; STATUSES is a &[&str] slice; scope_pending is a Condition (.filter(PlaceEditSuggestion::scope_pending())); user has no SoftDeletes filter because user_id is NOT NULL (PORT NOTE: a PHP null check on the relation reads suggestion.user.trashed()); reviewer reads the nullable reviewed_by with filter = User::not_trashed(), the foreign_key plus filter form of models/wildlife_species.rs, not verified.md: probe a with() of reviewer with a trashed user; the future callers of user (IncomingSuggestionsOverviewService, PlacePresenter, PlaceEditSuggestionService) must read user.trashed() as the PHP null, none is ported yet; no factory in PHP.
//   review:     2 fixed, 0 rejected
