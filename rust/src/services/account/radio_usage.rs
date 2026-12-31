//! A user's Quran listening totals, kept in their settings and counted from
//! deltas: two devices listening at once must both count, which last-write-wins
//! on a total cannot do.
//!
//! PORT NOTE: the class holds no state and no test swaps it, so it is a module of free functions (DECISIONS.md,
//! Structure). `RadioUsageController::add` calls `radio_usage::add` where PHP injected the class.

use laravel::db;
use laravel::model::update;
use serde::Serialize;
use serde_json::{Map, Value};

use crate::models::user::User;
use crate::support::php;

pub const BYTES_KEY: &str = "quranRadioBytes";

pub const SECONDS_KEY: &str = "quranRadioSeconds";

/// `array{bytes: int, seconds: int}`, the keys in the PHP order.
#[derive(Clone, Copy, Debug, Serialize)]
pub struct Totals {
  pub bytes: i64,
  pub seconds: i64,
}

/// Adds a delta to the user's totals, under a row lock so two devices
/// reporting at once cannot lose an increment.
///
/// PORT NOTE: PHP `save()` wrote nothing when the totals did not change (a zero delta on stored integers). `update!`
/// always writes, so `updated_at` moves on such a call too.
pub async fn add(user: &User, delta_seconds: i64, delta_bytes: i64) -> laravel::Result<Totals> {
  db::transaction(async |_| {
    // TODO(port): unverified, `lock_for_update` before `first_or_fail` is not in verified.md. The green
    // place_moderation_service.rs and voting_service.rs compile it before `first` and `value` (database
    // db/builder.rs:620, left out on SQLite).
    // `User::whereKey(..)` ran with the SoftDeletes scope.
    let mut locked = User::query()
      .filter(User::id.eq(user.id) & User::not_trashed())
      .lock_for_update()
      .first_or_fail()
      .await?;
    let mut settings = settings_map(locked.settings.clone())?;

    let seconds = settings.get(SECONDS_KEY).map_or(0, php::value_to_int).max(0) + delta_seconds;
    let bytes = settings.get(BYTES_KEY).map_or(0, php::value_to_int).max(0) + delta_bytes;

    settings.insert(SECONDS_KEY.to_owned(), Value::from(seconds));
    settings.insert(BYTES_KEY.to_owned(), Value::from(bytes));
    update!(locked {
      settings: Value::Object(settings)
    })
    .await?;

    Ok(Totals { bytes, seconds })
  })
  .await
}

// ***** the PHP array of the settings (no PHP source) *****

/// `$locked->settings ?? []` as the array that PHP wrote two keys into.
///
/// PORT NOTE: a stored list keeps its items under their positions, as PHP's array did, and prints as an object once
/// the two keys are in. `false` became an empty array in PHP (a deprecation, not an error). Another scalar was an
/// Error when PHP wrote the key, and is an error here.
fn settings_map(settings: Option<Value>) -> laravel::Result<Map<String, Value>> {
  match settings {
    None | Some(Value::Null | Value::Bool(false)) => Ok(Map::new()),
    Some(Value::Object(map)) => Ok(map),
    Some(Value::Array(items)) => Ok(items.into_iter().enumerate().map(|(index, item)| (index.to_string(), item)).collect()),
    Some(_) => Err(laravel::Error::msg("Cannot use a scalar value as an array")),
  }
}

// PORT STATUS
//   source:     app/Services/Account/RadioUsage.php (42 lines)
//   confidence: medium
//   todos:      1
//   notes:      module of free fns; pub const BYTES_KEY and SECONDS_KEY (&str) for RadioUsageController::clear; pub async fn add(&User, i64, i64) -> laravel::Result<Totals>, Totals a Serialize struct { bytes, seconds } for Envelope::make; the lock reads with User::not_trashed() (the SoftDeletes scope of whereKey); the settings write is update!(locked { settings: Value }) on the Option<Value> column (FillValue<Option<T>> for T, database model/write.rs:118); db::transaction borrows `user` in its closure, as the green voting_service.rs does; the TODO is lock_for_update with first_or_fail
//   review:     0 fixed, 0 rejected
