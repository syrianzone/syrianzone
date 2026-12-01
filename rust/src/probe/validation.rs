use laravel::http::{Created, UploadedFile};
use laravel::model::create;
use laravel::prelude::*;
use laravel::time::Timestamp;
use laravel::time::civil::Date;
use laravel::validation::{Field, Rule, RuleError, Rules, Sometimes, ValidRequest, Validate, ValidatesRequest, ValidationRule, invalid};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::auth::PostPolicy;
use super::models::{Author, Post, Sector, Status};
use crate::models::User;

// ***** a custom rule *****

/// A custom rule is any expression in `#[validate(..)]`. Nothing registers it.
pub struct Slug;

impl ValidationRule for Slug {
  async fn validate(&self, field: &Field<'_>) -> Result<(), RuleError> {
    match field.value.and_then(|value| value.as_str()) {
      Some(value) if value.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-') => Ok(()),
      _ => Err(field.reject("The :attribute field must be a slug.")),
    }
  }
}

// ***** the common rules *****

#[derive(Clone, Copy, Debug, Serialize, Deserialize, Enum)]
#[serde(rename_all = "snake_case")]
pub enum Venue {
  Speech,
  PressConference,
}

/// PHP: `$request->validate([...])` on a JSON body. `anyone` is the authorization: it is mandatory.
#[laravel::input]
#[validate(anyone)]
pub struct StoreItem {
  // 'required|string|max:200'
  #[validate(required, max_length(200))]
  pub title: String,
  // 'nullable|string|max:1000'
  #[validate(max_length(1000))]
  pub summary: Option<String>,
  // 'required|integer|min:1|max:114'
  #[validate(required, min_value(1), max_value(114))]
  pub surah: u16,
  // 'nullable|integer|min:0|max:5'
  #[validate(min_value(0), max_value(5))]
  pub rating: Option<i32>,
  // 'boolean', absent means false
  #[serde(default)]
  pub is_featured: bool,
  // 'required|in:draft,published,archived', kept as a string
  #[validate(required, one_of("draft", "published", "archived"))]
  pub status: String,
  // 'required|in:speech,press_conference', decoded into an enum
  pub venue: Venue,
  // 'required|email'
  #[validate(required, email)]
  pub email: String,
  // 'nullable|url'
  #[validate(url)]
  pub website: Option<String>,
  // 'nullable|regex:/^[A-Z]{2}-[0-9]{3}$/'. Rust regex syntax, no delimiters, anchors are \A and \z.
  #[validate(regex(r"\A[A-Z]{2}-[0-9]{3}\z"))]
  pub code: Option<String>,
  // 'nullable|date', decoded into a date
  pub published_on: Option<Date>,
  // 'nullable|date_format:Y-m-d', kept as a string
  #[validate(date_format("%Y-%m-%d"))]
  pub statement_date: Option<String>,
  // 'nullable|date' with a time, RFC 3339 with an offset
  pub starts_at: Option<Timestamp>,
  // 'required|array|min:1|max:3' and 'sources.*.url' rules, from the nested struct
  #[validate(required, min_items(1), max_items(3))]
  pub sources: Vec<SourceInput>,
  // 'array|max:5', 'tags.*' => 'required|string|max:20|distinct'
  #[serde(default)]
  #[validate(max_items(5), distinct, each(required, max_length(20)))]
  pub tags: Vec<String>,
  // 'required|exists:probe_authors,id'
  #[validate(required, exists(Author::id))]
  pub author_id: i64,
  // 'required|unique:probe_posts,slug' and a custom rule
  #[validate(bail, required, max_length(100), Slug, unique(Post::slug))]
  pub slug: String,
  // 'nullable|exists:probe_tags,name', by table and column names
  #[validate(exists("probe_tags", "name"))]
  pub tag_name: Option<String>,
}

/// A nested object. It needs no authorization of its own.
#[laravel::input]
pub struct SourceInput {
  #[validate(required, url)]
  pub url: String,
  #[validate(max_length(50))]
  pub label: Option<String>,
  #[serde(default)]
  pub is_primary: bool,
}

