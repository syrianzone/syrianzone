use app::models::user::User;
use app::probe::database::probe_tags;
use app::probe::models::{Author, Comment, Meta, Post, PostResource, PostTag, Sector, Status, Tag};
use laravel::db::{self, col, values};
use laravel::model::{create, joined, update};
use laravel::numeric::Decimal;
use laravel::testing::prelude::*;
use laravel::time::civil::{Date, DateTime};

use crate::support::{self, wire};

#[laravel::test]
async fn create_reads_back_every_cast(_app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let reviewer = support::user().await?;
  let meta = Meta {
    source: "press".to_owned(),
    pinned: true,
  };
  let price: Decimal = "1499.90".parse()?;
  let published_on: Date = "2026-01-31".parse()?;
  let starts_at: DateTime = "2026-02-01T09:30:00".parse()?;

  let post = create!(Post {
    author: &author,
    reviewer: &reviewer,
    title: "A promise",
    slug: "a-promise",
    body: "Text",
    rating: 4_i16,
    price,
    meta,
    extra: json!({ "tags": ["a", "b"], "depth": { "level": 2 } }),
    status: Status::Published,
    published_on,
    starts_at,
    reviewed_at: laravel::now(),
    internal_note: "not for the wire",
  })
  .await?;

  // Columns marked `#[default]` come back with the database default.
  assert_eq!(post.votes, 0);
  assert_eq!(post.views, 0);
  assert!(!post.is_featured);

  let post = Post::find_or_fail(post.id).await?;
  assert_eq!(post.author_id, author.id);
  assert_eq!(post.reviewed_by, Some(reviewer.id));
  assert_eq!(post.rating, Some(4));
  assert_eq!(post.price, Some("1499.90".parse()?));
  assert_eq!(
    post.meta,
    Some(Meta {
      source: "press".to_owned(),
      pinned: true
    })
  );
  assert_eq!(post.extra, Some(json!({ "tags": ["a", "b"], "depth": { "level": 2 } })));
  assert_eq!(post.status, Status::Published);
  assert_eq!(post.published_on, Some(published_on));
  assert_eq!(post.starts_at, Some(starts_at));
  assert_eq!(post.internal_note.as_deref(), Some("not for the wire"));
  assert!(post.deleted_at.is_none());

  Ok(())
}

