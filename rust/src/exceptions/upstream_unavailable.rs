/// A third-party upstream a public widget proxies (weather, prayer times, the feed) failed or answered something
/// unusable. The service returns it; the handler answers `502` with its own Arabic message, and nothing is cached.
///
/// PORT NOTE: PHP `new UpstreamUnavailable('events', previous: $e)` loses `previous` here. Nothing reads it: the 6
/// services that throw it have one caller each, a controller with `catch (UpstreamUnavailable)` and no variable, so
/// PHP never reported it.
#[derive(Debug, thiserror::Error)]
#[error("{message}")]
pub struct UpstreamUnavailable {
  pub message: String,
}

// PORT STATUS
//   source:     app/Exceptions/UpstreamUnavailable.php (12 lines)
//   confidence: high
//   todos:      0
//   notes:      throw is `Err(UpstreamUnavailable { message: "events".to_owned() }.into())`, catch is `e.is::<UpstreamUnavailable>()` (core/error.rs:227, not in verified.md); no status, so an uncaught one is a 500
//   review:     0 fixed, 1 rejected
