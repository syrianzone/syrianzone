//! `/syofficial`: its fixed page metadata enriched with an `ItemList` JSON-LD of
//! active official entities, linking ministry/sovereign entities to `/ministries/{slug}`.

use std::collections::HashMap;

use laravel::container::singleton;
use serde_json::{Value, json};

use crate::config::seo::Seo;
use crate::services::sy_official::sy_official_directory_service::SyOfficialDirectoryService;
use crate::support::facts;
use crate::support::php;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::seo_meta::{self, SeoRequest};

/// PORT NOTE: a `#[singleton]` struct because the PHP class has a constructor parameter (inertia.md section 6). That
/// parameter is `SyOfficialPresenter`, which is a module of free functions here, so the struct holds nothing.
#[singleton]
#[derive(Debug)]
pub struct SyOfficialPreview;

impl SyOfficialPreview {
  pub async fn resolve(&self, _request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
    if path != "/syofficial" {
      return Ok(None);
    }

    let Some(page) = seo_meta::fixed_page("/syofficial")? else {
      return Ok(None);
    };

    let base = {
      let config = laravel::config();
      let seo = config.section::<Seo>();

      seo.base_url.trim_end_matches('/').to_owned()
    };
    let ministry_slugs = self.ministry_slugs_by_entity_id()?;

    // PORT NOTE: `public_entities` takes no presenter (the presenter is a module).
    let entities = SyOfficialDirectoryService::public_entities().await.unwrap_or_default();

    let mut items: Vec<Value> = vec![];
    for entity in &entities {
      // PORT NOTE: PHP read `$entity['name_ar'] ?? $entity['name'] ?? ''` and `$entity['id'] ?? ''`. `PublicEntity`
      // has all three as a `String`, so the fallbacks never run.
      let name = php::trim(&entity.name_ar);
      if name.is_empty() {
        continue;
      }

      let id = entity.id.as_str();
      let ministry_slug = if id.is_empty() { None } else { ministry_slugs.get(id) };
      let url = match ministry_slug {
        Some(ministry_slug) => format!("{base}/ministries/{ministry_slug}"),
        None => format!("{base}/syofficial?q={}", php::rawurlencode(name)),
      };

      items.push(json!({
        "@type": "ListItem",
        "position": items.len() + 1,
        "name": name,
        "url": url,
      }));
    }

    Ok(Some(Preview {
      title: page.title,
      description: page.description,
      canonical_path: page.canonical_path,
      image: page.image,
      r#type: page.r#type,
      noindex: page.noindex,
      schema: page.schema,
      parent: page.parent,
      share_title: page.share_title,
      published: page.published,
      modified: page.modified,
      main_entity: Some(json!({
        "@type": "ItemList",
        "numberOfItems": items.len(),
        "itemListElement": items,
      })),
      extra_graph: page.extra_graph,
      breadcrumb_label: page.breadcrumb_label,
      parents: page.parents,
      share_path: None,
    }))
  }

  fn ministry_slugs_by_entity_id(&self) -> laravel::Result<HashMap<String, String>> {
    let mut map: HashMap<String, String> = HashMap::new();
    // PORT NOTE: PHP read `Facts::ministries()['ministries']` with no `??`. A missing key was an `ErrorException`
    // there, and it is an `Err` here, as in pages.rs.
    let ministries = facts::ministries()?
      .get("ministries")
      .ok_or_else(|| laravel::Error::msg("Undefined array key \"ministries\""))?;
    let ministries: Vec<&Value> = match ministries {
      Value::Array(items) => items.iter().collect(),
      Value::Object(entries) => entries.values().collect(),
      _ => Vec::new(),
    };
    for ministry in ministries {
      let entity_id = ministry.get("official_entity_id").and_then(Value::as_str);
      let slug = ministry.get("slug").and_then(Value::as_str);
      let (Some(entity_id), Some(slug)) = (entity_id, slug) else {
        continue;
      };
      if entity_id.is_empty() || slug.is_empty() {
        continue;
      }
      if !map.contains_key(entity_id) || ministry.get("status").and_then(Value::as_str) == Some("current") {
        map.insert(entity_id.to_owned(), slug.to_owned());
      }
    }

    Ok(map)
  }
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Resolvers/SyOfficialPreview.php (106 lines)
//   confidence: medium
//   todos:      0
//   notes:      #[singleton] unit struct (inertia.md section 6), resolve takes &self first; SeoRequest and fixed_page come from seo_meta.rs (fixed_page is sync and returns laravel::Result<Option<Preview>>, seo_meta.rs:289); SyOfficialDirectoryService::public_entities() is an associated async fn without the presenter and returns Vec<PublicEntity>, whose name_ar, name and id are Strings; catch (\Throwable) is unwrap_or_default(); the slug map is a HashMap, read by key only; the PHP call left out `sharePath`, so it is None
//   review:     1 fixed, 1 rejected
