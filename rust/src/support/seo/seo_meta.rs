//! Resolves the SEO and share-preview metadata of a request: one result that
//! the root view prints into <head> and <SeoHead> keeps current during
//! client-side navigation.
//!
//! Fixed pages are one record each in resources/data/seo.json (see Pages).
//! Database-backed pages (a promise, a poll, a place...) each have a
//! PreviewResolver under Preview/Resolvers. Any other URL gets the site
//! defaults. See docs/guidelines/seo.md.
//!
//! PORT NOTE: the PHP class read `Illuminate\Http\Request` and kept its memo and the remembered records on
//! `$request->attributes`. Here the resolvers read a `SeoRequest`, an owned snapshot of the path and the query, and
//! the memo, the override and the records live in `SeoAttributes`, a request extension that
//! `handle_inertia_requests::handle` adds on the web group (inertia.md section 6).

use std::any::Any;
use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use laravel::http::Request;
use laravel::str::Str;
use serde::Serialize;
use serde_json::{Map, Value, json};

use crate::config::seo::Seo;
use crate::support::php;
use crate::support::seo::og::static_cards;
use crate::support::seo::pages;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::preview::previews;
use crate::support::validation::strict_query;

/// Appended to a fixed page's title for the browser tab and search results.
const TITLE_SUFFIX: &str = " | Syrian Zone";

/// Path prefixes that must not be indexed even though they are reachable.
const NOINDEX_PREFIXES: &[&str] = &[
  "admin",
  "superadmin",
  "transit/admin",
  "dashboard",
  "auth",
  "user",
  "dev",
  "mcp/admin",
  // The generated API reference (Scramble): internal, never shared.
  "docs/api",
  "docs/api.json",
  "_scramble",
  "guesswho/room",
  "compass/s",
];

/// Declared page schemas that are Schema.org entity types rather than
/// `WebPage` subtypes. Emitting them as `#webpage`'s `mainEntity` keeps
/// `WebPage.breadcrumb` valid and supplies required Rich Results fields.
const ENTITY_SCHEMAS: &[&str] = &["Dataset", "VideoGame", "Quiz"];

// ***** request state (no PHP source) *****

/// The resolved metadata: the array that `SeoMeta::resolve` returned, keys in its order.
#[derive(Debug, Clone, Serialize)]
pub struct SeoData {
  pub title: String,
  pub og_title: String,
  pub description: String,
  pub r#type: String,
  pub image: String,
  pub image_type: String,
  pub image_width: u32,
  pub image_height: u32,
  pub url: String,
  pub canonical: String,
  pub robots: String,
  pub twitter_site: Option<String>,
  pub json_ld: String,
}

/// The `$changes` array of `SeoMeta::override`: a `None` field is a key the caller left out.
#[derive(Debug, Clone, Default)]
pub struct SeoChanges {
  pub title: Option<String>,
  pub og_title: Option<String>,
  pub description: Option<String>,
  pub robots: Option<String>,
}

/// PHP `$request->attributes`, for the keys this class wrote: `seo_meta` (the memo) and `seo_record_<kind>`.
///
/// PORT NOTE: the private constant `ATTRIBUTE` named the memo key. The memo is the `meta` field of the bag. Clones
/// share one bag, so the shared props, the handler and the 404 responder of one request see the same state.
#[derive(Clone, Default)]
pub struct SeoAttributes(Arc<Mutex<SeoBag>>);

#[derive(Default)]
struct SeoBag {
  meta: Option<SeoData>,
  changes: Option<SeoChanges>,
  records: HashMap<String, Box<dyn Any + Send>>,
}

impl SeoAttributes {
  /// Never hold the guard across an `.await`: the future of the `seo` prop must be `Send`.
  fn bag(&self) -> MutexGuard<'_, SeoBag> {
    self.0.lock().unwrap_or_else(PoisonError::into_inner)
  }
}

