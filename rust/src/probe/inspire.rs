//! The skeleton's example command and its schedule entry. The probe tests run both, so they live with the probes.

use laravel::console::{Console, command};
use laravel::container::Inject;
use laravel::foundation::Inspiring;
use laravel::schedule::{self, Schedule};

/// Display an inspiring quote...
#[command("inspire")]
async fn inspire(console: &mut Console, inspiring: Inject<Inspiring>) {
  console.line(inspiring.quote());
}

#[schedule::tasks]
fn schedule(schedule: &mut Schedule) {
  schedule.command("inspire").hourly();
}
