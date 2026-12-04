use laravel::console::{Console, command};
use laravel::prelude::*;

use crate::models::guess_who_game::GuessWhoGame;

/// Delete stale Guess Who rooms so guess_who_games does not grow unbounded
#[command("guesswho:prune")]
pub async fn handle(
  /// Delete rooms not updated within N days
  #[arg(long, default_value_t = 7)]
  days: i64,
  /// Delete never-joined lobbies older than N hours
  #[arg(long, default_value_t = 24)]
  lobby_hours: i64,
  console: &mut Console,
) -> laravel::Result<u8> {
  // PORT NOTE: PHP `(int)` made a junk value 0, which `max` raised to 1. clap refuses a junk value with exit 2.
  let days = days.max(1);
  let lobby_hours = lobby_hours.max(1);

  let old = GuessWhoGame::query()
    .filter(GuessWhoGame::updated_at.lt(laravel::now().minus(days.days()).timestamp()))
    .delete()
    .await?;
  let stale_lobbies = GuessWhoGame::query()
    .filter(
      GuessWhoGame::status.eq("lobby")
        & GuessWhoGame::player_2_session.is_null()
        & GuessWhoGame::created_at.lt(laravel::now().minus(lobby_hours.hours()).timestamp()),
    )
    .delete()
    .await?;

  console.info(format!("Pruned {old} old rooms + {stale_lobbies} stale lobbies."));

  Ok(0)
}

// PORT STATUS
//   source:     app/Console/Commands/PruneGuessWhoRooms.php (29 lines)
//   confidence: high
//   todos:      0
//   notes:      the worked example of services.md section 13; lt on an Option<Timestamp> column with a Timestamp is from the source (database model/column.rs:190 and 638), not verified.md; laravel::now().minus(n.days()).timestamp() compiled in guide_leaderboard.rs:105; junk --days exits 2 where PHP clamped to 1
