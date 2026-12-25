use laravel::broadcast::{Broadcast, Channel};
use laravel::event::Event;
use serde_json::{Value, json};

/// The authoritative slice of a Guess Who game the clients are allowed to see:
/// whose turn it is, the phase, the winner, and the last guess. Broadcast to the
/// whole room (not `toOthers`) so the player who acted stays in sync too.
///
/// PORT NOTE: `ShouldBroadcastNow` is `immediately`: no queue job. The one caller dispatches inside `db::transaction`
/// (`GuessWhoRooms::withLockedRoom`), so the publish waits for the commit and a rollback drops it. A Reverb failure comes
/// back from `db::transaction` as an `AfterCommitError` with the move committed, and the publish runs after the row lock
/// is released, so two quick moves can reach Reverb out of order. PHP published at once inside the closure, and a
/// failure rolled the move back (DECISIONS "Database").
///
/// PORT NOTE: the three PHP methods stay as a hand-written `Broadcast` impl with the same names. This replaces the
/// attribute form of services.md 7.1 on purpose: `broadcast_with` builds the PHP payload, so the room code stays out.
///
/// TODO(port): broadcasting is not probed in verified.md (section 18). This form copies the framework's
/// tests/broadcast.rs:70. Confirm on CI with `broadcast::fake()` the wire channel `presence-guesswho.<room>`, the event
/// name `state` and the payload.
#[derive(Event)]
#[event(broadcast(immediately))]
pub struct GuessWhoStateEvent {
  pub room_code: String,
  pub turn: Option<String>,
  pub status: String,
  pub winner: Option<String>,
  /// PHP default `null`: pass `None`.
  pub guess: Option<Value>,
  /// PORT NOTE: a `Value`, not a map, because PHP prints an empty array as `[]`, not `{}` (services.md 7.1 is wrong
  /// there). The controller's `remaining()` gives `{"player_1": n|null, "player_2": n|null}` with only the seated slots,
  /// and `[]` when nobody is seated. PHP default `[]`: pass `json!([])`.
  pub remaining: Value,
}

impl Broadcast for GuessWhoStateEvent {
  fn broadcast_on(&self) -> laravel::Result<Vec<Channel>> {
    Ok(vec![Channel::presence(format!("guesswho.{}", self.room_code))?])
  }

  fn broadcast_as(&self) -> &str {
    "state"
  }

  fn broadcast_with(&self) -> laravel::Result<Value> {
    Ok(json!({
      "turn": self.turn,
      "status": self.status,
      "winner": self.winner,
      "guess": self.guess,
      "remaining": self.remaining,
    }))
  }
}

// PORT STATUS
//   source:     app/Events/GuessWhoStateEvent.php (50 lines)
//   confidence: medium
//   todos:      1
//   notes:      hand-written Broadcast impl as in framework tests/broadcast.rs:70, not the services.md 7.1 attribute form; callers use a struct literal and .dispatch().await?; the GuessWho handler dispatches inside db::transaction, so the publish waits for commit and a Reverb failure is an AfterCommitError (PORT NOTE above); remaining is an object of seated slots, json!([]) when empty
//   review:     4 fixed, 1 rejected