/// What `SeoMeta` and the resolvers read of the request: the path, the query and the attributes.
#[derive(Clone)]
pub struct SeoRequest {
  path: String,
  query: Map<String, Value>,
  attributes: SeoAttributes,
}

impl SeoRequest {
  /// The request of a page. PHP read the query after the global `TrimStrings` and `ConvertEmptyStringsToNull`
  /// middleware, so every text is trimmed and an empty one is `null` here too.
  pub fn from_request(request: &Request) -> Self {
    let query = strict_query::parse_query(request.uri().query().unwrap_or_default())
      .into_iter()
      .map(|(key, value)| (key, cleaned(value)))
      .collect();

    Self {
      path: format!("/{}", request.path().trim_matches('/')),
      query,
      attributes: request.extension::<SeoAttributes>().cloned().unwrap_or_default(),
    }
  }

  /// PHP `Request::create($uri)` of the tests (`seoMetaFor`), with a bag of its own. It runs no middleware, so the
  /// query stays as it was sent.
  ///
  /// PORT NOTE: a URI that `parse_url` refuses was a `BadRequestException` in PHP. Here it is the path `/` with no
  /// query. `html_entity_decode` of the query uses the HTML 5 table, PHP's default the HTML 4.01 one.
  pub fn new(uri: &str) -> Self {
    let parts = php::parse_url(uri).unwrap_or_default();
    let path = parts.path.unwrap_or_default();
    let query = parts
      .query
      .map(|query| strict_query::parse_query(&php::html_entity_decode(&query)))
      .unwrap_or_default();

    Self {
      path: format!("/{}", path.trim_matches('/')),
      query,
      attributes: SeoAttributes::default(),
    }
  }

  /// PHP `'/'.trim($request->path(), '/')`: the path with one leading slash and no trailing one.
  pub fn path(&self) -> &str {
    &self.path
  }

  /// PHP `$request->query($key)` as every caller reads it, through `is_string(..)`: `None` for a missing key, a
  /// `null` and an array (`?c[]=1`).
  pub fn query(&self, key: &str) -> Option<String> {
    self.query.get(key).and_then(Value::as_str).map(str::to_owned)
  }
}

/// What `TrimStrings` and `ConvertEmptyStringsToNull` did to every input value of a PHP request.
fn cleaned(value: Value) -> Value {
  match value {
    Value::String(text) => match php::str_trim(&text) {
      "" => Value::Null,
      trimmed => Value::String(trimmed.to_owned()),
    },
    Value::Array(items) => Value::Array(items.into_iter().map(cleaned).collect()),
    Value::Object(map) => Value::Object(map.into_iter().map(|(key, item)| (key, cleaned(item))).collect()),
    other => other,
  }
}

// ***** SeoMeta *****

/// Every fixed page's path, in the order resources/data/seo.json lists them.
pub fn page_paths() -> laravel::Result<Vec<String>> {
  pages::paths()
}