#[laravel::test]
async fn a_model_serializes_in_field_order(app: Application) -> laravel::Result<()> {
  app.travel_to("2026-12-01T10:20:30.987654Z".parse::<laravel::time::Timestamp>()?);
  let author = support::author("Rima", "rima").await?;
  let post = create!(Post {
    author: &author,
    title: "A promise",
    slug: "a-promise",
    price: "12.50".parse::<Decimal>()?,
    meta: (Meta {
      source: "press".to_owned(),
      pinned: false
    }),
    labels: db::Json(vec!["urgent".to_owned(), "north".to_owned()]),
    published_on: "2026-01-31".parse::<Date>()?,
    starts_at: "2026-02-01T09:30:00".parse::<DateTime>()?,
    internal_note: "hidden",
  })
  .await?;
  // A JSON list reads back as the list. `.0` or a deref gives the `Vec`.
  assert_eq!(post.labels.as_ref().map(|labels| labels.0.len()), Some(2));
  assert_eq!(Post::query().filter(Post::labels.json_contains("north")).count().await?, 1);

  // Timestamps keep whole seconds (DB_TIME_PRECISION=0) and print as RFC 3339 in UTC, without fractions. PHP prints
  // `2026-12-01T10:20:30.000000Z`. A `Decimal` prints as a JSON string. SQLite drops its trailing zeros, and MySQL
  // gives the scale of the DECIMAL(18, 2) column.
  let price = if app::testing::on_mysql() { "12.50" } else { "12.5" };
  let columns = format!(
    concat!(
      r#"{{"id":{id},"author_id":{author},"reviewed_by":null,"title":"A promise","slug":"a-promise","body":null,"#,
      r#""votes":0,"rating":null,"views":0,"price":"{price}","is_featured":false,"#,
      r#""meta":{{"source":"press","pinned":false}},"extra":null,"labels":["urgent","north"],"status":"draft","#,
      r#""published_on":"2026-01-31","starts_at":"2026-02-01T09:30:00","reviewed_at":null,"#,
      r#""created_at":"2026-12-01T10:20:30Z","updated_at":"2026-12-01T10:20:30Z","deleted_at":null"#
    ),
    id = post.id,
    author = author.id,
    price = price,
  );
  assert_eq!(serde_json::to_string(&post.without_relations())?, format!("{columns}}}"));
  assert_eq!(serde_json::to_string(&Post::find_or_fail(post.id).await?)?, format!("{columns}}}"));

  // `create!` with `author: &author` leaves the relation loaded on the returned model, so it serializes too.
  let author_json = format!(
    concat!(
      r#","author":{{"id":{author},"name":"Rima","slug":"rima","bio":null,"#,
      r#""created_at":"2026-12-01T10:20:30Z","updated_at":"2026-12-01T10:20:30Z"}}}}"#
    ),
    author = author.id,
  );
  assert_eq!(serde_json::to_string(&post)?, format!("{columns}{author_json}"));

  // A fixed scale for the wire, as PHP's `decimal:2` cast gives.
  assert_eq!(post.price.as_ref().map(|price| price.with_scale(2).to_string()), Some("12.50".to_owned()));

  // A wrapper with `#[serde(flatten)]` adds computed fields after the model's.
  let resource = serde_json::to_value(PostResource::from(post.clone()))?;
  assert_eq!(resource["is_overdue"], json!(true));
  assert_eq!(resource["display_title"], json!(format!("#{} A promise", post.id)));
  let keys: Vec<&String> = resource.as_object().expect("an object").keys().collect();
  assert_eq!(keys[0], "id");
  assert_eq!(keys[keys.len() - 2..], ["is_overdue", "display_title"]);

  Ok(())
}

#[laravel::test]
async fn update_increment_and_delete(app: Application) -> laravel::Result<()> {
  app.travel_to("2026-12-01T10:00:00Z".parse::<laravel::time::Timestamp>()?);
  let author = support::author("Rima", "rima").await?;
  let mut post = support::post(&author, "First", "first").await?;
  let created_at = post.created_at;

  app.travel(1.hour());
  update!(post {
    title: "Edited",
    status: Status::Archived,
    body: None::<String>,
  })
  .await?;
  assert_eq!(post.title, "Edited");
  assert_eq!(post.created_at, created_at);
  assert_eq!(post.updated_at.map(|at| at.to_string()), Some("2026-12-01T11:00:00Z".to_owned()));

  // An atomic increment, `votes = votes + 2` in SQL.
  update!(post { votes += 2 }).await?;
  assert_eq!(post.votes, 2);
  assert_eq!(Post::find_or_fail(post.id).await?.votes, 2);

  // A bulk update returns the number of rows.
  let changed = update!(Post::query().filter(Post::author_id.eq(author.id)) {
    is_featured: true
  })
  .await?;
  assert_eq!(changed, 1);

  // A soft delete is an update by hand, and every read filters on it.
  update!(post { deleted_at: laravel::now() }).await?;
  assert_eq!(Post::query().filter(Post::not_trashed()).count().await?, 0);
  assert_eq!(Post::query().count().await?, 1);

  // A real delete consumes the model.
  let id = post.id;
  post.delete().await?;
  assert!(Post::find(id).await?.is_none());

  Ok(())
}

