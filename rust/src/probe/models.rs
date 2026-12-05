use laravel::db::{self, Condition};
use laravel::model::{BelongsTo, BelongsToMany, Draft, Faker, HasMany, Hooks, IntoCreate, create, factory, join_row, model};
use laravel::numeric::Decimal;
use laravel::prelude::*;
use laravel::str::Uuid;
use laravel::time::Timestamp;
use laravel::time::civil::{Date, DateTime};
use serde::{Deserialize, Serialize};

use crate::models::user::User;

// ***** casts *****

/// An enum column. The stored text is the Serde name, so `Status::Published` is `published`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Enum)]
#[serde(rename_all = "snake_case")]
pub enum Status {
  Draft,
  Published,
  Archived,
}

/// A JSON column with a fixed shape (PHP: `'meta' => 'array'` read as an object).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, db::Json)]
pub struct Meta {
  pub source: String,
  pub pinned: bool,
}

// ***** models *****

#[model(table = "probe_authors")]
pub struct Author {
  pub id: i64,
  pub name: String,
  pub slug: String,
  pub bio: Option<String>,
  pub created_at: Option<Timestamp>,
  pub updated_at: Option<Timestamp>,

  #[has_many]
  pub posts: HasMany<Post>,
}

#[model(table = "probe_posts")]
pub struct Post {
  pub id: i64,
  pub author_id: i64,
  pub reviewed_by: Option<i64>,
  pub title: String,
  pub slug: String,
  pub body: Option<String>,
  #[default]
  pub votes: i32,
  pub rating: Option<i16>,
  #[default]
  pub views: i64,
  pub price: Option<Decimal>,
  #[default]
  pub is_featured: bool,
  pub meta: Option<Meta>,
  pub extra: Option<serde_json::Value>,
  // A JSON list or map without a struct of its own (PHP: `'labels' => 'array'`). `db::Json(vec![..])` builds it.
  pub labels: Option<db::Json<Vec<String>>>,
  #[default]
  pub status: Status,
  pub published_on: Option<Date>,
  pub starts_at: Option<DateTime>,
  pub reviewed_at: Option<Timestamp>,
  // PHP `$hidden`: the column is read and written, and never serialized.
  #[serde(skip)]
  pub internal_note: Option<String>,
  pub created_at: Option<Timestamp>,
  pub updated_at: Option<Timestamp>,
  pub deleted_at: Option<Timestamp>,

  #[belongs_to]
  pub author: BelongsTo<Author>,
  #[belongs_to(foreign_key = "reviewed_by")]
  pub reviewer: BelongsTo<Option<User>>,
  #[has_many]
  pub comments: HasMany<Comment>,
  #[belongs_to_many]
  pub tags: BelongsToMany<Tag, PostTag>,
}

impl Post {
  /// The framework has no soft deletes. Every query that PHP ran through the `SoftDeletes` scope adds this.
  pub fn not_trashed() -> Condition {
    Post::deleted_at.is_null()
  }

  pub fn is_published() -> Condition {
    Post::status.eq(Status::Published)
  }
}

/// A model with a UUID key. `create!` makes a version 7 UUID when the key is left out.
#[model(table = "probe_comments")]
pub struct Comment {
  pub id: Uuid,
  pub post_id: i64,
  pub user_id: Option<i64>,
  pub body: String,
  #[default]
  pub approved: bool,
  pub created_at: Timestamp,
  pub updated_at: Timestamp,

  #[belongs_to]
  pub post: BelongsTo<Post>,
}

/// A model with a string key (PHP `$keyType = 'string'`, `$incrementing = false`). `create!` must be given the key.
#[model(table = "probe_sectors")]
pub struct Sector {
  pub id: String,
  pub label: String,
  #[default]
  pub order_column: i32,
  #[default]
  pub is_active: bool,
  pub created_at: Option<Timestamp>,
  pub updated_at: Option<Timestamp>,
}

/// A model without timestamps, and with hooks (PHP: an observer, or `static::creating(..)` in `booted`).
#[model(table = "probe_tags", hooks)]
pub struct Tag {
  pub id: i64,
  pub name: String,

  #[belongs_to_many]
  pub posts: BelongsToMany<Post, PostTag>,
}

impl Hooks for Tag {
  /// Runs before the insert. No model exists yet, so the hook reads and writes the draft's columns.
  async fn creating(tag: &mut Draft<Self>) -> laravel::Result<()> {
    if let Some(name) = tag.get(Tag::name).map(|name| name.trim().to_lowercase()) {
      tag.set(Tag::name, name);
    }

    Ok(())
  }

  /// Runs before the delete. An error stops it.
  async fn deleting(&self) -> laravel::Result<()> {
    laravel::abort_if(self.name == "protected", 409)
  }
}

/// The pivot columns of `probe_post_tag`. Both sides of the relation name it as their second type parameter.
#[join_row(table = "probe_post_tag")]
pub struct PostTag {
  #[default]
  pub pinned: bool,
  pub note: Option<String>,
  pub created_at: Option<Timestamp>,
  pub updated_at: Option<Timestamp>,
}

// ***** computed fields *****

/// PHP `$appends`: a model has no computed fields, so a wrapper adds them. The model's keys come first, in field
/// order, then the keys of the wrapper.
#[derive(Serialize)]
pub struct PostResource {
  #[serde(flatten)]
  pub post: Post,
  pub is_overdue: bool,
  pub display_title: String,
}

impl From<Post> for PostResource {
  fn from(post: Post) -> Self {
    Self {
      is_overdue: post.published_on.is_some_and(|date| date < laravel::time::today()),
      display_title: format!("#{} {}", post.id, post.title),
      post,
    }
  }
}

// ***** factories *****

#[factory(Author)]
pub struct AuthorFactory;

impl AuthorFactory {
  fn definition(fake: &mut Faker) -> impl IntoCreate<Author> {
    create!(Author {
      name: fake.name(),
      slug: fake.unique().slug(),
    })
  }
}

#[factory(Post)]
pub struct PostFactory;

impl PostFactory {
  fn definition(fake: &mut Faker) -> impl IntoCreate<Post> {
    create!(Post {
      author: Author::factory(),
      title: fake.sentence(),
      slug: fake.unique().slug(),
      body: fake.paragraph(),
    })
  }

  pub fn published(self) -> Self {
    self.state(|post, _| post.status(Status::Published).published_on(laravel::time::today()))
  }

  pub fn with_votes(self, votes: i32) -> Self {
    self.state(move |post, _| post.votes(votes))
  }
}

#[factory(Comment)]
pub struct CommentFactory;

impl CommentFactory {
  fn definition(fake: &mut Faker) -> impl IntoCreate<Comment> {
    create!(Comment {
      post: Post::factory(),
      body: fake.sentence(),
    })
  }
}

#[factory(Tag)]
pub struct TagFactory;

impl TagFactory {
  fn definition(fake: &mut Faker) -> impl IntoCreate<Tag> {
    create!(Tag { name: fake.unique().word() })
  }
}