pub async fn resolve(request: &SeoRequest) -> laravel::Result<SeoData> {
  // Resolved once per request: the view composer and the Inertia shared
  // prop both ask for it on a full page load.
  let memo = request.attributes.bag().meta.clone();
  if let Some(meta) = memo {
    return Ok(meta);
  }

  let path = request.path();
  // Resolvers go first: a record opened through a query string
  // (/mishwar?place=12) lives on the path of a fixed page.
  let preview = match previews::resolve(request, path).await {
    Some(preview) => preview,
    None => fixed_page(path)?.unwrap_or_else(|| fallback(path)),
  };
  // Structured data describes the canonical page. For such a record that
  // is the page it is a view of, not the record.
  let fixed_about = match preview.share_path {
    None => None,
    Some(_) => fixed_page(&preview.canonical_path)?,
  };
  let about = fixed_about.as_ref().unwrap_or(&preview);

  let config = laravel::config();
  let seo = config.section::<Seo>();
  let base = seo.base_url.trim_end_matches('/').to_owned();
  let absolute = |relative: &str| {
    if relative == "/" {
      format!("{base}/")
    } else {
      format!("{base}{relative}")
    }
  };
  let canonical = absolute(&preview.canonical_path);
  let twitter_site = &seo.twitter_site;

  let mut meta = SeoData {
    title: preview.title.clone(),
    // The title a link preview shows: the page or record's own name.
    og_title: preview.share_title.clone().unwrap_or_else(|| preview.title.clone()),
    description: preview.description.clone(),
    r#type: preview.r#type.clone(),
    image: self::absolute(&preview.image, &base),
    image_type: if preview.image.contains(".jpg") { "image/jpeg" } else { "image/png" }.to_owned(),
    // The card's canvas, from the module that owns what a share card is:
    // <SeoHead> prints these instead of restating the numbers.
    image_width: static_cards::CARD_WIDTH as u32,
    image_height: static_cards::CARD_HEIGHT as u32,
    // What a share points at. Usually the canonical page; for a record
    // opened through a query string it keeps that parameter, so each
    // record previews as itself instead of collapsing into its section.
    url: absolute(preview.share_path.as_deref().unwrap_or(&preview.canonical_path)),
    canonical: canonical.clone(),
    robots: if preview.noindex || is_noindex(path) {
      "noindex, follow"
    } else {
      "index, follow"
    }
    .to_owned(),
    // TODO(port): PHP gave null for an empty SEO_TWITTER_SITE. The env layer reads that value as unset and gives
    // `@SyrianZone` (config/seo.rs), so this is never None until the coordinator picks another switch.
    twitter_site: (!twitter_site.is_empty()).then(|| twitter_site.clone()),
    json_ld: json_ld(path, about, &canonical, &base),
  };

  // PORT NOTE: PHP merged the changes of `SeoMeta::override` into the memo at once. Its caller is a responder that
  // cannot await, so changes made before the first build wait in the bag and the build applies them.
  let changes = request.attributes.bag().changes.clone();
  if let Some(changes) = changes {
    meta = apply(path, meta, &changes);
  }

  request.attributes.bag().meta = Some(meta.clone());

  Ok(meta)
}

/// Hand the page's record to the preview resolvers so they do not fetch it
/// again.
///
/// The head tags and the shared `seo` prop are resolved while the response
/// renders, after the controller has run. A controller that already loaded
/// the poll, city or promise the URL names passes it here, and its resolver
/// builds the preview from that instance instead of a second query.
///
/// PORT NOTE: the bag keeps a clone, with the relations loaded at the call. A request without `SeoAttributes` (outside
/// the web group, where no page renders) keeps nothing.
pub fn remember<T: Clone + Send + 'static>(request: &Request, kind: &str, record: Option<&T>) {
  if let Some(record) = record
    && let Some(attributes) = request.extension::<SeoAttributes>()
  {
    attributes.bag().records.insert(kind.to_owned(), Box::new(record.clone()));
  }
}

/// PORT NOTE: PHP `$record instanceof Model`. Here a record of another type than `T` is `None`.
pub fn remembered<T: Clone + 'static>(request: &SeoRequest, kind: &str) -> Option<T> {
  let bag = request.attributes.bag();
  let record = bag.records.get(kind)?;

  record.downcast_ref::<T>().cloned()
}