#[laravel::test]
async fn typed_queries(_app: Application) -> laravel::Result<()> {
  let rima = support::author("Rima", "rima").await?;
  let omar = support::author("Omar", "omar").await?;
  // Custom states come first: `for_`, `has` and `count` return the generic factory, which has no custom states.
  let first = Post::factory()
    .published()
    .with_votes(10)
    .for_(Post::author, &rima)
    .create()
    .title("Water for Aleppo")
    .await?;
  let second = Post::factory()
    .with_votes(3)
    .for_(Post::author, &rima)
    .create()
    .title("Roads in Homs")
    .await?;
  let third = Post::factory()
    .published()
    .with_votes(7)
    .for_(Post::author, &omar)
    .create()
    .title("Aleppo airport")
    .await?;

  // where, and, or, not
  let ids = Post::query()
    .filter(Post::is_published() & Post::votes.ge(5))
    .order_by(Post::id)
    .pluck(Post::id)
    .await?;
  assert_eq!(ids, [first.id, third.id]);

  let ids = Post::query()
    .filter(Post::author_id.eq(omar.id) | (Post::votes.lt(5) & !Post::is_published()))
    .order_by(Post::id)
    .pluck(Post::id)
    .await?;
  assert_eq!(ids, [second.id, third.id]);

  // where in, null checks, like
  assert_eq!(Post::query().filter(Post::id.is_in([first.id, second.id])).count().await?, 2);
  assert_eq!(Post::query().filter(Post::id.is_not_in(vec![first.id])).count().await?, 2);
  assert_eq!(Post::query().filter(Post::published_on.is_null()).count().await?, 1);
  assert_eq!(Post::query().filter(Post::published_on.is_not_null()).count().await?, 2);
  assert_eq!(Post::query().filter(Post::title.contains("aleppo")).count().await?, 2);
  assert_eq!(Post::query().filter(Post::title.starts_with("Water")).count().await?, 1);
  assert_eq!(Post::query().filter(Post::title.like("%in%")).count().await?, 1);

  // ordering, limit, offset
  let titles = Post::query().order_by(Post::votes.desc()).limit(2).offset(1).pluck(Post::title).await?;
  assert_eq!(titles, ["Aleppo airport", "Roads in Homs"]);

  // aggregates and exists
  assert_eq!(Post::query().count().await?, 3);
  assert!(Post::query().filter(Post::votes.gt(9)).exists().await?);
  assert_eq!(Post::query().sum(Post::votes).await?, Some(20_i64));
  assert_eq!(Post::query().max(Post::votes).await?, Some(10_i32));

  // first, first or 404, find or 404
  let top = Post::query().order_by(Post::votes.desc()).first().await?;
  assert_eq!(top.map(|post| post.id), Some(first.id));
  assert_eq!(Post::first_where(Post::slug.eq(&second.slug)).await?.map(|post| post.id), Some(second.id));

  let missing = Post::query().filter(Post::votes.gt(100)).first_or_fail().await.unwrap_err();
  assert_eq!(missing.status(), StatusCode::NOT_FOUND);
  assert_eq!(missing.to_string(), "No query results for model `Post`.");

  let missing = Post::find_or_fail(0).await.unwrap_err();
  assert_eq!(missing.status(), StatusCode::NOT_FOUND);
  assert_eq!(missing.to_string(), "No query results for model `Post` with the key `0`.");

  // a subquery and a join
  let authors = Author::query().filter(Author::slug.eq("rima")).select_column(Author::id);
  assert_eq!(Post::query().filter(Post::author_id.is_in(authors)).count().await?, 2);

  let joined = Post::query()
    .join("probe_authors", Author::id.eq(Post::author_id))
    .filter(Author::name.eq("Omar"))
    .get()
    .await?;
  assert_eq!(joined.len(), 1);
  assert_eq!(joined[0].id, third.id);

  // a relationship as a query, and filtering by a relationship
  assert_eq!(rima.posts().filter(Post::is_published()).count().await?, 1);
  assert_eq!(Author::query().has_where(Author::posts, Post::votes.ge(10)).count().await?, 1);
  assert_eq!(Author::query().filter(Author::posts.count().ge(2)).count().await?, 1);

  // less or equal, between, ends with, newest first
  assert_eq!(Post::query().filter(Post::votes.le(3)).count().await?, 1);
  assert_eq!(Post::query().filter(Post::votes.between(5, 10)).count().await?, 2);
  assert_eq!(Post::query().filter(Post::title.ends_with("airport")).count().await?, 1);
  assert_eq!(Post::query().latest(Post::created_at).get().await?.len(), 3);

  // update or create: the `eq` values of the condition complete a new row, so `create!` ends with `..`
  let updated = Author::update_or_create(Author::slug.eq("rima"), create!(Author { name: "Rima K", .. })).await?;
  assert_eq!((updated.id, updated.name.as_str()), (rima.id, "Rima K"));
  let made = Author::update_or_create(Author::slug.eq("new"), create!(Author { name: "New", .. })).await?;
  assert_eq!(made.slug, "new");
  assert_eq!(Author::query().count().await?, 3);

  Ok(())
}

