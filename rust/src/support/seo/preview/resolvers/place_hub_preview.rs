//! /mishwar/{governorate} and /mishwar/{governorate}/{category} hub pages.

use std::sync::{Arc, LazyLock};

use laravel::container::singleton;
use regex::Regex;
use serde_json::{Value, json};

use crate::config::seo::Seo;
use crate::services::places::place_hub_service::{CategoryHub, Hub, PlaceHubService};
use crate::support::php;
use crate::support::seo::og::static_cards;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::seo_meta::SeoRequest;

static GOVERNORATE_HUB: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^/mishwar/([a-z-]+)$#"));

static CATEGORY_HUB: LazyLock<Regex> = LazyLock::new(|| php::preg(r"#^/mishwar/([a-z-]+)/([a-z]+)$#"));

/// PORT NOTE: a `#[singleton]` struct because the PHP class has a constructor parameter (inertia.md section 6).
/// `PlaceHubService` is a `#[singleton]` struct, so it is an `#[inject]` field (core.md section 10). No `Debug`
/// derive: `PlaceHubService` has none.
// TODO(port): a `#[singleton]` struct with an `#[inject]` field of `Arc<T>` is core.md section 10 and the form of
// services/places/place_hub_service.rs, not verified.md. If CI rejects the field, drop it and take the service with
// `laravel::resolve::<PlaceHubService>().await?` where `self.hubs` is read.
#[singleton]
pub struct PlaceHubPreview {
  #[inject]
  hubs: Arc<PlaceHubService>,
}

impl PlaceHubPreview {
  pub async fn resolve(&self, _request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
    if let Some(m) = GOVERNORATE_HUB.captures(path) {
      let data = self.hubs.for_governorate(&m[1]).await?;
      let Some(data) = data else {
        return Ok(None);
      };

      let gov = &data.governorate;

      return Ok(Some(self.build_preview(
        &data,
        format!("/mishwar/{}", gov.id),
        vec![("/mishwar".to_owned(), "مشوار".to_owned())],
        gov.name_ar.clone(),
      )));
    }

    if let Some(m) = CATEGORY_HUB.captures(path) {
      let result = self.hubs.for_category(&m[1], &m[2]).await?;
      let CategoryHub::Ok { data } = result else {
        return Ok(None);
      };

      let gov = &data.governorate;
      // PORT NOTE: `for_category` always sets `category` in its `Ok` arm. PHP read `$cat['key']` from the array, and a
      // null there was a warning that Laravel turns into an exception, so a missing one is an `Err` here.
      let Some(cat) = &data.category else {
        return Err(laravel::Error::msg("Trying to access array offset on value of type null"));
      };

      return Ok(Some(self.build_preview(
        &data,
        format!("/mishwar/{}/{}", gov.id, cat.key),
        vec![
          ("/mishwar".to_owned(), "مشوار".to_owned()),
          (format!("/mishwar/{}", gov.id), gov.name_ar.clone()),
        ],
        cat.label.clone(),
      )));
    }

    Ok(None)
  }

  /// PORT NOTE: `data` is the `Hub` struct of place_hub_service.rs, the PHP `array<string, mixed>`. `parents` is
  /// PHP `list<array{0:string,1:string}>`.
  fn build_preview(&self, data: &Hub, canonical_path: String, parents: Vec<(String, String)>, breadcrumb_label: String) -> Preview {
    let base = {
      let config = laravel::config();
      let seo = config.section::<Seo>();

      seo.base_url.trim_end_matches('/').to_owned()
    };
    let mut item_list_elements: Vec<Value> = vec![];
    for (index, item) in data.place_items.iter().enumerate() {
      item_list_elements.push(json!({
        "@type": "ListItem",
        "position": index + 1,
        "name": item.name,
        "url": format!("{base}{}", item.path),
      }));
    }

    Preview {
      title: format!("{} | مشوار", data.h1),
      share_title: Some(data.h1.clone()),
      description: data.description.clone(),
      canonical_path,
      image: static_cards::url("mishwar"),
      noindex: !data.indexable,
      schema: "CollectionPage".to_owned(),
      main_entity: Some(json!({
        "@type": "ItemList",
        "numberOfItems": item_list_elements.len(),
        "itemListElement": item_list_elements,
      })),
      breadcrumb_label: Some(breadcrumb_label),
      parents,
      r#type: "website".to_owned(),
      parent: None,
      share_path: None,
      published: None,
      modified: None,
      extra_graph: vec![],
    }
  }
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Resolvers/PlaceHubPreview.php (94 lines)
//   confidence: medium
//   todos:      1
//   notes:      #[singleton] struct with #[inject] hubs: Arc<PlaceHubService> (inertia.md section 6, core.md section 10; the TODO is the unverified field form); resolve takes &self; calls the real signatures of place_hub_service.rs: for_governorate -> Result<Option<Hub>>, for_category -> Result<CategoryHub> whose Ok arm carries data: Hub with category: Option<HubCategory> (a None is an Err, PORT NOTE); build_preview is sync and takes the Hub by reference; the PHP named arguments come first, then the PHP defaults of the other Preview fields; SeoRequest comes from seo_meta.rs of the same wave
//   review:     0 fixed, 0 rejected
