use laravel::config::Section;
use laravel::container::singleton;
use laravel::event::{Event, listener};
use laravel::http::NoContent;
use laravel::http::client;
use laravel::model::{Created, update};
use laravel::prelude::*;
use laravel::queue::{Queueable, job};
use laravel::{cache, storage};
use serde::Deserialize;
use serde_json::{Value, json};

use super::config::ProbeSettings;
use super::models::{Post, Tag};

// ***** a container service *****

/// Handlers take it as `Inject<Greeter>`.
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

// ***** the cache *****

const POSTS_COUNT: &str = "probe:posts:count";

/// PHP `Cache::remember($key, $ttl, fn () => ..)`. Every entry needs a lifetime: there is no `rememberForever`.
pub async fn cached_count() -> laravel::Result<Json<Value>> {
  let count: u64 = cache::remember(POSTS_COUNT, 10.minutes(), async || Post::query().count().await).await?;

  Ok(Json(json!({ "count": count })))
}

pub async fn forget_count() -> laravel::Result<NoContent> {
  cache::forget(POSTS_COUNT).await?;

  Ok(NoContent)
}

// ***** the HTTP client *****

#[derive(Deserialize)]
struct Forecast {
  temperature: f64,
  summary: String,
}

/// PHP `Http::withToken(..)->timeout(3)->get($url, $query)`.
pub async fn weather(settings: Section<ProbeSettings>) -> laravel::Result<Json<Value>> {
  let response = client::get("https://weather.probe.example/v1/current")
    .query([("city", settings.region.as_str())])
    .token("probe-token")
    .header("x-probe", "1")
    .accept_json()
    .timeout(3.seconds())
    .await?;

  // A 4xx or 5xx status is not an error by itself.
  if response.failed() {
    laravel::abort!(502, "The weather service answered {}.", response.status().as_u16());
  }

  let forecast: Forecast = response.json()?;

  Ok(Json(json!({
    "city": settings.region,
    "temperature": forecast.temperature,
    "summary": forecast.summary,
  })))
}

// ***** file storage *****

/// PHP `Storage::disk('public')->put(..)` and `->get(..)`.
pub async fn export() -> laravel::Result<Json<Value>> {
  let disk = storage::disk("public")?;
  disk.put("probe/report.csv", "name,total\nRima,42\n").await?;
  let contents = disk.get("probe/report.csv").await?;

  Ok(Json(json!({
    "bytes": contents.len(),
    "text": String::from_utf8_lossy(&contents),
    "exists": disk.exists("probe/report.csv").await?,
    "missing": disk.missing("probe/other.csv").await?,
  })))
}

// ***** an event, a listener, a queued job *****

#[derive(Event)]
pub struct PostPublished {
  pub post_id: i64,
  pub title: String,
}

/// A listener is found by its attribute. Passing it to `events.listen` too would run it twice.
#[listener]
pub async fn count_publication(event: Event<PostPublished>) -> laravel::Result<()> {
  cache::increment_or_add("probe:published", 1, 1.hour()).await?;

  // Fields are numbers, strings and booleans. `%` logs any other type through `Display`, `?` through `Debug`.
  tracing::info!(post.id = event.post_id, title = %event.title, "A probe post was published");

  Ok(())
}

/// Every single-model write dispatches `Created<M>`, `Updated<M>` or `Deleted<M>` (PHP: an observer's `created`).
#[listener]
pub async fn count_created_tag(event: Event<Created<Tag>>) -> laravel::Result<()> {
  cache::put("probe:tags:last", &event.model.name, 1.hour()).await?;

  Ok(())
}

#[derive(Queueable)]
pub struct RecountViews {
  pub post_id: i64,
}

#[job]
impl RecountViews {
  async fn handle(self) -> laravel::Result<()> {
    let mut post = Post::find_or_fail(self.post_id).await?;
    let views = i64::from(post.votes) * 10;

    update!(post { views }).await?;

    Ok(())
  }
}

/// Dispatches the event and the job. In tests the queue connection is `sync`, so the job runs before `dispatch`
/// returns, unless the test fakes the queue.
pub async fn announce(post: Post) -> laravel::Result<Json<Value>> {
  PostPublished {
    post_id: post.id,
    title: post.title.clone(),
  }
  .dispatch()
  .await?;

  RecountViews { post_id: post.id }.dispatch().await?;

  Ok(Json(json!({ "announced": post.id })))
}