#[laravel::test]
async fn relations_and_counts(_app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let user = support::user().await?;
  let post = create!(Post {
    author: &author,
    reviewer: &user,
    title: "First",
    slug: "first"
  })
  .await?;
  let comment = create!(post.comments() { body: "Good", user_id: user.id }).await?;
  create!(post.comments() { body: "Better" }).await?;
  assert_eq!(comment.id.to_string().len(), 36);
  assert_eq!(comment.post_id, post.id);

  let economy = create!(Tag { name: "economy" }).await?;
  let health = create!(Tag { name: "health" }).await?;
  post.tags().attach((&economy, joined!(PostTag { pinned: true, note: "lead" }))).await?;
  post.tags().attach(&health).await?;

  let loaded = Post::query()
    .with((Post::author, Post::reviewer, Post::comments, Post::tags))
    .with_count(Post::comments)
    .find_or_fail(post.id)
    .await?;
  assert_eq!(loaded.author.name, "Rima");
  let reviewer: &Option<User> = &loaded.reviewer;
  assert_eq!(reviewer.as_ref().map(|reviewer| reviewer.id), Some(user.id));
  assert_eq!(loaded.comments.len(), 2);
  assert_eq!(loaded.comments.count(), 2);
  assert_eq!(loaded.tags.len(), 2);
  let pinned: Vec<&str> = loaded.tags.iter().filter(|tag| tag.join.pinned).map(|tag| tag.name.as_str()).collect();
  assert_eq!(pinned, ["economy"]);

  // Loaded relations serialize under their field names, a count as `<relation>_count`, a pivot as `join`.
  let json = serde_json::to_value(&loaded)?;
  assert_eq!(json["author"]["slug"], json!("rima"));
  assert_eq!(json["reviewer"]["id"], json!(user.id));
  assert_eq!(json["comments_count"], json!(2));
  assert_eq!(json["comments"].as_array().map(Vec::len), Some(2));
  assert_eq!(json["tags"][0]["join"]["pinned"], json!(true));
  assert_eq!(json["tags"][0]["join"]["note"], json!("lead"));

  // One relation, a nested relation (PHP `with('posts.comments')`), a constrained one (PHP `with(['posts' => fn ..])`).
  let one = Post::query().with(Post::author).find_or_fail(post.id).await?;
  assert_eq!(one.author.name, "Rima");
  let nested = Author::query()
    .with(Author::posts.with((Post::comments, Post::tags)))
    .find_or_fail(author.id)
    .await?;
  assert_eq!(nested.posts.len(), 1);
  assert_eq!(nested.posts[0].comments.len(), 2);
  assert_eq!(nested.posts[0].tags.len(), 2);
  let constrained = Author::query()
    .with(Author::posts.query(|posts| posts.filter(Post::slug.eq("missing"))))
    .find_or_fail(author.id)
    .await?;
  assert!(constrained.posts.is_empty());

  // `create!` left `author` and `reviewer` loaded on `post`, because it was given the models.
  assert!(post.author.is_loaded());
  assert!(!post.tags.is_loaded());

  // A model that a query returns has no relation loaded: the relation is left out of the JSON, and reading it
  // would panic.
  let mut post = Post::find_or_fail(post.id).await?;
  let bare = serde_json::to_value(&post)?;
  assert!(bare.get("author").is_none());
  assert!(!post.author.is_loaded());

  // Loading into a model that is already in hand.
  post.load(Post::tags).await?;
  assert_eq!(post.tags.len(), 2);

  // sync, detach, and the many-to-many query
  let changes = post.tags().sync([health.id]).await?;
  assert_eq!(changes.detached, [economy.id]);
  assert_eq!(post.tags().count().await?, 1);
  assert_eq!(health.posts().query().filter(Post::id.eq(post.id)).count().await?, 1);
  assert_eq!(post.tags().detach(&health).await?, 1);

  // A cascade in the migration removes the comments with the post.
  let post_id = post.id;
  post.delete().await?;
  assert_eq!(Comment::query().filter(Comment::post_id.eq(post_id)).count().await?, 0);

  Ok(())
}

