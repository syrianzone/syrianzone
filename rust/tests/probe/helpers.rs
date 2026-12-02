//! The test helpers themselves: database assertions, the clock, console commands, JSON helpers.

use app::probe::models::{Post, Tag};
use laravel::model::create;
use laravel::testing::prelude::*;
use laravel::time::Timestamp;

use crate::support;

/// A plain unit test: no argument, no application.
#[laravel::test]
fn a_test_without_an_application() {
  assert_eq!("Laravel Is Here!".slug(), "laravel-is-here");
}

/// The assertions on tables and models are methods of the application. A test that only needs the application to
/// exist, for the database behind a model, names the argument `_app`.
#[laravel::test]
async fn database_assertions(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let post = support::post(&author, "First", "first").await?;

  app
    .assert_database_has("probe_posts", json!({ "id": post.id, "slug": "first", "body": null, "votes": 0 }))
    .await;
  app.assert_database_missing("probe_posts", json!({ "slug": "second" })).await;
  app.assert_database_count("probe_posts", 1).await;
  app.assert_database_empty("probe_tags").await;
  app.assert_model_exists(&post).await;

  let tag = create!(Tag { name: "gone" }).await?;
  let copy = tag.clone();
  tag.delete().await?;
  app.assert_model_missing(&copy).await;

  Ok(())
}

#[laravel::test]
async fn the_clock_is_the_applications(app: Application) -> laravel::Result<()> {
  let start: Timestamp = "2026-12-01T12:00:00Z".parse()?;
  app.travel_to(start);
  assert_eq!(laravel::now().timestamp(), start);

  // After a jump the clock stands still.
  app.travel(90.minutes());
  assert_eq!(laravel::now().timestamp().to_string(), "2026-12-01T13:30:00Z");
  assert_eq!(laravel::time::today().to_string(), "2026-12-01");

  // Models stamp themselves with the same clock.
  let author = support::author("Rima", "rima").await?;
  let post = support::post(&author, "First", "first").await?;
  assert_eq!(post.created_at.map(|at| at.to_string()), Some("2026-12-01T13:30:00Z".to_owned()));
  assert_eq!(Post::query().filter(Post::created_at.is_past()).count().await?, 0);

  app.travel(1.day());
  assert_eq!(Post::query().filter(Post::created_at.is_past()).count().await?, 1);

  app.travel_back();
  assert!(laravel::now().timestamp() > start);

  Ok(())
}

#[laravel::test]
async fn timestamps_keep_whole_seconds(app: Application) -> laravel::Result<()> {
  app.travel_to("2026-12-01T12:00:00.987654321Z".parse::<Timestamp>()?);
  let author = support::author("Rima", "rima").await?;
  let post = support::post(&author, "First", "first").await?;

  // The model truncates before it writes, so the value in hand equals the stored value.
  assert_eq!(post.created_at.map(|at| at.to_string()), Some("2026-12-01T12:00:00Z".to_owned()));
  assert_eq!(Post::find_or_fail(post.id).await?.created_at, post.created_at);
  // SQLite keeps a timestamp as RFC 3339 text with an offset. MySQL keeps a TIMESTAMP and prints it without one.
  let stored = if app::testing::on_mysql() {
    "2026-12-01 12:00:00"
  } else {
    "2026-12-01T12:00:00+00:00"
  };
  app
    .assert_database_has("probe_posts", json!({ "id": post.id, "created_at": stored }))
    .await;

  Ok(())
}

#[laravel::test]
async fn a_console_command_runs_in_a_test(app: Application) {
  app.command("inspire").await.assert_successful();
  app
    .command("route:list --path=api/probe/v1/items")
    .await
    .assert_successful()
    .assert_output_contains("items/{id}");
  app.command("no:such-command").await.assert_failed();
}

#[laravel::test]
async fn json_assertions(app: Application) {
  let response = app.get("/api/probe/v1/ping").await;

  response
    .assert_ok()
    .assert_json(json!({ "pong": true }))
    .assert_exact_json(json!({ "pong": true, "version": "v1" }))
    .assert_json_path("version", "v1")
    .assert_json_missing_path("missing")
    .assert_json_structure(json!(["pong", "version"]))
    .assert_json_matches(|json| json.equals("pong", true).has("version"));

  assert_eq!(response.json()["version"], "v1");
  assert_eq!(response.text(), r#"{"pong":true,"version":"v1"}"#);
  assert_eq!(response.status(), StatusCode::OK);
  assert_eq!(response.header("x-probe-group"), Some("v1"));
}
