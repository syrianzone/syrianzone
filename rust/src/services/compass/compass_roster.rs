//! The compass roster: the figures runs are matched against and the personas
//! they land in. The public sees only enabled rows; the admin sees all.
//!
//! PORT NOTE: the PHP class has no state and no test swaps it, so it is a module of free functions (DECISIONS.md).
//! A caller that held `CompassRoster $roster` calls `compass_roster::enabled_figures()` and so on.
//!
//! PORT NOTE: the payload methods of the two models return `laravel::Result` (a stored scalar in a JSON column is
//! the 500 of the PHP TypeError), so the lists of payloads are collected into a `Result`.

use laravel::db::{self, col};
use serde::Serialize;

use crate::models::compass_figure::{CompassFigure, CompassFigureAdminPayload, CompassFigurePayload};
use crate::models::compass_persona::{CompassPersona, CompassPersonaAdminPayload, CompassPersonaPayload};

/// PHP `array{id: string, name: string}`, a row of `persona_names`.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct PersonaName {
  pub id: String,
  pub name: String,
}

/// The enabled figures in display order, as the client engine expects them.
pub async fn enabled_figures() -> laravel::Result<Vec<CompassFigurePayload>> {
  CompassFigure::query()
    .filter(CompassFigure::enabled.eq(true))
    .order_by(CompassFigure::sort_order)
    .order_by(CompassFigure::id)
    .get()
    .await?
    .iter()
    .map(CompassFigure::to_figure_payload)
    .collect()
}

/// The enabled personas in display order, as the client engine expects them.
pub async fn enabled_personas() -> laravel::Result<Vec<CompassPersonaPayload>> {
  CompassPersona::query()
    .filter(CompassPersona::enabled.eq(true))
    .order_by(CompassPersona::sort_order)
    .order_by(CompassPersona::id)
    .get()
    .await?
    .iter()
    .map(CompassPersona::to_persona_payload)
    .collect()
}

/// Each persona's slug and name, in display order; only the enabled ones
/// unless `include_disabled`.
pub async fn persona_names(include_disabled: bool) -> laravel::Result<Vec<PersonaName>> {
  let mut names = Vec::new();
  // `get(['slug', 'name'])` of rows that are only printed: the table builder (DECISIONS.md, Database).
  let personas: Vec<(String, String)> = db::table("compass_personas")
    .filter((!include_disabled).then(|| col("enabled").eq(true)))
    .select(["slug", "name"])
    .order_by("sort_order")
    .get()
    .await?;
  for (slug, name) in personas {
    names.push(PersonaName { id: slug, name });
  }

  Ok(names)
}

/// Every figure, as the admin roster shows it.
pub async fn admin_figures() -> laravel::Result<Vec<CompassFigureAdminPayload>> {
  let mut rows = Vec::new();
  for row in CompassFigure::query()
    .order_by(CompassFigure::sort_order)
    .order_by(CompassFigure::id)
    .get()
    .await?
  {
    rows.push(row.to_admin_payload()?);
  }

  Ok(rows)
}

/// Every persona, as the admin roster shows it.
pub async fn admin_personas() -> laravel::Result<Vec<CompassPersonaAdminPayload>> {
  let mut rows = Vec::new();
  for row in CompassPersona::query()
    .order_by(CompassPersona::sort_order)
    .order_by(CompassPersona::id)
    .get()
    .await?
  {
    rows.push(row.to_admin_payload()?);
  }

  Ok(rows)
}

/// A missing row is the 404 error of `find_or_fail`.
///
/// PORT NOTE: PHP took `int|string $id`, the `{id}` segment of the admin routes. The key is an `i64` here, so the
/// handler takes a typed route parameter (DECISIONS.md, Wire format: accepted differences). The same holds for
/// `find_persona_or_fail` and `find_figure`.
pub async fn find_figure_or_fail(id: i64) -> laravel::Result<CompassFigure> {
  CompassFigure::find_or_fail(id).await
}

/// A missing row is the 404 error of `find_or_fail`.
pub async fn find_persona_or_fail(id: i64) -> laravel::Result<CompassPersona> {
  CompassPersona::find_or_fail(id).await
}

/// Where a new persona goes when none is given: after the last one.
pub async fn next_persona_sort_order() -> laravel::Result<i64> {
  // `(int) null` is 0 for an empty table.
  Ok(CompassPersona::query().max::<i64>(CompassPersona::sort_order).await?.unwrap_or(0) + 1)
}

/// Figures in display order, optionally of one category or only the
/// enabled ones.
pub async fn figures(category: Option<&str>, only_enabled: bool) -> laravel::Result<Vec<CompassFigure>> {
  CompassFigure::query()
    .filter(category.map(|category| CompassFigure::category.eq(category)))
    .filter(only_enabled.then(|| CompassFigure::enabled.eq(true)))
    .order_by(CompassFigure::sort_order)
    .order_by(CompassFigure::id)
    .get()
    .await
}

/// Personas in display order, optionally only the enabled ones.
pub async fn personas(only_enabled: bool) -> laravel::Result<Vec<CompassPersona>> {
  CompassPersona::query()
    .filter(only_enabled.then(|| CompassPersona::enabled.eq(true)))
    .order_by(CompassPersona::sort_order)
    .order_by(CompassPersona::id)
    .get()
    .await
}

/// A figure by id, or null.
pub async fn find_figure(id: i64) -> laravel::Result<Option<CompassFigure>> {
  CompassFigure::find(id).await
}

// PORT STATUS
//   source:     app/Services/Compass/CompassRoster.php (154 lines)
//   confidence: high
//   todos:      0
//   notes:      a stateless class, so a module of async free functions that return laravel::Result; PHP default arguments are explicit (figures(None, false), personas(false)); ids are i64; enabled_* and admin_* return Vecs of the models' Serialize payload structs, and persona_names a Vec<PersonaName> read with db::table into (String, String) tuples; the 404 of find_or_fail has the Rust text (verified.md 17); every framework form has a compiled twin: chained order_by and select before order_by on db::table (verified.md 11.10 and 11.7), filter(Option<Condition>) on a model query (poll_directory.rs) and on db::table (place_directory.rs), max::<i64> (verified.md 19.2), find/find_or_fail/get as a tail (poll_directory.rs); the collect of the payloads into a Result is plain Rust and no compiled file of the port has that exact line.
//   review:     1 fixed, 1 rejected