#[laravel::test]
async fn raw_sql_and_the_table_builder(_app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let first = Post::factory().with_votes(5).for_(Post::author, &author).create().await?;
  let second = Post::factory().with_votes(1).for_(Post::author, &author).create().await?;

  #[derive(Debug, PartialEq, db::FromRow)]
  struct Row {
    id: i64,
    votes: i32,
  }

  // select into a struct, with a bound value
  let min = 2;
  let rows = db::query!("SELECT id, votes FROM probe_posts WHERE votes >= {min} ORDER BY id")
    .select_as::<Row>()
    .await?;
  assert_eq!(rows, [Row { id: first.id, votes: 5 }]);

  // one row, one value
  let id = second.id;
  let row: Option<Row> = db::query!("SELECT id, votes FROM probe_posts WHERE id = {id}").select_one_as().await?;
  assert_eq!(row.map(|row| row.votes), Some(1));
  let total = db::query!("SELECT COUNT(*) FROM probe_posts").scalar::<i64>().await?;
  assert_eq!(total, Some(2));

  // a list parameter and a statement that changes rows
  let ids = [first.id, second.id];
  let changed = db::query!("UPDATE probe_posts SET votes = votes + 10 WHERE id IN ({...ids})")
    .update()
    .await?;
  assert_eq!(changed, 2);

  // the table builder, without a model
  let votes: Vec<i32> = db::table("probe_posts").order_by("id").pluck("votes").await?;
  assert_eq!(votes, [15, 11]);
  let updated = db::table("probe_posts")
    .filter(col("id").eq(first.id))
    .update(values! { votes: 0, title: "Reset" })
    .await?;
  assert_eq!(updated, 1);
  let inserted = db::table("probe_tags").insert([values! { name: "a" }, values! { name: "b" }]).await?;
  assert_eq!(inserted, 2);

  Ok(())
}

#[laravel::test]
async fn transactions_commit_and_roll_back(_app: Application) -> laravel::Result<()> {
  let tag = db::transaction(async |_| {
    let tag = create!(Tag { name: "kept" }).await?;
    db::table("probe_tags").insert(values! { name: "also kept" }).await?;

    Ok(tag)
  })
  .await?;
  assert_eq!(tag.name, "kept");
  assert_eq!(Tag::query().count().await?, 2);

  // `db::query!` takes the transaction as its first argument. A query without it joins the transaction too.
  let renamed = db::transaction(async |tx| {
    db::query!(tx, "UPDATE probe_tags SET name = 'renamed' WHERE name = 'kept'")
      .update()
      .await
  })
  .await?;
  assert_eq!(renamed, 1);

  let failed: laravel::Result<()> = db::transaction(async |_| {
    create!(Tag { name: "rolled back" }).await?;

    Err(laravel::Error::msg("stop here"))
  })
  .await;
  assert!(failed.is_err());
  assert_eq!(Tag::query().count().await?, 2);

  Ok(())
}

