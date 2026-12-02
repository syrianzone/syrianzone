use laravel::db::{self, col, seeder};
use laravel::http::{Created, NoContent};
use laravel::model::{create, joined, update};
use laravel::pagination::{Paginator, SimplePaginator};
use laravel::prelude::*;
use laravel::time::Timestamp;
use serde::Serialize;
use serde_json::{Value, json};

use super::models::{Author, Comment, Post, PostResource, PostTag, Status, Tag};
use super::validation::UpdatePost;
use crate::models::user::User;

// ***** lists and pagination *****

#[laravel::query]
pub struct PostsQuery {
  pub q: Option<String>,
  pub status: Option<Status>,
  #[validate(one_of("votes", "title", "newest"))]
  pub sort: Option<String>,
  #[default = 2]
  #[validate(min_value(1), max_value(100))]
  pub per_page: u32,
}

/// PHP `Post::query()->when(..)->orderBy($allowed[$sort])->paginate($perPage)`.
pub async fn index(Query(query): Query<PostsQuery>) -> laravel::Result<Json<Paginator<Post>>> {
  // The sort column comes from an allow-list. `asc()` and `desc()` of any column give the same `Order` type.
  let order = match query.sort.as_deref() {
    Some("votes") => Post::votes.desc(),
    Some("title") => Post::title.asc(),
    _ => Post::id.desc(),
  };

  let posts = Post::query()
    .filter(Post::not_trashed())
    .filter(query.status.map(|status| Post::status.eq(status)))
    .filter(query.q.as_deref().map(|q| Post::title.contains(q)))
    .order_by(order)
    .order_by(Post::id)
    .paginate(u64::from(query.per_page))
    .await?
    .with_query_string();

  Ok(Json(posts))
}

/// PHP API resources over a page: `map` turns each model into the shape of the wire and keeps the page data.
pub async fn resources() -> laravel::Result<Json<Paginator<PostResource>>> {
  let posts = Post::query()
    .filter(Post::not_trashed())
    .order_by(Post::id)
    .paginate(2)
    .await?
    .map(PostResource::from);

  Ok(Json(posts))
}

pub async fn simple() -> laravel::Result<Json<SimplePaginator<Post>>> {
  let posts = Post::query().order_by(Post::id).simple_paginate(2).await?;

  Ok(Json(posts))
}

/// The PHP app's own envelope: `{data, meta: {pagination: {current_page, last_page, per_page, total}}}`.
pub async fn envelope() -> laravel::Result<Json<Value>> {
  let page = Post::query().filter(Post::not_trashed()).order_by(Post::id).paginate(2).await?;

  Ok(Json(json!({
    "data": page.items(),
    "meta": {
      "pagination": {
        "current_page": page.current_page(),
        "last_page": page.last_page(),
        "per_page": page.per_page(),
        "total": page.total(),
      },
    },
  })))
}

// ***** one record, with relations and computed fields *****

pub async fn show(Params(id): Params<i64>) -> laravel::Result<Json<Post>> {
  let post = Post::query()
    .with((Post::author, Post::comments, Post::tags))
    .with_count(Post::comments)
    .filter(Post::not_trashed())
    .find_or_fail(id)
    .await?;

  Ok(Json(post))
}

pub async fn resource(post: Post) -> Json<PostResource> {
  Json(post.into())
}

// ***** writes *****

#[laravel::input(fills = Post)]
#[validate(authenticated)]
pub struct StorePost {
  #[validate(required, max_length(200))]
  pub title: String,
  #[validate(required, max_length(100), unique(Post::slug))]
  pub slug: String,
  pub body: Option<String>,
  #[validate(required, exists(Author::id))]
  pub author_id: i64,
  #[fill(skip)]
  #[serde(default)]
  #[validate(max_items(5), each(exists(Tag::id)))]
  pub tag_ids: Vec<i64>,
}

