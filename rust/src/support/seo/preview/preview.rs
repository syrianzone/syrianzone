use laravel::time::Timestamp;
use serde_json::Value;

/// What a database-backed page says about itself in search results and link
/// previews. Built by a PreviewResolver; turned into tags by SeoMeta.
///
/// PORT NOTE: no `Default`. A caller names every field and writes the PHP default for each one it leaves out:
/// `r#type: "website".to_owned()`, `noindex: false`, `schema: "WebPage".to_owned()`, `parent: None`,
/// `share_path: None`, `share_title: None`, `published: None`, `modified: None`, `main_entity: None`,
/// `extra_graph: vec![]`, `breadcrumb_label: None`, `parents: vec![]`.
#[derive(Debug, Clone)]
pub struct Preview {
  pub title: String,
  pub description: String,
  /// path for <link rel="canonical">
  pub canonical_path: String,
  /// site-relative URL of the share card
  pub image: String,
  pub r#type: String,
  pub noindex: bool,
  pub schema: String,
  /// breadcrumb parent as (path, label)
  pub parent: Option<(String, String)>,
  /// path and query for og:url when the shared link is narrower than the canonical page (a record opened through a
  /// query string)
  pub share_path: Option<String>,
  /// the title a link preview shows, when it should differ from the document title: the page or record's own name,
  /// without the site or section suffix
  pub share_title: Option<String>,
  /// when the record first became public, for structured data
  ///
  /// PORT NOTE: PHP `?\DateTimeInterface` is `Option<Timestamp>` for `published` and `modified` (DECISIONS.md, the
  /// Preview row). A Timestamp is an instant in UTC with no zone. The resolvers under Preview/Resolvers build both from
  /// model timestamps, `Carbon::parse` and the dates of fixed pages, all in the app timezone, which is UTC
  /// (config/app.php). `SeoMeta` prints them with `DATE_ATOM`, so a date in another zone would lose its offset here.
  pub published: Option<Timestamp>,
  /// when its content last changed
  pub modified: Option<Timestamp>,
  /// Schema.org mainEntity node (e.g. Person on ProfilePage)
  pub main_entity: Option<Value>,
  pub extra_graph: Vec<Value>,
  pub breadcrumb_label: Option<String>,
  /// multi-level breadcrumb ancestors as [(path, label), ...]; overrides `parent` when non-empty
  pub parents: Vec<(String, String)>,
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Preview.php (48 lines)
//   confidence: high
//   todos:      0
//   notes:      published and modified are Option<Timestamp>, UTC only (inertia.md section 6, PORT NOTE on the field); main_entity and extra_graph are serde_json::Value; parent pairs are tuples; field `type` is r#type
//   review:     1 fixed, 0 rejected
