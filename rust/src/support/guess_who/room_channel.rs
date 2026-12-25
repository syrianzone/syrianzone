//! Who may listen to a Guess Who room channel.
//!
//! The rule is asked twice: by the channel definition in `routes/channels.php`
//! (Laravel's own broadcasting auth) and by `GuessWhoController@authenticateBroadcasting`,
//! which signs the connection itself because the players are guests. Laravel's
//! broadcaster refuses a guarded channel without an authenticated user. The
//! lookup and the membership test therefore live here, so the two entry points
//! cannot drift; only the signing differs between them.
//!
//! PORT NOTE: a module of free functions (DECISIONS.md, Structure and names): the class has only static methods.

use laravel::prelude::*;
use serde::Serialize;
use serde_json::{Map, Value};

use crate::models::guess_who_game::GuessWhoGame;
use crate::models::user::User;
use crate::support::php;
use crate::support::validation::strict_query;

/// Presence name for a player who is not signed in.
pub const GUEST_NAME: &str = "لاعب ضيف";

const SESSION_HEADER: &str = "X-Guess-Who-Session-ID";

/// The guest session the request claims: header, then body, then server session.
pub fn session_id(request: &Request) -> Option<String> {
  // The bytes, as client_hints.rs reads them: `request.header` is `None` for a value that is not visible ASCII, and
  // PHP then used the value without reading the body.
  let mut session_id = request
    .headers()
    .get(SESSION_HEADER)
    .map(|value| String::from_utf8_lossy(value.as_bytes()).into_owned());

  if session_id.as_deref().is_none_or(str::is_empty) {
    session_id = input(request, "session_id").and_then(|value| value.as_str().map(str::to_owned));
  }

  if session_id.as_deref().is_none_or(str::is_empty) {
    // `$request->hasSession() ? $request->session()->get(..) : null` (auth.md section 5.2).
    session_id = request.session().ok().and_then(|session| session.get::<String>("guess_who_session_id"));
  }

  session_id.filter(|session_id| !session_id.is_empty())
}

/// The session id when it holds one of the room's two player slots.
///
/// Returns the id rather than a bool so callers cannot proceed with an
/// unverified (or missing) session by accident.
pub fn verified_session(game: &GuessWhoGame, session_id: Option<&str>) -> Option<String> {
  let session_id = session_id?;

  if game.player_1_session == session_id || game.player_2_session.as_deref() == Some(session_id) {
    Some(session_id.to_owned())
  } else {
    None
  }
}

/// The public name of a player's slot: `player_1` or `player_2`.
///
/// The session id is the player's only credential (it authorises moves and
/// reads their secret), so nothing that reaches the other player may carry
/// it. Everything broadcast to the room identifies players by slot instead.
pub fn role(game: &GuessWhoGame, session_id: Option<&str>) -> Option<&'static str> {
  let session_id = session_id.filter(|session_id| !session_id.is_empty())?;

  match session_id {
    session_id if session_id == game.player_1_session => Some("player_1"),
    session_id if game.player_2_session.as_deref() == Some(session_id) => Some("player_2"),
    _ => None,
  }
}

/// `array{id: string, player: string, name: string}`, the return of `member`.
///
/// PORT NOTE: PHP returned an array shape. The fields keep its key order, so `json_encode` of the controller and
/// `Member::new(role, member)` of the channel see the same object.
#[derive(Debug, Clone, Serialize)]
pub struct RoomMember {
  pub id: String,
  pub player: String,
  pub name: String,
}

/// The presence-channel member block for a player, keyed by slot.
pub fn member(role: &str, user: Option<&User>) -> RoomMember {
  RoomMember {
    id: role.to_owned(),
    player: role.to_owned(),
    name: user.map_or_else(|| GUEST_NAME.to_owned(), |user| user.name.clone()),
  }
}

/// `$request->input($key)`: the body, then the query string.
///
/// PORT NOTE: Laravel Rust has no `input('key')` (verified.md section 4). PHP read `$body + $query`, so a body key wins
/// even when its value is null, and TrimStrings had trimmed a query value. A body that does not read as a map counts
/// as empty, as PHP then read an empty bag. The framework parses a JSON body only for `application/json` and a
/// `+json` type, so a JSON body sent as `text/json` reads as empty here, where PHP `isJson()` decoded it.
fn input(request: &Request, key: &str) -> Option<Value> {
  // `getInputSource()`: a GET or HEAD that is not JSON reads the query string only, whatever its body holds.
  let json = request
    .header("content-type")
    .is_some_and(|kind| kind.contains("/json") || kind.contains("+json"));
  if json || !matches!(request.method().as_str(), "GET" | "HEAD") {
    let body = request.parse::<Map<String, Value>>().unwrap_or_default();
    if let Some(value) = body.get(key) {
      return Some(value.clone());
    }
  }

  match strict_query::parse_query(request.uri().query().unwrap_or_default()).get(key)? {
    Value::String(text) => Some(Value::String(php::str_trim(text).to_owned())),
    other => Some(other.clone()),
  }
}

// PORT STATUS
//   source:     app/Support/GuessWho/RoomChannel.php (92 lines)
//   confidence: high
//   todos:      0
//   notes:      new directory src/support/guess_who (modgen.py declares it); module of free functions, all sync; session_id(&Request) -> Option<String>, verified_session(&GuessWhoGame, Option<&str>) -> Option<String>, role(&GuessWhoGame, Option<&str>) -> Option<&'static str>, member(&str, Option<&User>) -> RoomMember (Serialize); the private input() is PHP `$request->input()` with its getInputSource() (GET and HEAD without a /json or +json type skip the body); sources: `request.parse::<Map<String, Value>>()` is verified 19.5 and takes &self (http validation/request.rs:174), `request.method().as_str()` and `request.header` are verified 4, the header bytes through `request.headers().get(..)` and from_utf8_lossy are the form of the pilot's client_hints.rs, a mixed-case &str name is lowercased by http (http-1.6.0 header/name.rs HEADER_CHARS), `Option::is_none_or` is std 1.82 (rust-version 1.99)
//   review:     3 fixed, 1 rejected
