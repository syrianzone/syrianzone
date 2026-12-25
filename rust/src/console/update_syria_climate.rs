use laravel::console::{Console, command};

use crate::services::population::population_cache;
use crate::services::population::syria_climate_service::{PhpError, SyriaClimateService};
use crate::support::php;

/// Update climate and environmental data for all Syrian cities
#[command("population:update-climate")]
pub async fn handle(console: &mut Console) -> laravel::Result<u8> {
  console.info("Starting Syria climate data update...");
  console.info("This may take several minutes as it fetches data for each city...");

  let start_time = laravel::now();

  // PORT NOTE: the PHP `try` also holds the messages and the log line of the success branch. None of them fails here.
  let updated: laravel::Result<()> = async {
    SyriaClimateService::new().set_output(&mut *console).update_all_cities().await?;

    population_cache::forget().await?;

    Ok(())
  }
  .await;

  match updated {
    Ok(()) => {
      let duration = diff_in_seconds(&start_time);
      console.info(format!("✓ Climate data updated successfully ({}s)", php::float_str(duration)));
      console.info(format!("Run completed at: {}", php::to_date_time_string(&laravel::now())));

      tracing::info!(
        duration_seconds = duration,
        completed_at = %laravel::now().timestamp(),
        "Syria climate data update completed"
      );

      Ok(0)
    }
    // PHP `catch (\Exception $e)` lets a PHP `\Error` through, which the service marks with `PhpError`.
    // `e.is::<PhpError>()` is the form of syria_climate_service.rs:75 (core error.rs:227).
    // PORT NOTE: `{e}` is the Display of laravel::Error: every context, then the message (core error.rs:518). PHP
    // printed `getMessage()` alone, so the text differs when the service or the framework added a context.
    Err(e) if !e.is::<PhpError>() => {
      let duration = diff_in_seconds(&start_time);

      console.error(format!("✗ Climate data update failed: {e}"));
      console.error(format!("Run failed after {}s", php::float_str(duration)));

      tracing::error!(
        exception = %e,
        duration_seconds = duration,
        failed_at = %laravel::now().timestamp(),
        "Syria climate data update failed"
      );

      Ok(1)
    }
    Err(e) => Err(e),
  }
}

// PORT NOTE: no PHP source. `$startTime->diffInSeconds(now())` of Carbon 3 is a float with microseconds, and PHP
// printed it as `(string) $float`.
// TODO(port): UNVERIFIED: `Timestamp::as_microsecond` (jiff 0.2.46 timestamp.rs, i64) and `%` on a Timestamp in a
// tracing field are from the sources, and no CI run compiled them. `laravel::time::ZonedDateTime` as a type path
// is the form of promise_index_cache.rs:22.
fn diff_in_seconds(start_time: &laravel::time::ZonedDateTime) -> f64 {
  let micros = laravel::now().timestamp().as_microsecond() - start_time.timestamp().as_microsecond();

  micros as f64 / 1_000_000.0
}

// PORT STATUS
//   source:     app/Console/Commands/UpdateSyriaClimate.php (53 lines)
//   confidence: medium
//   todos:      1
//   notes:      handle returns laravel::Result<u8> (PHP returns SUCCESS or FAILURE); SyriaClimateService::new().set_output(&mut *console).update_all_cities() is the form its trailer gives, inside an async block so the console borrow ends before the messages; the handle future is Send only if Console is Sync (same note as the service); PhpError passes through as an Err, as PHP \Error did; not from verified.md: laravel::time::ZonedDateTime as a type path, Timestamp::as_microsecond (jiff), `micros as f64` (clippy cast_precision_loss if pedantic is on), Error::is (core error.rs:227), tracing fields with % on a Timestamp; the failure message prints the context chain of laravel::Error before the message (PORT NOTE)
//   review:     2 fixed, 0 rejected