#[laravel::test]
async fn factories_states_and_related_models(_app: Application) -> laravel::Result<()> {
  // A factory fills every required column, and makes the parent that its definition names.
  let post = Post::factory().create().await?;
  assert_eq!(post.status, Status::Draft);
  assert_eq!(Author::query().count().await?, 1);

  // A state, a count, and one shared parent.
  let author = Author::factory().create().await?;
  let posts = Post::factory().published().count(3).for_(Post::author, &author).create().await?;
  assert_eq!(posts.len(), 3);
  assert!(posts.iter().all(|post| post.status == Status::Published && post.author_id == author.id));

  // Children with their parent, loaded on the returned model.
  let author = Author::factory().has(Author::posts, Post::factory().count(2)).create().await?;
  assert_eq!(author.posts.len(), 2);

  // Overrides, checked like any `create!`.
  let user = create!(User::factory() { name: "Rima", role: "superadmin" }).await?;
  assert_eq!(user.role, "superadmin");
  assert_eq!(support::user().await?.role, "user");

  Ok(())
}

#[laravel::test]
async fn a_seeder_runs_in_a_test(app: Application) -> laravel::Result<()> {
  app.seed(probe_tags).await;
  app.seed(probe_tags).await;

  let names = Tag::query().order_by(Tag::name).pluck(Tag::name).await?;
  assert_eq!(names, ["economy", "health", "transit"]);

  Ok(())
}

