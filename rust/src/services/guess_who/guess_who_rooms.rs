//! Guess Who rooms: the playable categories, opening a room with its board,
//! claiming a player slot, and running a move against the locked room. The
//! game's rules (turns, secrets, guesses) stay with the HTTP adapter.
//!
//! PORT NOTE: the PHP class has no constructor and no property, so it is a module of free functions (DECISIONS.md,
//! Structure). `GuessWhoController` took it by constructor injection, and its port calls these functions by path.

use std::future::Future;

use laravel::db;
use laravel::model::{create, update};
use laravel::prelude::*;
use serde_json::{Value, json};

use crate::models::guess_who_category::GuessWhoCategory;
use crate::models::guess_who_character::GuessWhoCharacter;
use crate::models::guess_who_game::GuessWhoGame;
use crate::support::php;

/// Fewest active characters a board needs.
pub const MIN_CHARACTERS: u64 = 12;

/// Characters dealt onto a board.
pub const BOARD_SIZE: u64 = 24;

/// The active categories with enough active characters to play.
///
/// Each category carries `characters_count`, read as `category.characters.count()`.
pub async fn playable_categories() -> laravel::Result<Vec<GuessWhoCategory>> {
  Ok(
    GuessWhoCategory::query()
      .filter(GuessWhoCategory::is_active.eq(true))
      .with_count(GuessWhoCategory::characters.query(|query| query.filter(GuessWhoCharacter::is_active.eq(true))))
      .get()
      .await?
      .into_iter()
      .filter(|category| category.characters.count() >= MIN_CHARACTERS)
      .collect(),
  )
}

pub async fn active_character_count() -> laravel::Result<u64> {
  GuessWhoCharacter::query().filter(GuessWhoCharacter::is_active.eq(true)).count().await
}

/// Opens a lobby for a player with a board dealt at random: from one
/// category, or across every active one when `category_id` is null. Null
/// when there are not enough active characters for a board.
pub async fn open(category_id: Option<i64>, player_session: &str) -> laravel::Result<Option<GuessWhoGame>> {
  let character_ids = GuessWhoCharacter::query()
    .filter(GuessWhoCharacter::is_active.eq(true))
    .filter(category_id.map(|category_id| GuessWhoCharacter::category_id.eq(category_id)))
    .order_by(db::random())
    .limit(BOARD_SIZE)
    .pluck(GuessWhoCharacter::id)
    .await?;

  if (character_ids.len() as u64) < MIN_CHARACTERS {
    return Ok(None);
  }

  let game = create!(GuessWhoGame {
    room_code: laravel::str::uuid().to_string(),
    category_id,
    character_ids: json!(character_ids),
    player_1_session: player_session,
    status: "lobby",
  })
  .await?;

  Ok(Some(game))
}

pub async fn find(room_code: &str) -> laravel::Result<Option<GuessWhoGame>> {
  GuessWhoGame::first_where(GuessWhoGame::room_code.eq(room_code)).await
}

/// Errors: 404 when no room has the code (PHP `ModelNotFoundException`).
pub async fn find_or_fail(room_code: &str) -> laravel::Result<GuessWhoGame> {
  GuessWhoGame::query().filter(GuessWhoGame::room_code.eq(room_code)).first_or_fail().await
}

/// The active characters on a room's board.
///
/// PORT NOTE: `$game->character_ids ?? []` is the decoded `array` cast, and `whereIn` bound its values as they were.
/// `open` and the seeders store a list of integers, so the rest is for a hand-edited row: a NULL column is an empty
/// board, a stored scalar and a nested list are the 500 of PHP (`count()` and `whereIn` threw), and any other value
/// matches the id that the database compared it as (`"5"`, `5.0` and `true` match 5, `5.7` matches none).
pub async fn board_of(game: &GuessWhoGame) -> laravel::Result<Vec<GuessWhoCharacter>> {
  let values: Vec<&Value> = match &game.character_ids {
    None | Some(Value::Null) => Vec::new(),
    Some(Value::Array(ids)) => ids.iter().collect(),
    Some(Value::Object(ids)) => ids.values().collect(),
    Some(_) => return Err(laravel::Error::msg("count(): Argument #1 ($value) must be of type Countable|array")),
  };
  if values.iter().any(|value| value.is_array() || value.is_object()) {
    return Err(laravel::Error::msg("Nested arrays may not be passed to whereIn method."));
  }
  let character_ids: Vec<i64> = values.into_iter().filter_map(id_of).collect();

  GuessWhoCharacter::query()
    .filter(GuessWhoCharacter::id.is_in(character_ids))
    .filter(GuessWhoCharacter::is_active.eq(true))
    .get()
    .await
}