pub async fn store(Valid(input): Valid<StoreItem>) -> Created<Value> {
  Created(json!({
    "title": input.title,
    "summary": input.summary,
    "surah": input.surah,
    "rating": input.rating,
    "is_featured": input.is_featured,
    "status": input.status,
    "venue": input.venue,
    "email": input.email,
    "website": input.website,
    "code": input.code,
    "published_on": input.published_on,
    "statement_date": input.statement_date,
    "starts_at": input.starts_at,
    "sources": input.sources.iter().map(|source| json!({
      "url": source.url,
      "label": source.label,
      "is_primary": source.is_primary,
    })).collect::<Vec<_>>(),
    "tags": input.tags,
    "author_id": input.author_id,
    "slug": input.slug,
    "tag_name": input.tag_name,
  }))
}

// ***** the authorization forms *****

/// `authenticated`: a guest gets what `Authenticate` gives a guest.
#[laravel::input]
#[validate(authenticated)]
pub struct UpdateProfile {
  #[validate(required, max_length(255))]
  pub name: String,
}

pub async fn update_profile(Valid(input): Valid<UpdateProfile>) -> Json<Value> {
  Json(json!({ "name": input.name }))
}

/// `authorize(Policy::method, route("param"))`: the policy decides, with the model that the route parameter names.
/// `Sometimes` fields are for PATCH: a field that the request leaves out keeps its value.
#[laravel::input(fills = Post)]
#[validate(authorize(PostPolicy::update, route("post")))]
pub struct UpdatePost {
  #[validate(required, max_length(200))]
  pub title: Sometimes<String>,
  #[validate(max_length(5000))]
  pub body: Sometimes<Option<String>>,
  // 'unique:probe_posts,slug,' . $post->id
  #[validate(required, Slug, unique(Post::slug, ignore = route("post")))]
  pub slug: Sometimes<String>,
}

/// A hand-written `ValidatesRequest`: `authorize` is required, `rules` adds rules that depend on the request.
#[laravel::input]
pub struct ReviewPost {
  #[validate(required, one_of("approve", "reject"))]
  pub verdict: String,
  pub reason: Option<String>,
}

impl ValidatesRequest for ReviewPost {
  async fn authorize(request: &Request) -> laravel::Result<bool> {
    let user = request.user::<User>().await?;

    Ok(user.is_some_and(|user| user.role == "superadmin"))
  }

  async fn rules(&self, _request: &Request, rules: Rules) -> laravel::Result<Rules> {
    if self.verdict == "reject" {
      return Ok(rules.field("reason", [Rule::required(), Rule::min_length(10)]));
    }

    Ok(rules)
  }
}

pub async fn review(post: Post, Valid(input): Valid<ReviewPost>) -> Json<Value> {
  Json(json!({ "post": post.id, "verdict": input.verdict, "reason": input.reason }))
}

// ***** validating in the handler *****

#[laravel::input]
#[validate(anyone)]
pub struct Coupon {
  #[validate(required, max_length(20))]
  pub code: String,
}

/// `request.validate()` is `Valid<T>` done by hand, and `invalid!` adds an error after the rules passed.
pub async fn manual(request: Request) -> laravel::Result<Json<Value>> {
  let input: Coupon = request.validate().await?;

  if input.code == "TAKEN" {
    invalid!(code => "The code is already taken.");
  }

  Ok(Json(json!({ "code": input.code, "ip": request.ip().to_string() })))
}

/// `ValidRequest<T>` gives the validated input and the request together.
pub async fn with_request(input: ValidRequest<Coupon>) -> Json<Value> {
  Json(json!({ "code": input.code, "agent": input.request().header("user-agent") }))
}

// ***** messages in Arabic *****

/// The framework has English messages only, and no translation file. A rule takes its message with `.message(..)`,
/// a field takes its display name with `label`, and `invalid` words a value of the wrong type. All three are string
/// literals. `:attribute`, `:max`, `:min` and the other placeholders work as in PHP.
pub const SECTOR_ICONS: [&str; 3] = ["coins", "heart", "bus"];

#[laravel::input(fills = Sector)]
#[validate(anyone)]
pub struct StoreSector {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(32).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    unique("probe_sectors", "id").message("قيمة :attribute مستخدمة من قبل."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
  // A message of its own, without a placeholder (PHP: 'label.required' => '...').
  #[validate(required.message("اكتب اسم القطاع"))]
  pub label: String,
  // A rule built from a constant list is a rule expression, not a built-in name.
  #[fill(skip)]
  #[validate(Rule::one_of(SECTOR_ICONS).message("حقل :attribute غير صالح."), label = "الأيقونة")]
  pub icon: Option<String>,
  // `Sometimes`: a request that leaves the field out leaves the column to its database default.
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    label = "الترتيب",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub order_column: Sometimes<i32>,
  #[fill(skip)]
  #[serde(default)]
  #[validate(
    max_items(2).message("حقل :attribute يجب ألا يحتوي على أكثر من :max عناصر."),
    each(max_length(5).message("حقل :attribute يجب ألا يتجاوز :max حرفاً.")).label("الوسم"),
    label = "الوسوم"
  )]
  pub tags: Vec<String>,
}

