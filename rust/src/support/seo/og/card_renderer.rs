use std::future::Future;
use std::pin::Pin;

use serde_json::Value;

use crate::support::seo::og::drawn_card::DrawnCard;

/// What `CardRenderer::render` returns: `Box::pin(async move { .. })` in an implementation.
pub type Rendering<'a> = Pin<Box<dyn Future<Output = laravel::Result<DrawnCard>> + Send + 'a>>;

/// Draws a card model into an image.
///
/// PORT NOTE: a trait, as core.md section 10 and inertia.md section 6 say: PHP binds the interface to
/// `NodeCardRenderer`, and the fake of tests/Feature/Seo/RecordCardEndpointTest.php:29 is a second implementation
/// (fixed bytes, a call count, a failure). `NodeCardRenderer` (wave 5) carries `#[singleton(as = dyn CardRenderer)]`,
/// a caller takes `Inject<dyn CardRenderer>`, and a test calls `app.swap_as(fake as Arc<dyn CardRenderer>)`.
///
/// TODO(port): DECISIONS.md (Structure), php-to-rust.md section 12, testing.md section 9 and services.md section 10
/// (`og:doctor`) name `CardRenderer` as a `#[singleton]` struct with `Inject<CardRenderer>` and `app.swap`. This file
/// does not follow them: a struct here would have to call `node_card_renderer` (wave 5) from wave 1, and its fake
/// would live in the struct. The guides must change to the trait form before the callers are ported.
///
/// TODO(port): UNVERIFIED (verified.md 18): `#[singleton(as = dyn Trait)]` on a struct, `Inject<dyn Trait>` and
/// `swap_as` are from the framework only (docs/container.md "Trait contracts", tests/container_discovery.rs:66,
/// src/testing.rs:209). No probe compiled them.
///
/// PORT NOTE: the method returns a boxed future, written out. An `async fn` in a trait cannot be called through
/// `dyn`, and the `async-trait` crate of the framework docs is not in Cargo.toml or crates.md. The signature is the
/// one that `#[async_trait]` writes.
pub trait CardRenderer: Send + Sync {
  /// `model`: see scripts/og/lib/cards.mjs. `format` is 'png' or 'jpg'.
  ///
  /// Fails with `CardRenderFailed` when the card cannot be drawn.
  ///
  /// PORT NOTE: PHP defaults `format` to 'png'. A caller that leaves it out writes `"png"`.
  fn render<'a>(&'a self, model: &'a Value, format: &'a str) -> Rendering<'a>;
}

// PORT STATUS
//   source:     app/Support/Seo/Og/CardRenderer.php (15 lines)
//   confidence: medium
//   todos:      2
//   notes:      a dyn-safe trait, `render` returns the alias `Rendering<'a>` (a hand-boxed future, no async-trait crate); it is a trait against DECISIONS.md (Structure), which says `#[singleton]` struct: implement it, take `Inject<dyn CardRenderer>`, swap with `app.swap_as`, none of them in verified.md; model is a serde_json::Value as RecordCard.model
//   review:     3 fixed, 2 rejected
