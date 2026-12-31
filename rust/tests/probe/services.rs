use app::probe::config::ProbeSettings;
use app::probe::console::prune_tags;
use app::probe::models::{Post, Tag};
use app::probe::services::{PostPublished, RecountViews, count_publication};
use laravel::http::client;
use laravel::model::create;
use laravel::testing::prelude::*;
use laravel::{cache, event, queue, storage};

use crate::support::{self, wire};

#[laravel::test]
async fn cache_remember_and_forget(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  support::post(&author, "First", "first").await?;

  assert_eq!(wire(&app.get("/api/probe/cache/count").await), r#"200 {"count":1}"#);
  support::post(&author, "Second", "second").await?;
  assert_eq!(wire(&app.get("/api/probe/cache/count").await), r#"200 {"count":1}"#);
  assert!(cache::has("probe:posts:count").await?);
  assert_eq!(cache::get::<u64>("probe:posts:count").await?, Some(1));

  app.delete("/api/probe/cache/count").await.assert_no_content();
  assert_eq!(wire(&app.get("/api/probe/cache/count").await), r#"200 {"count":2}"#);

  // An entry expires by the application's clock.
  app.travel(11.minutes());
  assert!(!cache::has("probe:posts:count").await?);

  // put, pull, add, counters
  cache::put("probe:key", json!({ "theme": "dark" }), 1.minute()).await?;
  let pulled: Option<serde_json::Value> = cache::pull("probe:key").await?;
  assert_eq!(pulled, Some(json!({ "theme": "dark" })));
  assert!(!cache::has("probe:key").await?);
  assert!(cache::add("probe:once", true, 1.minute()).await?);
  assert!(!cache::add("probe:once", true, 1.minute()).await?);
  assert_eq!(cache::increment_or_add("probe:hits", 1, 1.minute()).await?, 1);
  assert_eq!(cache::increment("probe:hits", 4).await?, Some(5));

  Ok(())
}

#[laravel::test]
async fn the_http_client_is_faked(app: Application) {
  let http = client::fake()
    .with("weather.probe.example/*", json!({ "temperature": 21.5, "summary": "clear" }))
    .prevent_stray_requests();

  assert_eq!(
    wire(&app.get("/api/probe/weather").await),
    r#"200 {"city":"damascus","temperature":21.5,"summary":"clear"}"#
  );

  http.assert_sent_count(1);
  http.assert_sent(|request| {
    request.url() == "https://weather.probe.example/v1/current?city=damascus"
      && request.has_header("authorization", "Bearer probe-token")
      && request.has_header("x-probe", "1")
      && request.has_header("accept", "application/json")
  });
  http.assert_not_sent(|request| request.url().contains("aleppo"));
}

#[laravel::test]
async fn a_failed_upstream_is_a_status_not_an_error(app: Application) {
  let _http = client::fake().with("weather.probe.example/*", 503);

  app
    .get("/api/probe/weather")
    .await
    .assert_status(502)
    .assert_json_path("message", "The weather service answered 503.");
}

#[laravel::test]
async fn a_storage_disk_is_faked(app: Application) -> laravel::Result<()> {
  let disk = storage::fake("public")?;

  assert_eq!(
    wire(&app.post("/api/probe/export").await),
    r#"200 {"bytes":19,"text":"name,total\nRima,42\n","exists":true,"missing":true}"#
  );

  disk.assert_exists("probe/report.csv").await;
  disk.assert_contents("probe/report.csv", "name,total\nRima,42\n").await;
  disk.assert_missing("probe/other.csv").await;

  // The fake is the disk: the test may write to it and read from it.
  storage::disk("public")?.put("probe/note.txt", "hello").await?;
  let note = storage::disk("public")?.get("probe/note.txt").await?;
  assert_eq!(&note[..], b"hello");
  storage::disk("public")?.delete("probe/note.txt").await?;
  disk.assert_missing("probe/note.txt").await;

  Ok(())
}

#[laravel::test]
async fn an_event_and_its_listener(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let post = support::post(&author, "First", "first").await?;
  let announce = format!("/api/probe/posts/{}/announce", post.id);

  // With the fake, the event is recorded and its listeners do not run.
  let events = event::fake();
  app.post(&announce).await.assert_ok();
  events.assert_dispatched::<PostPublished>();
  events.assert_dispatched_times::<PostPublished>(1);
  events.assert_dispatched_where::<PostPublished>(|event| event.post_id == post.id && event.title == "First");
  assert!(!cache::has("probe:published").await?);
  drop(events);

  // Without it, the listener runs before `dispatch` returns.
  app.post(&announce).await.assert_ok();
  assert_eq!(cache::get::<i64>("probe:published").await?, Some(1));

  // One listener by itself.
  app
    .listener(
      count_publication,
      PostPublished {
        post_id: post.id,
        title: "Direct".to_owned(),
      },
    )
    .await?;
  assert_eq!(cache::get::<i64>("probe:published").await?, Some(2));

  Ok(())
}

#[laravel::test]
async fn a_queued_job(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let post = create!(Post {
    author_id: author.id,
    title: "First",
    slug: "first",
    votes: 7
  })
  .await?;
  let announce = format!("/api/probe/posts/{}/announce", post.id);

  // With the fake, the job is recorded and does not run.
  let queue = queue::fake();
  app.post(&announce).await.assert_ok();
  queue.assert_pushed::<RecountViews>();
  queue.assert_pushed_times::<RecountViews>(1);
  queue.assert_pushed_where::<RecountViews>(|job| job.post_id == post.id && job.queue() == "default");
  assert_eq!(Post::find_or_fail(post.id).await?.views, 0);
  drop(queue);

  // Without it, the `sync` connection of the tests runs the job inside `dispatch`.
  app.post(&announce).await.assert_ok();
  assert_eq!(Post::find_or_fail(post.id).await?.views, 70);

  // One attempt of the job by itself.
  app.job(RecountViews { post_id: post.id }).await.assert_succeeded();
  app.job(RecountViews { post_id: 0 }).await.assert_failed();

  Ok(())
}

#[laravel::test]
async fn a_console_command_with_an_argument_and_options(app: Application) {
  app
    .command("probe:greet Rima --times=2 --shout")
    .await
    .assert_successful()
    .assert_output_contains("MARHABA, RIMA!")
    .assert_error_output_contains("Greeted Rima 2 times.");
  app
    .command("probe:greet Omar")
    .await
    .assert_successful()
    .assert_output_contains("Marhaba, Omar!")
    .assert_output_missing("MARHABA");

  // A missing argument fails before the command runs.
  app.command("probe:greet").await.assert_failed();
}

#[laravel::test]
async fn scheduled_work(app: Application) -> laravel::Result<()> {
  // Each `#[schedule::tasks]` function adds to the one schedule: the skeleton's entry and the probe's are both there.
  app
    .command("schedule:list")
    .await
    .assert_successful()
    .assert_output_contains("inspire")
    .assert_output_contains("probe:greet Scheduler --times=2");

  // A scheduled callback is a function that the test calls.
  let author = support::author("Rima", "rima").await?;
  let post = support::post(&author, "First", "first").await?;
  let kept = create!(Tag { name: "kept" }).await?;
  create!(Tag { name: "orphan" }).await?;
  post.tags().attach(&kept).await?;

  prune_tags().await?;

  let names = Tag::query().pluck(Tag::name).await?;
  assert_eq!(names, ["kept"]);

  Ok(())
}

fn aleppo() -> Application {
  app::testing::configure()
    .with_envs([
      ("PROBE_REGION", "aleppo"),
      ("PROBE_LIMIT", "5"),
      ("PROBE_ENABLED", "false"),
      ("PROBE_TOKEN", "secret"),
      ("PROBE_TAGS", "north,old-city"),
    ])
    .create()
}

#[laravel::test]
fn a_config_section_has_defaults(app: Application) {
  let settings = app.config().section::<ProbeSettings>();

  assert_eq!(settings.region, "damascus");
  assert_eq!(settings.limit, 25);
  assert!(settings.enabled);
  assert_eq!(settings.token, None);
  assert!(settings.tags.is_empty());
}

#[laravel::test(app = aleppo)]
async fn a_config_section_reads_the_environment(app: Application) {
  // `laravel::config()` returns an owned handle, so bind it before borrowing a section from it.
  let config = laravel::config();
  let settings = config.section::<ProbeSettings>();

  assert_eq!(settings.region, "aleppo");
  assert_eq!(settings.limit, 5);
  assert!(!settings.enabled);
  assert_eq!(settings.token.as_deref(), Some("secret"));
  assert_eq!(settings.tags, ["north", "old-city"]);

  // A handler gets the same section as `Section<ProbeSettings>`.
  app
    .get("/api/probe/v1/extractors/1")
    .await
    .assert_json_path("region", "aleppo")
    .assert_json_path("tags", json!(["north", "old-city"]));
}