/// A page from the table in resources/data/seo.json, with its share card.
///
/// PORT NOTE: `title`, `description` and `card` are read without `??`, so a record without one is an `Err`, as the
/// PHP warning was an `ErrorException`. A value that is not text is printed as PHP's `(string)` prints it.
pub fn fixed_page(path: &str) -> laravel::Result<Option<Preview>> {
  let Some(page) = pages::get(path)? else {
    return Ok(None);
  };

  let title = php::value_to_string(offset(page, "title")?);
  let suffix = page.get("suffix").filter(|suffix| !suffix.is_null()).is_none_or(php::truthy);

  Ok(Some(Preview {
    title: format!("{title}{}", if suffix { TITLE_SUFFIX } else { "" }),
    share_title: Some(title),
    description: php::value_to_string(offset(page, "description")?),
    canonical_path: path.to_owned(),
    image: static_cards::url(&php::value_to_string(offset(page, "card")?)),
    r#type: pages::r#type(path)?,
    schema: pages::schema(path)?,
    parent: pages::parent(path)?,
    breadcrumb_label: pages::breadcrumb_label(path)?,
    noindex: false,
    share_path: None,
    published: None,
    modified: None,
    main_entity: None,
    extra_graph: vec![],
    parents: vec![],
  }))
}

/// Any other URL: the site's own title, description and card.
fn fallback(path: &str) -> Preview {
  let config = laravel::config();
  let seo = config.section::<Seo>();

  Preview {
    title: seo.default_title.clone(),
    description: seo.default_description.clone(),
    canonical_path: path.to_owned(),
    image: static_cards::url(static_cards::DEFAULT),
    r#type: "website".to_owned(),
    noindex: false,
    schema: "WebPage".to_owned(),
    parent: None,
    share_path: None,
    share_title: None,
    published: None,
    modified: None,
    main_entity: None,
    extra_graph: vec![],
    breadcrumb_label: None,
    parents: vec![],
  }
}

/// Replaces parts of the metadata already resolved for this request, for a
/// response that is not the page its URL names (a 404 above all). The
/// structured data is rebuilt so it never describes the missing page.
///
/// PORT NOTE: PHP resolved and merged at once. The caller is a sync responder that cannot run the resolvers. With a
/// memo, this merges onto it at once, as PHP did, and no resolver runs again. Without one (the usual 404: nothing has
/// resolved yet), the changes wait in the request's bag and the next `resolve` applies them after its build. PHP
/// built that meta at this call, so here a record that the handler remembers after the call feeds the build, where
/// PHP had queried its own. A field that an earlier call set and this one leaves out stays, as the PHP merge onto the
/// memo kept it. Without `SeoAttributes` (outside the web group, where the 404 page does not render) nothing changes.
pub fn r#override(request: &Request, mut changes: SeoChanges) {
  if let Some(title) = &changes.title
    && changes.og_title.is_none()
  {
    changes.og_title = Some(title.before_last(TITLE_SUFFIX).to_owned());
  }

  let Some(attributes) = request.extension::<SeoAttributes>() else {
    return;
  };
  let path = format!("/{}", request.path().trim_matches('/'));
  let mut bag = attributes.bag();
  if let Some(meta) = bag.meta.take() {
    bag.meta = Some(apply(&path, meta, &changes));
  }
  let changes = match bag.changes.take() {
    None => changes,
    Some(earlier) => SeoChanges {
      title: changes.title.or(earlier.title),
      og_title: changes.og_title.or(earlier.og_title),
      description: changes.description.or(earlier.description),
      robots: changes.robots.or(earlier.robots),
    },
  };
  bag.changes = Some(changes);
}

/// The second half of `SeoMeta::override`: `array_merge` of the changes, then the structured data again. `path` is
/// PHP `'/'.trim($request->path(), '/')`.
fn apply(path: &str, mut meta: SeoData, changes: &SeoChanges) -> SeoData {
  if let Some(title) = &changes.title {
    meta.title = title.clone();
  }
  if let Some(og_title) = &changes.og_title {
    meta.og_title = og_title.clone();
  }
  if let Some(description) = &changes.description {
    meta.description = description.clone();
  }
  if let Some(robots) = &changes.robots {
    meta.robots = robots.clone();
  }

  let config = laravel::config();
  let seo = config.section::<Seo>();
  let base = seo.base_url.trim_end_matches('/').to_owned();
  meta.json_ld = json_ld(
    path,
    &Preview {
      title: meta.title.clone(),
      description: meta.description.clone(),
      canonical_path: path.to_owned(),
      image: meta.image.clone(),
      share_title: Some(meta.og_title.clone()),
      r#type: "website".to_owned(),
      noindex: false,
      schema: "WebPage".to_owned(),
      parent: None,
      share_path: None,
      published: None,
      modified: None,
      main_entity: None,
      extra_graph: vec![],
      breadcrumb_label: None,
      parents: vec![],
    },
    &meta.canonical,
    &base,
  );

  meta
}

