use laravel::console::{Console, command};
use laravel::container::Inject;
use laravel::schedule::{self, Schedule};

use super::models::Tag;
use super::services::Greeter;

/// Greet someone from the command line.
///
/// PHP signature: `probe:greet {name} {--times=1} {--shout}`.
#[command("probe:greet")]
pub async fn greet(
  /// Who to greet.
  name: String,
  /// How many times to greet.
  #[arg(long, default_value_t = 1)]
  times: u8,
  /// Greet in capitals.
  #[arg(long)]
  shout: bool,
  console: &mut Console,
  greeter: Inject<Greeter>,
) -> laravel::Result<()> {
  for _ in 0..times {
    let greeting = greeter.greet(&name);

    // `line` writes to stdout. `success`, `info`, `warn` and `error` write to stderr.
    console.line(if shout { greeting.to_uppercase() } else { greeting });
  }

  console.success(format!("Greeted {name} {times} times."));

  Ok(())
}

/// PHP `routes/console.php`. Each `#[schedule::tasks]` function of the crate adds to the one schedule.
#[schedule::tasks]
fn schedule(schedule: &mut Schedule) {
  schedule.command("probe:greet Scheduler --times=2").daily_at("03:00");
  schedule.call(prune_tags).hourly();
}

/// A scheduled callback is a named function, so a test can call it.
pub async fn prune_tags() -> laravel::Result<()> {
  Tag::query().doesnt_have(Tag::posts).delete().await?;

  Ok(())
}
