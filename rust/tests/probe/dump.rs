//! Prints the wire formats that the cookbook records. It fails on purpose so that CI shows its output. It goes away
//! once the other modules assert these values.

use app::models::User;
use app::probe::models::{Comment, Post, PostTag, Tag};
use laravel::model::{create, joined};
use laravel::testing::TestResponse;
use laravel::testing::prelude::*;

use crate::support;

fn show(label: &str, response: &TestResponse) {
  let headers: Vec<String> = response
    .headers()
    .iter()
    .map(|(name, value)| format!("{name}: {}", value.to_str().unwrap_or("?")))
    .collect();
  println!(
    "DUMP {label}\n  status: {}\n  headers: {}\n  body: {}",
    response.status(),
    headers.join(" | "),
    response.text()
  );
}

#[laravel::test]
async fn dump(app: Application) -> laravel::Result<()> {
  app.travel_to("2026-12-01T10:20:30.987654Z".parse::<laravel::time::Timestamp>()?);
  println!(
    "DUMP config app.name={:?} env={:?} debug={:?}",
    app.config().app.name,
    app.config().app.env,
    app.config().app.debug
  );
  println!("DUMP route item = {:?}", route!(app::probe::http::item, 42));
  println!(
    "DUMP route ping_v1 = {:?}",
    route!(app::probe::http::ping_v1).map_err(|error| error.to_string())
  );

  let author = support::author("Rima", "rima").await?;
  let user = support::user().await?;
  let post = create!(Post {
    author: &author,
    reviewer: &user,
    title: "First",
    slug: "first",
    price: "12.50".parse::<laravel::numeric::Decimal>()?,
    extra: json!({ "b": 1, "a": [1, 2] }),
  })
  .await?;
  let tag = create!(Tag { name: "economy" }).await?;
  post.tags().attach((&tag, joined!(PostTag { pinned: true, note: "lead" }))).await?;
  let comment = create!(post.comments() { body: "Good" }).await?;
  println!("DUMP model post = {}", serde_json::to_string(&post)?);
  println!("DUMP model comment = {}", serde_json::to_string(&comment)?);
  println!("DUMP model user = {}", serde_json::to_string(&user)?);
  let loaded = Post::query()
    .with((Post::author, Post::reviewer, Post::comments, Post::tags))
    .with_count(Post::comments)
    .find_or_fail(post.id)
    .await?;
  println!("DUMP model loaded = {}", serde_json::to_string(&loaded)?);
  println!("DUMP comment count = {}", Comment::query().count().await?);
  println!("DUMP user debug = {:?}", User::find(user.id).await?.map(|user| user.role));

  let get = async |label: &str, uri: &str| show(label, &app.get(uri).await);

  get("api 404 unknown route", "/api/probe/nothing-here").await;
  get("api 404 no fallback prefix", "/api-nothing").await;
  get("api 404 missing model", "/api/probe/v1/posts/999999").await;
  get("api 404 find_or_fail", "/api/probe/v1/posts/999999/full").await;
  show("api 405", &app.post("/api/probe/ping").await);
  show("api options", &app.request(laravel::http::Method::OPTIONS, "/api/probe/ping").await);
  show("api head", &app.request(laravel::http::Method::HEAD, "/api/probe/ping").await);
  get("api 401", "/api/probe/v1/me").await;
  get("api 500 debug", "/api/probe/aborts/error").await;
  get("api 500 panic debug", "/api/probe/aborts/panic").await;
  get("api 500 no guard", "/api/probe/v1/me-without-guard").await;
  get("api 500 status error storage", "/api/probe/status-errors/storage").await;
  get("api abort header", "/api/probe/aborts/header").await;
  get("api limited 1", "/api/probe/limited").await;
  get("api limited 2", "/api/probe/limited").await;
  get("api limited 3", "/api/probe/limited").await;
  get("api extractors", "/api/probe/v1/extractors/7?page=3&sort=votes").await;
  get("api search missing q", "/api/probe/v1/search").await;
  get("api search", "/api/probe/v1/search?q=ab&tags[]=a&tags[]=b&limit=x").await;
  get("api posts page", "/api/probe/v1/posts?per_page=1&page=1").await;
  get("api posts simple", "/api/probe/v1/posts/simple").await;
  get("api posts envelope", "/api/probe/v1/posts/envelope").await;
  get("api posts resource", &format!("/api/probe/v1/posts/{}/resource", post.id)).await;
  get("api posts full", &format!("/api/probe/v1/posts/{}/full", post.id)).await;
  get("api posts stats", "/api/probe/v1/posts/stats").await;
  show("api me acting", &app.get("/api/probe/v1/me").acting_as(&user).await);
  show(
    "api profile-open guest",
    &app.put("/api/probe/v1/profile-open").json(json!({ "name": "x" })).await,
  );
  show(
    "api profile-open acting",
    &app.put("/api/probe/v1/profile-open").acting_as(&user).json(json!({ "name": "x" })).await,
  );

  show(
    "api 422",
    &app
      .post("/api/probe/v1/items")
      .json(json!({
        "title": "",
        "surah": 115,
        "rating": -1,
        "is_featured": "maybe",
        "status": "deleted",
        "venue": "podcast",
        "email": "not-an-email",
        "website": "ftp://example.com",
        "code": "sy-1",
        "published_on": "2026-02-30",
        "statement_date": "01/02/2026",
        "starts_at": "2026-03-01 09:30",
        "sources": [{ "url": "nope" }, {}],
        "tags": ["a", "a", ""],
        "author_id": 999999,
        "slug": "first",
        "tag_name": "missing",
      }))
      .await,
  );
  show("api 422 empty", &app.post("/api/probe/v1/items").json(json!({})).await);
  show(
    "api 422 wrong types",
    &app
      .post("/api/probe/v1/items")
      .json(json!({ "title": 5, "surah": "two", "sources": "x", "tags": "y", "author_id": "z", "is_featured": 1 }))
      .await,
  );
  show(
    "api bad json",
    &app
      .post("/api/probe/v1/coupons")
      .header("content-type", "application/json")
      .body("{not json")
      .await,
  );
  show("api form on api", &app.post("/api/probe/v1/coupons").form([("code", "")]).await);

  get("web 404 unknown", "/probe/nothing-here").await;
  get("web abort plain", "/probe/aborts/plain").await;
  get("web abort message 403", "/probe/aborts/message").await;
  show(
    "web abort json",
    &app.get("/probe/aborts/message").header("accept", "application/json").await,
  );
  get("web guest", "/probe/dashboard").await;
  show("web guest json", &app.get("/probe/dashboard").header("accept", "application/json").await);
  get("web redirect path", "/probe/redirect/path").await;
  get("web redirect route", "/probe/redirect/route").await;
  get("web redirect param", "/probe/redirect/param").await;
  get("web old-target", "/probe/old-target").await;
  get("web whoami", "/probe/whoami").await;
  show("web 422 form no referer", &app.post("/probe/inertia/notes").form([("title", "")]).await);
  show("web 422 json", &app.post("/probe/inertia/notes").json(json!({ "title": "" })).await);
  show(
    "web login wrong",
    &app
      .post("/probe/login")
      .from("/probe/login")
      .form([("email", "nobody@example.com"), ("password", "wrong")])
      .await,
  );
  show(
    "web login wrong json",
    &app
      .post("/probe/login")
      .json(json!({ "email": "nobody@example.com", "password": "wrong" }))
      .await,
  );

  let page = app.get(format!("/probe/inertia/posts/{}", post.id)).await;
  show("inertia first visit", &page);
  show(
    "inertia xhr visit",
    &app
      .get(format!("/probe/inertia/posts/{}", post.id))
      .header("x-inertia", "true")
      .header("x-requested-with", "XMLHttpRequest")
      .await,
  );
  let invalid = app
    .post("/probe/inertia/notes")
    .from("/probe/inertia/notes/create")
    .header("x-inertia", "true")
    .form([("title", "")])
    .await;
  show("inertia invalid form", &invalid);
  show(
    "inertia after invalid",
    &app
      .get("/probe/inertia/notes/create")
      .header("x-inertia", "true")
      .with_cookies_from(&invalid)
      .await,
  );
  let saved = app
    .post("/probe/inertia/notes")
    .from("/probe/inertia/notes/create")
    .header("x-inertia", "true")
    .form([("title", "Note")])
    .await;
  show("inertia saved", &saved);
  show(
    "inertia after saved",
    &app
      .get("/probe/inertia/notes/create")
      .header("x-inertia", "true")
      .with_cookies_from(&saved)
      .await,
  );
  show("inertia 404 xhr", &app.get("/probe/nothing-here").header("x-inertia", "true").await);

  let listed = app.command("route:list --path=api/probe/v1/posts").await;
  println!("DUMP route:list ok");
  listed.assert_successful();

  panic!("the dump test fails on purpose: read its output above");
}