fn is_noindex(path: &str) -> bool {
  let trimmed = path.trim_start_matches('/');
  for prefix in NOINDEX_PREFIXES {
    if trimmed == *prefix || trimmed.starts_with(&format!("{prefix}/")) {
      return true;
    }
  }

  false
}

fn absolute(image: &str, base: &str) -> String {
  if image.starts_with("http://") || image.starts_with("https://") {
    return image.to_owned();
  }

  format!("{base}/{}", image.trim_start_matches('/'))
}

/// Organization + WebSite + a typed page node + (for non-root) a
/// BreadcrumbList.
///
/// A headline and a breadcrumb carry the page or record's own name, without
/// the document-title suffix: "... | Syrian Zone" there repeats what the
/// WebSite node already says.
///
/// Returns a ready-to-embed JSON string (the "@context" key must not pass
/// through Blade, which would treat it as a directive).
fn json_ld(path: &str, about: &Preview, canonical: &str, base: &str) -> String {
  let organization_id = format!("{base}/#organization");
  let website_id = format!("{base}/#website");
  let breadcrumb_id = format!("{canonical}#breadcrumb");
  let name = about.share_title.as_deref().unwrap_or(&about.title);
  let config = laravel::config();
  let seo = config.section::<Seo>();
  let alternate_name = &seo.alternate_name;

  let mut graph = vec![
    array_filter(json!({
      "@type": "Organization",
      "@id": organization_id,
      "name": seo.site_name,
      "alternateName": alternate_name,
      "url": format!("{base}/"),
      "logo": format!("{base}/assets/icon-512-v2.png"),
      "sameAs": seo.same_as,
    })),
    array_filter(json!({
      "@type": "WebSite",
      "@id": website_id,
      "name": seo.site_name,
      "alternateName": alternate_name,
      "url": format!("{base}/"),
      "inLanguage": "ar",
      "publisher": { "@id": organization_id },
    })),
  ];

  let is_entity_schema = ENTITY_SCHEMAS.contains(&about.schema.as_str());
  let page_type = if is_entity_schema { "WebPage" } else { about.schema.as_str() };

  let mut page = json!({
    "@type": page_type,
    "@id": format!("{canonical}#webpage"),
    "url": canonical,
    "name": about.title,
    "description": about.description,
    "inLanguage": "ar",
    "isPartOf": { "@id": website_id },
  });

  if page_type == "Article" {
    page["headline"] = json!(name);
    page["image"] = json!(absolute(&about.image, base));
    // The site's editors write and maintain these pages; no single
    // person is credited on them.
    page["author"] = json!({ "@id": organization_id });
    page["publisher"] = json!({ "@id": organization_id });
  }

  if let Some(published) = &about.published {
    page["datePublished"] = json!(php::to_atom_string(published));
  }
  if let Some(modified) = &about.modified {
    page["dateModified"] = json!(php::to_atom_string(modified));
  }

  let mut main_entity = about.main_entity.clone();
  if main_entity.is_none() && is_entity_schema {
    main_entity = default_main_entity(&about.schema, canonical, name, &about.description, &organization_id);
  }

  if let Some(main_entity) = main_entity {
    let mut entity = main_entity;
    if !isset(&entity, "@id") {
      let raw_type = entity.get("@type").filter(|raw_type| !raw_type.is_null());
      let type_fragment = match raw_type {
        None => "entity".to_owned(),
        Some(Value::Array(items)) => first_or_entity(items.first()),
        Some(Value::Object(map)) => first_or_entity(map.get("0")),
        Some(raw_type) => php::value_to_string(raw_type),
      };
      let id = format!("{canonical}#{}", type_fragment.to_ascii_lowercase());
      // PHP `['@type' => .., '@id' => $id] + $entity`.
      let with_id = |map: Map<String, Value>| {
        let mut rebuilt = Map::new();
        if let Some(raw_type) = map.get("@type").filter(|raw_type| !raw_type.is_null()) {
          rebuilt.insert("@type".to_owned(), raw_type.clone());
        }
        rebuilt.insert("@id".to_owned(), Value::String(id));
        for (key, value) in map {
          if !rebuilt.contains_key(&key) {
            rebuilt.insert(key, value);
          }
        }

        Value::Object(rebuilt)
      };
      // PORT NOTE: a list joins by its index keys, as the PHP `+` read it, so `json!([])` (an empty PHP array,
      // record_card.rs) gives `{"@id": ..}`. A scalar stays as it is: the PHP property is `?array`, so none comes.
      entity = match entity {
        Value::Object(map) => with_id(map),
        Value::Array(items) => with_id(items.into_iter().enumerate().map(|(index, item)| (index.to_string(), item)).collect()),
        other => other,
      };
    }
    if isset(&entity, "image") {
      let image = entity["image"].clone();
      match image {
        Value::String(image) if !image.is_empty() => entity["image"] = json!(absolute(&image, base)),
        image @ (Value::Array(_) | Value::Object(_)) => {
          let images: Vec<String> = values_of(&image)
            .into_iter()
            .filter_map(Value::as_str)
            .filter(|image| !image.is_empty())
            .map(|image| absolute(image, base))
            .collect();
          entity["image"] = json!(images);
        }
        _ => {}
      }
    }
    page["mainEntity"] = entity;
  }

  if path != "/" {
    if page_type != "Article" {
      page["breadcrumb"] = json!({ "@id": breadcrumb_id });
    }
    graph.push(page);

    let mut items = vec![json!({ "@type": "ListItem", "position": 1, "name": "الرئيسية", "item": format!("{base}/") })];

    let parents = if !about.parents.is_empty() {
      about.parents.as_slice()
    } else {
      about.parent.as_slice()
    };

    for (parent_path, parent_label) in parents {
      items.push(json!({
        "@type": "ListItem",
        "position": items.len() + 1,
        "name": parent_label,
        "item": format!("{base}{parent_path}"),
      }));
    }

    items.push(json!({
      "@type": "ListItem",
      "position": items.len() + 1,
      "name": about.breadcrumb_label.as_deref().unwrap_or(name),
      "item": canonical,
    }));

    graph.push(json!({
      "@type": "BreadcrumbList",
      "@id": breadcrumb_id,
      "itemListElement": items,
    }));
  } else {
    graph.push(page);
  }

  for node in &about.extra_graph {
    if node.get("@type").is_some_and(php::truthy) {
      graph.push(node.clone());
    }
  }

  // The string is printed raw inside <script> (app.html and
  // SeoHead), and titles can come from visitor submissions, so `<`, `>`
  // and `&` are escaped: a "</script>" in a title must stay data.
  php::json_encode(
    &json!({ "@context": "https://schema.org", "@graph": graph }),
    php::JsonFlags::UNESCAPED_SLASHES | php::JsonFlags::UNESCAPED_UNICODE | php::JsonFlags::HEX_TAG | php::JsonFlags::HEX_AMP,
  )
}