/// The id that MySQL compared a bound scalar with: as a number, so a value that is not whole matches no id.
fn id_of(value: &Value) -> Option<i64> {
  value.as_i64().or_else(|| {
    let id = php::value_to_float(value);
    (id.fract() == 0.0).then_some(id as i64)
  })
}

/// Claims a player slot for a session, inside a row lock: two concurrent
/// joiners would otherwise both see an empty slot and overwrite each other.
/// Returns the session's role, or null when both slots belong to others.
/// The second player moves the room to `selecting`.
///
/// PORT NOTE: PHP read the slots of a room that vanished between the caller's read and the lock as empty, then threw
/// an `Error` on the assignment (a 500). The `Err` here is the same 500.
pub async fn join(game: &GuessWhoGame, player_session: &str) -> laravel::Result<Option<&'static str>> {
  db::transaction(async |_| {
    // TODO(port): unverified at run time, no probe checks the `FOR UPDATE` of `lock_for_update` (database
    // db/builder.rs:620, left out on SQLite as PHP's SQLite grammar did). It compiled in the green
    // place_moderation_service.rs, inside the same db::transaction form.
    let game = GuessWhoGame::query()
      .filter(GuessWhoGame::room_code.eq(&game.room_code))
      .lock_for_update()
      .first()
      .await?;
    let Some(mut game) = game else {
      return Err(laravel::Error::msg("Attempt to assign property \"player_1_session\" on null"));
    };

    if !php::truthy_str(&game.player_1_session) {
      update!(game {
        player_1_session: player_session
      })
      .await?;

      return Ok(Some("player_1"));
    }

    if game.player_1_session == player_session {
      return Ok(Some("player_1"));
    }

    if game.player_2_session.as_deref().is_none_or(|session| !php::truthy_str(session)) {
      update!(game {
        player_2_session: player_session,
        status: "selecting",
      })
      .await?;

      return Ok(Some("player_2"));
    }

    if game.player_2_session.as_deref() == Some(player_session) {
      return Ok(Some("player_2"));
    }

    Ok(None)
  })
  .await
}

/// Runs a move against the room's locked row, so two moves sent at once
/// cannot both pass the turn check and both apply. The callback receives
/// the room, or null when it does not exist.
///
/// PORT NOTE: `Closure $move` is an `FnOnce` that returns a `Send` future, the form of the green `has_unique_slug.rs`,
/// so a handler that awaits this stays `Send`. The caller passes `|game| async move { .. }`.
pub async fn with_locked_room<T, F, Fut>(room_code: &str, r#move: F) -> laravel::Result<T>
where
  F: FnOnce(Option<GuessWhoGame>) -> Fut + Send,
  Fut: Future<Output = laravel::Result<T>> + Send,
{
  db::transaction(async move |_| {
    // TODO(port): unverified at run time, the lock as in `join`.
    let game = GuessWhoGame::query()
      .filter(GuessWhoGame::room_code.eq(room_code))
      .lock_for_update()
      .first()
      .await?;

    r#move(game).await
  })
  .await
}

// PORT STATUS
//   source:     app/Services/GuessWho/GuessWhoRooms.php (152 lines)
//   confidence: medium
//   todos:      2
//   notes:      module of free async fns returning laravel::Result; MIN_CHARACTERS and BOARD_SIZE are u64 module consts (limit and the loaded count are u64); playable_categories -> Vec<GuessWhoCategory> counted with with_count(characters.query(..)), so each prints characters_count; active_character_count -> u64; open(Option<i64>, &str) -> Option<GuessWhoGame>; find -> Option, find_or_fail -> 404; board_of(&GuessWhoGame) -> Vec<GuessWhoCharacter>, an Err (500) for a stored scalar or a nested list as in PHP, and the private id_of for the other values; join(&GuessWhoGame, &str) -> Option<&'static str>; with_locked_room<T, F, Fut>(&str, F) with F: FnOnce(Option<GuessWhoGame>) -> Fut + Send and Fut: Future<Output = laravel::Result<T>> + Send, run inside db::transaction, so the handler passes |game| async move { .. } and its closure owns what it captures; the two TODOs are the run-time lock of lock_for_update().first(), a form that compiled in the green place_moderation_service.rs; sources outside verified.md, each read in the framework: db::random() in order_by (Builder<M>::order_by takes impl Into<Order>, database db/builder.rs:532 in impl<M> at :345, From<Expr> for Order at db/builder/expr.rs:1948, docs queries.md:576), with_count of a constrained HasMany through Relation::query (docs model-relationships.md:699, framework test model_relations.rs:1923 asserts the counts, needs the prelude), update! with a &str on an Option<String> column and create! with a Value on an Option<Value> column (FillValue impls at database model/write.rs:160 and :118, beside the verified &str on String at :154), Option::is_none_or (as the green place_audit_service.rs)
//   review:     4 fixed, 2 rejected
