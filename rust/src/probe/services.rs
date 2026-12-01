use laravel::config::Section;
use laravel::container::singleton;

use super::config::ProbeSettings;

/// A container service. Handlers take it as `Inject<Greeter>`.
pub struct Greeter {
  greeting: String,
}

impl Greeter {
  pub fn greet(&self, name: &str) -> String {
    format!("{}, {name}!", self.greeting)
  }
}

#[singleton]
async fn greeter(settings: Section<ProbeSettings>) -> laravel::Result<Greeter> {
  Ok(Greeter {
    greeting: settings.greeting.clone(),
  })
}