/// Build a valid Schema.org `mainEntity` node for pages whose declared
/// schema is an entity type (`Dataset`, `VideoGame`, `Quiz`).
fn default_main_entity(schema: &str, canonical: &str, name: &str, description: &str, organization_id: &str) -> Option<Value> {
  match schema {
    "Dataset" => Some(json!({
      "@type": "Dataset",
      "@id": format!("{canonical}#dataset"),
      "name": name,
      "description": description,
      "url": canonical,
      "inLanguage": "ar",
      "isAccessibleForFree": true,
      "license": "https://creativecommons.org/licenses/by/4.0/",
      "creator": { "@id": organization_id },
    })),
    "VideoGame" => Some(json!({
      "@type": "VideoGame",
      "@id": format!("{canonical}#videogame"),
      "name": name,
      "description": description,
      "url": canonical,
      "inLanguage": "ar",
      "applicationCategory": "Game",
      "gamePlatform": "Web Browser",
      "operatingSystem": "Any",
      "offers": {
        "@type": "Offer",
        "price": "0",
        "priceCurrency": "SYP",
      },
    })),
    "Quiz" => Some(json!({
      "@type": "Quiz",
      "@id": format!("{canonical}#quiz"),
      "name": name,
      "description": description,
      "url": canonical,
      "inLanguage": "ar",
      "isAccessibleForFree": true,
      "author": { "@id": organization_id },
    })),
    _ => None,
  }
}