pub async fn store_sector(Valid(input): Valid<StoreSector>) -> laravel::Result<Created<Sector>> {
  let sector = create!(Sector { ..input }).await?;

  Ok(Created(sector))
}

// ***** a query string validated strictly *****

/// PHP validated query filters with `$request->validate()` and answered 422 for a bad one. `Query<T>` drops a bad
/// optional value without a word. This helper runs the struct's rules over the raw query string first, so a bad
/// value is a 422 with the struct's messages, and then decodes the struct as `Query<T>` does.
pub async fn strict_query<T>(request: &Request) -> laravel::Result<T>
where
  T: serde::de::DeserializeOwned + laravel::http::QueryInput + Send,
{
  let pairs: Vec<(String, String)> = serde_urlencoded::from_str(request.uri().query().unwrap_or_default())?;
  let mut input = serde_json::Map::new();
  for (key, value) in pairs {
    // `tags[]=a&tags[]=b` is a list. Any other key is a single value, and the last one wins.
    match key.strip_suffix("[]") {
      Some(list) => {
        let entry = input.entry(list.to_owned()).or_insert_with(|| json!([]));
        if let Some(items) = entry.as_array_mut() {
          items.push(Value::String(value));
        }
      }
      None => {
        input.insert(key, Value::String(value));
      }
    }
  }

  T::declared_rules().validate(&input).await?;

  request.query::<T>().await
}

#[laravel::query]
pub struct StrictFilters {
  #[validate(max_length(5).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), label = "البحث")]
  pub q: Option<String>,
  #[default = 10]
  #[validate(min_value(1), max_value(50))]
  pub limit: u32,
  #[validate(one_of("newest", "votes"))]
  pub sort: Option<String>,
  #[default]
  #[validate(max_items(2), each(max_length(3)))]
  pub tags: Vec<String>,
}

pub async fn strict_search(request: Request) -> laravel::Result<Json<Value>> {
  let filters: StrictFilters = strict_query(&request).await?;

  Ok(Json(json!({
    "q": filters.q,
    "limit": filters.limit,
    "sort": filters.sort,
    "tags": filters.tags,
  })))
}

// ***** an uploaded file *****

/// PHP: `'avatar' => 'required|image|max:2048'`. The request is `multipart/form-data`.
#[laravel::input]
#[validate(anyone)]
pub struct UploadAvatar {
  #[validate(required, image, max_kilobytes(2048))]
  pub avatar: UploadedFile,
  #[validate(max_length(100))]
  pub caption: Option<String>,
}

pub async fn upload(Valid(form): Valid<UploadAvatar>) -> laravel::Result<Json<Value>> {
  // `store` gives the file a random name. `store_as` takes the name.
  let path = form.avatar.store("avatars").disk("public").await?;

  Ok(Json(json!({
    "path": path,
    "size": form.avatar.size(),
    "client_name": form.avatar.client_name(),
    "content_type": form.avatar.content_type(),
    "extension": form.avatar.extension(),
    "caption": form.caption,
  })))
}

// ***** the query string *****

#[derive(Clone, Copy, Debug, Serialize, Deserialize, Enum)]
#[serde(rename_all = "snake_case")]
pub enum Sort {
  Newest,
  Votes,
}

/// A field without `Option` or `#[default]` is required: a missing or invalid value is a 400. Every other field falls
/// back when its value is missing, blank or invalid.
#[laravel::query]
pub struct SearchQuery {
  #[validate(min_length(2))]
  pub q: String,
  #[default = 10]
  #[validate(min_value(1), max_value(50))]
  pub limit: u32,
  pub sort: Option<Sort>,
  pub status: Option<Status>,
  #[default]
  pub tags: Vec<String>,
}

pub async fn search(Query(query): Query<SearchQuery>) -> Json<Value> {
  Json(json!({
    "q": query.q,
    "limit": query.limit,
    "sort": query.sort,
    "status": query.status,
    "tags": query.tags,
  }))
}
