use laravel::config::{Env, Section};
use serde_json::Value;

// PORT NOTE: the env layer reads an empty value and `null` as unset (core/config/env.rs:207, 330). PHP `env()` gave
// '' for `X=`, and the default did not apply. The notes on the fields name what each reader sees.
#[derive(Debug, Clone, Section)]
pub struct Seo {
  // Canonical host
  //
  // Absolute URLs (canonical, og:url, sitemap) are built against this host, not
  // the request host, so staging, which answers on a different hostname,
  // never advertises itself as the canonical site. Override with SEO_BASE_URL.
  #[env(with = base_url)]
  pub base_url: String,

  #[section(default = "Syrian Zone")]
  pub site_name: String,

  // Identity
  //
  // The Arabic name the site also goes by, and the profiles that are the same
  // project elsewhere. Both go into the Organization and WebSite structured
  // data, so a search engine can tell that "المساحة السورية" and "Syrian
  // Zone" are one thing and which accounts are its own.
  #[section(default = "المساحة السورية")]
  pub alternate_name: String,

  #[section(default = vec!["https://github.com/syrianzone/syrianzone".to_owned(), "https://x.com/SyrianZone".to_owned()])]
  pub same_as: Vec<String>,

  // Defaults
  //
  // Used for any page the resolver has no specific entry for. The default
  // share image is the site's own card (crate::support::seo::og::static_cards).
  #[section(default = "المساحة السورية — منصة سورية مفتوحة المصدر")]
  pub default_title: String,

  #[section(
    default = "المساحة السورية - منصة تفاعلية تجمع وتوفر الموارد والخدمات والمعلومات المفتوحة المتعلقة بالشأن السوري: استطلاعات رأي، أدلة رسمية، أطلس، ترانزيت، وهويات بصرية."
  )]
  pub default_description: String,

  // Twitter
  //
  // The @handle for twitter:site: the account the site's own cards are posted
  // from. Set SEO_TWITTER_SITE to an empty value to leave the tag out.
  //
  // TODO(port): an empty SEO_TWITTER_SITE cannot leave the tag out. The env layer reads an empty value as unset and
  // has no public way to tell the two apart, so `SEO_TWITTER_SITE=` gives `@SyrianZone` here, where PHP gave the
  // empty text. The sentence above is false until the coordinator gives the SEO resolver a different switch.
  #[env("SEO_TWITTER_SITE", default = "@SyrianZone")]
  pub twitter_site: String,

  // Share cards drawn on demand
  //
  // Cards of single records (a promise, a place...) are drawn by a Node script
  // the first time they are requested. `image_hosts` lists extra hosts a card
  // may fetch a photo from, beyond this site's own media storage.
  //
  // PORT NOTE: an empty or `null` OG_NODE_BINARY gives `node` here. PHP gave '' and NodeCardRenderer ran an empty
  // command.
  #[env("OG_NODE_BINARY", default = "node")]
  pub cards_node: String,

  // PORT NOTE: PHP cast `(int) env(..)`. An empty value is unset here and gives 10 (PHP: 0), and a value that is not
  // a whole integer stops the start (PHP took the leading digits).
  #[env("OG_RENDER_TIMEOUT", default = 10)]
  pub cards_timeout: i64,

  // PORT NOTE: the framework split trims Unicode whitespace and keeps an item `0`. PHP `trim` took ASCII whitespace
  // and NUL, and `array_filter` dropped `0`.
  #[env("OG_IMAGE_HOSTS", separator = ",")]
  pub cards_image_hosts: Vec<String>,

  // IndexNow
  //
  // Instant search-engine indexing notifications. Active only when enabled,
  // a verification key is configured, and the app runs in production.
  //
  // PORT NOTE: PHP `filter_var(.., FILTER_VALIDATE_BOOLEAN)` gave false for a word it did not know. The framework
  // bool parse takes the same words for true and false, and any other word stops the start.
  #[env("INDEXNOW_ENABLED", default = false)]
  pub indexnow_enabled: bool,

  // PORT NOTE: an empty or `null` INDEXNOW_KEY is None here and '' or null in PHP. IndexNow reads it with
  // `trim((string) ..)`, so both are the empty key.
  #[env("INDEXNOW_KEY")]
  pub indexnow_key: Option<String>,

  #[section(default = "https://api.indexnow.org/indexnow")]
  pub indexnow_endpoint: String,
}

// PORT NOTE: PHP `env('SEO_BASE_URL', Facts::site()['base_url'])`. A section is built before the application context
// exists, and `crate::support::facts::json` reads `laravel::config()`, so the default reads the same file with
// `std::fs` (core.md section 11). The differences:
// - PHP threw a RuntimeException for a missing or malformed file while the config loaded. This panics with the same
//   message, because no public API records an env problem (`EnvInternals` is private to the framework).
// - PHP read the file also when SEO_BASE_URL was set, and this reads it only for the default.
// - An empty or `null` SEO_BASE_URL is unset here and gives the host of site.json. PHP gave '', and SeoMeta built
//   relative canonical and og:url values.
// - The path mirrors `App::resource_path` from APP_BASE_PATH, the value of `app.base_path` when the section is built.
//   A config file that changes `app.base_path` later moves `facts::json` and not this reader.
// - A file without a text `base_url` gives '' here. PHP gave null, or the value as it was.
fn base_url(env: &Env) -> Option<String> {
  if let Some(base_url) = env.get::<String>("SEO_BASE_URL") {
    return Some(base_url);
  }

  let path = env
    .get::<std::path::PathBuf>("APP_BASE_PATH")
    .unwrap_or_else(|| ".".into())
    .join("resources/data/site.json");
  let Ok(json) = std::fs::read(&path) else {
    panic!("Missing shared facts file: {}", path.display());
  };

  let decoded = serde_json::from_slice::<Value>(&json)
    .ok()
    .filter(|decoded| decoded.is_array() || decoded.is_object());
  let Some(site) = decoded else {
    panic!("Malformed shared facts file: {}", path.display());
  };

  site.get("base_url").and_then(Value::as_str).map(str::to_owned)
}

// PORT STATUS
//   source:     config/seo.php (100 lines)
//   confidence: medium
//   todos:      1
//   notes:      section Seo, nested keys joined with `_` (cards_node, indexnow_key); base_url comes from a `with` function that reads resources/data/site.json under APP_BASE_PATH with std::fs and panics with the PHP message for a missing or malformed file (plain Rust, no framework API); `with = fn(&Env) -> Option<T>` is from the framework docs (core/config/mod.rs:125) and `#[section(default = ..)]` with a string literal and with vec![..] is from the macro source, neither is in verified.md; default_title keeps the long dash of the PHP string byte for byte; an empty env value is unset everywhere; TODO: twitter_site cannot be emptied by the environment, the SEO resolver needs a different switch
//   review:     8 fixed, 0 rejected