// ***** PHP array idioms over a decoded value (no PHP source) *****

/// PHP `$array[$key]` with no `??`: a missing key was a warning that Laravel raised as an `ErrorException`.
fn offset<'a>(array: &'a Value, key: &str) -> laravel::Result<&'a Value> {
  array
    .get(key)
    .ok_or_else(|| laravel::Error::msg(format!("Undefined array key \"{key}\"")))
}

/// PHP `isset($array[$key])`: the key exists and is not `null`.
fn isset(array: &Value, key: &str) -> bool {
  array.get(key).is_some_and(|value| !value.is_null())
}

/// PHP `array_filter($array)` without a callback: drops every value that is false for `(bool)`.
fn array_filter(mut array: Value) -> Value {
  if let Value::Object(map) = &mut array {
    map.retain(|_, value| php::truthy(value));
  }

  array
}

/// PHP `(string) ($rawType[0] ?? 'entity')`.
fn first_or_entity(first: Option<&Value>) -> String {
  first
    .filter(|first| !first.is_null())
    .map_or_else(|| "entity".to_owned(), php::value_to_string)
}

/// The values a PHP `foreach` visits: the items of a list, or the values of a map.
fn values_of(value: &Value) -> Vec<&Value> {
  match value {
    Value::Array(items) => items.iter().collect(),
    Value::Object(map) => map.values().collect(),
    _ => Vec::new(),
  }
}

// PORT STATUS
//   source:     app/Support/Seo/SeoMeta.php (436 lines)
//   confidence: medium
//   todos:      1
//   notes:      the contract of inertia.md section 6 (SeoData, SeoChanges, SeoAttributes, SeoRequest, async resolve, remember/remembered, r#override); r#override merges onto the memo at once when there is one, else its changes wait in the bag and resolve applies them (apply takes the path); handle_inertia_requests::handle (wave 9) must insert SeoAttributes, or remember and r#override do nothing; a main entity that is a list joins by index keys as PHP `+` did; TODO: twitter_site is never None from the environment (config/seo.rs); fixed_page is sync and returns laravel::Result<Option<Preview>>, as the resolvers of wave 8 call it; SeoRequest parses the query with strict_query::parse_query (PHP parse_str), so query() is None for an array value as PHP is_string was; from_request trims and nulls the query as TrimStrings and ConvertEmptyStringsToNull did; image sizes are u32 by cast from the i64 constants of static_cards; not from verified.md: request.extension().cloned() of an Arc<Mutex<..>> extension, Box<dyn Any + Send> downcast_ref, IndexMut on a json! object, Option::is_none_or and as_slice, let chains, Str::before_last, a FnOnce closure called in two match arms, Map from an iterator of (String, Value)
//   review:     5 fixed, 1 rejected