pub async fn store(Authenticated(user): Authenticated<User>, Valid(input): Valid<StorePost>) -> laravel::Result<Created<Post>> {
  let post = create!(Post {
    reviewed_by: user.id,
    ..&input
  })
  .await?;

  post.tags().attach(&input.tag_ids).await?;

  Ok(Created(post))
}

/// PATCH: `Sometimes` fields that the request left out keep their column values.
pub async fn update(mut post: Post, Valid(input): Valid<UpdatePost>) -> laravel::Result<Json<Post>> {
  update!(post { ..input }).await?;

  Ok(Json(post))
}

/// A soft delete by hand: the framework has no `SoftDeletes`.
pub async fn destroy(mut post: Post) -> laravel::Result<NoContent> {
  update!(post { deleted_at: laravel::now() }).await?;

  Ok(NoContent)
}

pub async fn restore(mut post: Post) -> laravel::Result<Json<Post>> {
  update!(post {
    deleted_at: None::<Timestamp>
  })
  .await?;

  Ok(Json(post))
}

pub async fn vote(mut post: Post) -> laravel::Result<Json<Value>> {
  update!(post { votes += 1 }).await?;

  Ok(Json(json!({ "votes": post.votes })))
}

pub async fn tag(post: Post, Params(params): Params<TagParams>) -> laravel::Result<Json<Value>> {
  let tag = Tag::find_or_fail(params.tag).await?;

  post
    .tags()
    .attach((
      &tag,
      joined!(PostTag {
        pinned: true,
        note: "from the probe"
      }),
    ))
    .await?;

  Ok(Json(json!({ "tags": post.tags().count().await? })))
}

#[derive(serde::Deserialize)]
pub struct TagParams {
  pub tag: i64,
}

// ***** raw SQL and the table builder *****

#[derive(Debug, Serialize, db::FromRow)]
pub struct AuthorTotal {
  pub author: String,
  pub posts: i64,
  pub votes: i64,
}

pub async fn stats(Query(query): Query<StatsQuery>) -> laravel::Result<Json<Value>> {
  let min_votes = query.min_votes;

  // `db::query!` binds each `{name}`. It takes names and fields only, so compute anything else first.
  let totals = db::query!(
    "SELECT a.name AS author, COUNT(p.id) AS posts, COALESCE(SUM(p.votes), 0) AS votes
     FROM probe_authors a
     LEFT JOIN probe_posts p ON p.author_id = a.id AND p.deleted_at IS NULL AND p.votes >= {min_votes}
     GROUP BY a.id, a.name
     ORDER BY a.name"
  )
  .select_as::<AuthorTotal>()
  .await?;

  let total = db::query!("SELECT COUNT(*) FROM probe_posts WHERE deleted_at IS NULL")
    .scalar::<i64>()
    .await?
    .unwrap_or(0);

  // The same join with the table builder.
  let titles: Vec<(String, String)> = db::table("probe_posts as p")
    .join("probe_authors as a", col("a.id").eq(col("p.author_id")))
    .filter(col("p.deleted_at").is_null())
    .select(["a.name", "p.title"])
    .order_by("p.id")
    .get()
    .await?;

  Ok(Json(json!({ "totals": totals, "total": total, "titles": titles })))
}

#[laravel::query]
pub struct StatsQuery {
  #[default = 0]
  pub min_votes: i64,
}

pub async fn comment(post: Post, Valid(input): Valid<StoreComment>) -> laravel::Result<Created<Comment>> {
  let comment = create!(post.comments() { ..input }).await?;

  Ok(Created(comment))
}

#[laravel::input(fills = Comment)]
#[validate(anyone)]
pub struct StoreComment {
  #[validate(required, max_length(500))]
  pub body: String,
}

// ***** a seeder *****

/// Any `#[seeder]` function in a declared module is found. Tests run it with `app.seed(tags)`.
#[seeder]
pub async fn probe_tags() -> laravel::Result<()> {
  for name in ["economy", "health", "transit"] {
    Tag::first_or_create(Tag::name.eq(name), create!(Tag { .. })).await?;
  }

  Ok(())
}
