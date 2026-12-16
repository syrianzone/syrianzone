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
/// TODO(port): OPEN CONFLICT, the coordinator settles it before wave 5 (`node_card_renderer.rs`, then `og:doctor` and
/// the RecordCardEndpoint twin). DECISIONS.md:35, services.md:7 and 316, testing.md:189, php-to-rust.md:291 and
/// inertia.md:342 name `CardRenderer` as a `#[singleton]` struct with `Inject<CardRenderer>` and `app.swap`. This file
/// does not follow them: a struct here would have to call `node_card_renderer` (wave 5) from wave 1, and its fake
/// would live in the struct. Against this file `Inject<CardRenderer>` and `app.swap(CardRenderer { .. })` do not
/// compile. Until those six lines say the trait form, a caller follows this file and not the guides.
///
/// TODO(port): UNVERIFIED (verified.md 18): `#[singleton(as = dyn Trait)]`, `Inject<dyn Trait>` and `swap_as` are from
/// the framework only. No probe compiled them. The attribute goes on the struct (tests/container_discovery.rs:66,
/// `expand_struct` of laravel-rust-macros src/service.rs:111) or on a constructor `async fn` that returns the concrete
/// `NodeCardRenderer` (docs/container.md "Trait contracts", the only form in the docs). `swap_as` is src/testing.rs:209.
///
/// PORT NOTE: the method returns a boxed future, written out. An `async fn` in a trait cannot be called through
/// `dyn`, and the `async-trait` crate of the framework docs (docs/container.md, docs/testing.md) is not in Cargo.toml
/// or crates.md. `#[async_trait]` writes the same return type with one lifetime for each borrow; here the three
/// borrows share `'a`.
///
/// TODO(port): UNVERIFIED: no probe compiled a hand-boxed trait through `Inject<dyn CardRenderer>` and `swap_as`. If
/// the compiler refuses the shape, add `async-trait` to crates.md section 2 and Cargo.toml and use the documented form.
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
//   todos:      3
//   notes:      a dyn-safe trait, `render` returns the alias `Rendering<'a>` (a hand-boxed future, no async-trait crate); it is a trait against DECISIONS.md:35 and five guide lines, which say `#[singleton]` struct (open conflict, the coordinator settles it before wave 5): implement it, take `Inject<dyn CardRenderer>`, swap with `app.swap_as`, none of them in verified.md, and the boxed-future form is unprobed too; model is a serde_json::Value as RecordCard.model
//   review:     5 fixed, 3 rejected