#[laravel::test]
async fn pagination_bodies(app: Application) -> laravel::Result<()> {
  app.travel_to("2026-12-01T10:20:30Z".parse::<laravel::time::Timestamp>()?);
  let author = support::author("Rima", "rima").await?;
  for number in 1..=5 {
    create!(Post {
      author: &author,
      title: format!("Post {number}"),
      slug: format!("post-{number}"),
      votes: number,
    })
    .await?;
  }

  // Page-based: the Laravel shape, key for key.
  let page = app.get("/api/probe/v1/posts?per_page=2&page=2&sort=votes").await;
  page
    .assert_ok()
    .assert_json_path("current_page", 2)
    .assert_json_path("data.0.title", "Post 3")
    .assert_json_path("first_page_url", "http://localhost/api/probe/v1/posts?per_page=2&sort=votes&page=1")
    .assert_json_path("from", 3)
    .assert_json_path("last_page", 3)
    .assert_json_path("last_page_url", "http://localhost/api/probe/v1/posts?per_page=2&sort=votes&page=3")
    .assert_json_path("next_page_url", "http://localhost/api/probe/v1/posts?per_page=2&sort=votes&page=3")
    .assert_json_path("path", "http://localhost/api/probe/v1/posts")
    .assert_json_path("per_page", 2)
    .assert_json_path("prev_page_url", "http://localhost/api/probe/v1/posts?per_page=2&sort=votes&page=1")
    .assert_json_path("to", 4)
    .assert_json_path("total", 5)
    .assert_json_count_at("links", 5);
  let body = page.json();
  let keys: Vec<&String> = body.as_object().expect("an object").keys().collect();
  assert_eq!(
    keys,
    [
      "current_page",
      "data",
      "first_page_url",
      "from",
      "last_page",
      "last_page_url",
      "links",
      "next_page_url",
      "path",
      "per_page",
      "prev_page_url",
      "to",
      "total"
    ]
  );
  assert_eq!(
    body["links"][0],
    json!({ "url": "http://localhost/api/probe/v1/posts?per_page=2&sort=votes&page=1", "label": "&laquo; Previous", "page": 1, "active": false })
  );
  assert_eq!(
    body["links"][2],
    json!({ "url": "http://localhost/api/probe/v1/posts?per_page=2&sort=votes&page=2", "label": "2", "page": 2, "active": true })
  );

  // The whole body of a first and only page, byte for byte.
  let only = app.get("/api/probe/v1/posts?per_page=10").await;
  let rows = serde_json::to_string(&Post::query().order_by(Post::id.desc()).get().await?)?;
  assert_eq!(
    only.text(),
    format!(
      concat!(
        r#"{{"current_page":1,"data":{rows},"#,
        r#""first_page_url":"http://localhost/api/probe/v1/posts?per_page=10&page=1","from":1,"last_page":1,"#,
        r#""last_page_url":"http://localhost/api/probe/v1/posts?per_page=10&page=1","#,
        r#""links":[{{"url":null,"label":"&laquo; Previous","page":null,"active":false}},"#,
        r#"{{"url":"http://localhost/api/probe/v1/posts?per_page=10&page=1","label":"1","page":1,"active":true}},"#,
        r#"{{"url":null,"label":"Next &raquo;","page":null,"active":false}}],"#,
        r#""next_page_url":null,"path":"http://localhost/api/probe/v1/posts","per_page":10,"prev_page_url":null,"#,
        r#""to":5,"total":5}}"#
      ),
      rows = rows,
    )
  );

  // A page of resources keeps the page keys and maps each row.
  app
    .get("/api/probe/v1/posts/resources?page=2")
    .await
    .assert_ok()
    .assert_json_path("current_page", 2)
    .assert_json_path("total", 5)
    .assert_json_path("data.0.title", "Post 3")
    .assert_json_path("data.0.is_overdue", false)
    .assert_json_path_where("data.0.display_title", |title: String| title.ends_with(" Post 3"));

  // Simple: no total, no last page, no links.
  let simple = app.get("/api/probe/v1/posts/simple?page=3").await;
  let body = simple.json();
  let keys: Vec<&String> = body.as_object().expect("an object").keys().collect();
  assert_eq!(
    keys,
    [
      "current_page",
      "current_page_url",
      "data",
      "first_page_url",
      "from",
      "next_page_url",
      "path",
      "per_page",
      "prev_page_url",
      "to"
    ]
  );
  simple
    .assert_json_path("current_page", 3)
    .assert_json_count_at("data", 1)
    .assert_json_path("from", 5)
    .assert_json_path("to", 5)
    .assert_json_path("next_page_url", json!(null))
    .assert_json_path("prev_page_url", "http://localhost/api/probe/v1/posts/simple?page=2");

  // The PHP app's envelope, built from the paginator's accessors.
  let envelope = app.get("/api/probe/v1/posts/envelope?page=3").await;
  envelope.assert_ok().assert_json_count_at("data", 1).assert_json_path(
    "meta",
    json!({ "pagination": { "current_page": 3, "last_page": 3, "per_page": 2, "total": 5 } }),
  );

  // A page past the end is an empty page, not a 404.
  let past = app.get("/api/probe/v1/posts?page=9").await;
  past
    .assert_ok()
    .assert_json_count_at("data", 0)
    .assert_json_path("from", json!(null))
    .assert_json_path("to", json!(null));

  Ok(())
}

