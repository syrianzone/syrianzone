use std::time::Instant;

use laravel::console::{Console, command};
use laravel::container::Inject;
use serde_json::json;

use crate::support::seo::og::card_renderer::CardRenderer;

/// Check that share cards can be drawn in this environment
///
/// Draws one card to prove the renderer works in this environment.
///
/// Record cards are drawn on demand, and a failure there is deliberately quiet
/// (the visitor gets the section card). This makes a broken renderer loud at
/// deploy time instead: it runs from docker/10-startup.sh.
// TODO(port): `Inject<dyn CardRenderer>` follows card_renderer.rs (a trait), not DECISIONS.md and services.md 10.3,
// which say `Inject<CardRenderer>` on a `#[singleton]` struct. card_renderer.rs has that conflict open. No probe
// compiled `Inject<dyn Trait>` as a command argument (macros src/command.rs:221 resolves it through `__Injectable`).
// The command fails at run time until node_card_renderer.rs (wave 5) registers the implementation.
#[command("og:doctor")]
pub async fn handle(renderer: Inject<dyn CardRenderer>, console: &mut Console) -> laravel::Result<u8> {
  let started = Instant::now();

  let card = match renderer
    .render(
      &json!({
        "kind": "split",
        "url": "syrian.zone",
        "title": "المساحة السورية",
        "subtitle": "فحص مُولِّد بطاقات المشاركة",
        "art": { "type": "emblem" },
      }),
      "png",
    )
    .await
  {
    Ok(card) => card,
    Err(e) => {
      // PORT NOTE: `{e}` is the Display of laravel::Error: every context, then the message (core error.rs:518). PHP
      // printed `getMessage()` alone.
      console.error(format!("Share cards cannot be drawn: {e}"));
      console.line("Record pages will fall back to their section card until this is fixed.");

      return Ok(1);
    }
  };

  console.info(format!(
    "Share cards can be drawn ({} KB in {} ms).",
    card.bytes.len() / 1024,
    started.elapsed().as_millis()
  ));

  Ok(0)
}

// PORT STATUS
//   source:     app/Console/Commands/OgDoctor.php (44 lines)
//   confidence: medium
//   todos:      1
//   notes:      takes Inject<dyn CardRenderer> as card_renderer.rs says (open conflict with DECISIONS.md, the coordinator settles it); render(&Value, "png") returns the boxed future Rendering, so the temporary json! value lives until the await ends; DrawnCard.bytes is Vec<u8>; {e} prints the Display of laravel::Error where PHP printed getMessage()
//   review:     0 fixed, 1 rejected