#[laravel::test]
async fn handlers_that_write(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let user = support::user().await?;
  let tag = create!(Tag { name: "economy" }).await?;

  // create from a fill struct, with the pivot rows attached after it
  let created = app
    .post("/api/probe/v1/posts")
    .acting_as(&user)
    .json(json!({ "title": "Written", "slug": "written", "author_id": author.id, "tag_ids": [tag.id], "votes": 99 }))
    .await;
  created
    .assert_created()
    .assert_json_path("title", "Written")
    .assert_json_path("reviewed_by", user.id)
    // `votes` is not a field of the fill struct, so the request cannot set it.
    .assert_json_path("votes", 0);
  let id = created.json()["id"].as_i64().expect("an id");
  app
    .assert_database_has("probe_post_tag", json!({ "post_id": id, "tag_id": tag.id, "pinned": false }))
    .await;

  // an eager-loaded record
  let full = app.get(format!("/api/probe/v1/posts/{id}/full")).await;
  full
    .assert_ok()
    .assert_json_path("author.name", "Rima")
    .assert_json_path("comments_count", 0)
    .assert_json_path("tags.0.name", "economy");

  // an increment, a comment through the relation, a pivot row with columns
  assert_eq!(wire(&app.post(format!("/api/probe/v1/posts/{id}/vote")).await), r#"200 {"votes":1}"#);
  app
    .post(format!("/api/probe/v1/posts/{id}/comments"))
    .json(json!({ "body": "A comment" }))
    .await
    .assert_created()
    .assert_json_path("post_id", id);
  let other = create!(Tag { name: "health" }).await?;
  assert_eq!(
    wire(&app.post(format!("/api/probe/v1/posts/{id}/tags/{}", other.id)).await),
    r#"200 {"tags":2}"#
  );

  // raw SQL totals
  let stats = app.get("/api/probe/v1/posts/stats?min_votes=1").await;
  stats.assert_ok().assert_exact_json(json!({
    "totals": [{ "author": "Rima", "posts": 1, "votes": 1 }],
    "total": 1,
    "titles": [["Rima", "Written"]],
  }));

  // a soft delete and a restore
  app.delete(format!("/api/probe/v1/posts/{id}")).await.assert_no_content();
  app.get(format!("/api/probe/v1/posts/{id}/full")).await.assert_not_found();
  app
    .post(format!("/api/probe/v1/posts/{id}/restore"))
    .await
    .assert_ok()
    .assert_json_path("deleted_at", json!(null));

  Ok(())
}

#[laravel::test]
async fn a_string_key(app: Application) -> laravel::Result<()> {
  let sector = create!(Sector {
    id: "economy",
    label: "الاقتصاد"
  })
  .await?;
  assert!(sector.is_active);
  assert_eq!(sector.order_column, 0);

  assert_eq!(Sector::find("economy").await?.map(|sector| sector.label), Some("الاقتصاد".to_owned()));
  assert!(Sector::find("missing").await?.is_none());
  assert_eq!(Sector::find_many(["economy".to_owned(), "health".to_owned()]).await?.len(), 1);

  // Route model binding by a string key, with Arabic text on the wire as it is.
  let response = app.get("/api/probe/sectors/economy").await;
  response
    .assert_ok()
    .assert_json_path("id", "economy")
    .assert_json_path("label", "الاقتصاد");
  assert!(response.text().contains("\"label\":\"الاقتصاد\""), "{}", response.text());
  app.get("/api/probe/sectors/missing").await.assert_not_found();

  Ok(())
}

#[laravel::test]
async fn hooks_and_model_events(_app: Application) -> laravel::Result<()> {
  // The `creating` hook changes the draft before the insert.
  let tag = create!(Tag { name: "  Health " }).await?;
  assert_eq!(tag.name, "health");

  // The `Created<Tag>` listener ran after the insert.
  assert_eq!(laravel::cache::get::<String>("probe:tags:last").await?, Some("health".to_owned()));

  // A write that is not on a model skips hooks and events.
  db::table("probe_tags").insert(values! { name: "  RAW " }).await?;
  assert_eq!(Tag::query().filter(Tag::name.eq("  RAW ")).count().await?, 1);
  assert_eq!(laravel::cache::get::<String>("probe:tags:last").await?, Some("health".to_owned()));

  // The `deleting` hook refuses with a status.
  let protected = create!(Tag { name: "protected" }).await?;
  let refused = protected.delete().await.unwrap_err();
  assert_eq!(refused.status(), StatusCode::CONFLICT);
  assert_eq!(Tag::query().filter(Tag::name.eq("protected")).count().await?, 1);
  tag.delete().await?;

  Ok(())
}
