use std::collections::HashSet;
use std::sync::OnceLock;

use indexmap::IndexMap;
use laravel::cache;
use laravel::model::model;
use laravel::prelude::*;
use laravel::time::Timestamp;
use serde::Serialize;
use serde_json::{Map, Value, json};

use crate::support::{eloquent, facts, json_map, php};

#[model(table = "site_settings")]
pub struct SiteSetting {
  pub id: i64,
  pub key: String,
  pub value: Value,
  pub updated_by: Option<i64>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,
}

/// The `{popup, navigation}` array of `shared()`, keys in the PHP order.
#[derive(Clone, Debug, Serialize)]
pub struct SharedSettings {
  pub popup: Value,
  pub navigation: Value,
}

/// `{version?, aliases?, icons?}`.
///
/// PORT NOTE: PHP kept the manifest in a static property, so it lived for one request under FPM. Rust keeps it for the
/// process.
static MODULE_ICON_MANIFEST: OnceLock<Value> = OnceLock::new();

impl SiteSetting {
  pub const HOMEPAGE_POPUP_KEY: &'static str = "homepage_popup";

  pub const SITE_NAVIGATION_KEY: &'static str = "site_navigation";

  /// Resolve an icon key (following aliases such as `atlas` -> `population`,
  /// `places` -> `mishwar`, `polls` -> `tierlist`) to its canonical drawing key,
  /// or null if the key is unknown.
  pub fn resolve_icon_key(icon_key: Option<&str>) -> laravel::Result<Option<String>> {
    let Some(icon_key) = icon_key.filter(|icon_key| !php::trim(icon_key).is_empty()) else {
      return Ok(None);
    };

    let icons = &facts::project_icons()?["icons"];
    let mut key = php::trim(icon_key).to_owned();

    for _hop in 0..5 {
      let entry = &icons[key.as_str()];
      if !is_array(entry) {
        return Ok(None);
      }
      if entry["alias"].is_null() {
        return Ok(if entry["body"].is_null() { None } else { Some(key) });
      }
      key = php::trim(&php::value_to_string(&entry["alias"])).to_owned();
    }

    Ok(None)
  }

  /// Read the exported module icons manifest (`public/assets/icons/modules/manifest.json`)
  /// for cache-busting content hashes.
  pub fn module_icon_manifest() -> &'static Value {
    MODULE_ICON_MANIFEST.get_or_init(|| {
      let path = laravel::config().app.public_path("assets/icons/modules/manifest.json");
      if !path.is_file() {
        return json!([]);
      }

      // `@file_get_contents`: a read error is an empty text, which decodes to null.
      let decoded = serde_json::from_slice::<Value>(&std::fs::read(&path).unwrap_or_default()).ok();

      decoded.filter(is_array).unwrap_or_else(|| json!([]))
    })
  }

  /// Build an absolute, cache-busted URL for a compiled module SVG icon.
  ///
  /// PORT NOTE: `laravel::url::to` panics outside an application context. Callers and tests run inside one.
  pub fn module_icon_url(canonical_key: &str, dark: bool) -> String {
    let manifest = Self::module_icon_manifest();
    let variant = if dark { "dark" } else { "light" };
    let hash = coalesce(&[&manifest["icons"][canonical_key][variant], &manifest["version"]]);
    let suffix = if dark { "-dark" } else { "" };
    let mut path = format!("/assets/icons/modules/{canonical_key}{suffix}.svg");
    if let Some(hash) = hash.and_then(Value::as_str).filter(|hash| !hash.is_empty()) {
      path.push_str("?v=");
      path.push_str(&php::rawurlencode(hash));
    }

    laravel::url::to(&path)
  }

  /// Ensure any relative icon path (e.g. `/assets/games/president.svg` or
  /// `/flag-replacer/1f1f8-1f1fe.svg`) is returned as an absolute URL so
  /// mobile clients never have to guess the base host.
  ///
  /// PORT NOTE: `laravel::url::to` panics outside an application context. Callers and tests run inside one.
  pub fn normalize_icon_url(icon_url: Option<&str>) -> Option<String> {
    let icon_url = icon_url?;

    let trimmed = php::trim(icon_url);
    if trimmed.is_empty() {
      return None;
    }

    if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
      return Some(trimmed.to_owned());
    }

    if trimmed.starts_with("//") {
      return Some(format!("https:{trimmed}"));
    }

    Some(laravel::url::to(trimmed))
  }

  fn is_generated_module_icon_url(url: Option<&str>) -> bool {
    url.is_some_and(|url| url.contains("/assets/icons/modules/"))
  }

  /// The copy the site ships with. The row in `site_settings` overrides it;
  /// the browser falls back to the same file (resources/data/site-popup.json)
  /// when the shared prop is absent, so the two can never disagree.
  ///
  /// `{enabled, title, description, buttonText, dismissText, link, version}`.
  pub fn defaults() -> laravel::Result<Value> {
    Ok(facts::site_popup()?.clone())
  }

  /// The homepage popup as it is shown: the stored copy over the defaults.
  pub async fn get_popup() -> laravel::Result<Value> {
    cache::remember("site_popup", 300.seconds(), async || {
      // PHP `try { .. } catch (\Throwable)`: an error of the block answers the defaults.
      let attempt: laravel::Result<Value> = async {
        let row = Self::first_where(Self::key.eq(Self::HOMEPAGE_POPUP_KEY)).await?;
        let Some(row) = row.filter(|row| is_array(&row.value)) else {
          return Self::defaults();
        };

        Ok::<_, laravel::Error>(array_merge(Self::defaults()?, row.value))
      }
      .await;

      attempt.or_else(|_| Self::defaults())
    })
    .await
  }

  /// Popup and navigation for the shared Inertia props, read with one cache
  /// round trip instead of two. Every page pays for this, and on the database
  /// cache store each lookup is its own query.
  pub async fn shared() -> laravel::Result<SharedSettings> {
    let mut cached = cache::many::<Value>(["site_popup", "site_navigation"]).await?.into_iter();
    let cached_popup = cached.next().flatten();
    let cached_navigation = cached.next().flatten();

    Ok(SharedSettings {
      popup: match cached_popup {
        Some(popup) => popup,
        None => Self::get_popup().await?,
      },
      navigation: match cached_navigation {
        Some(navigation) => navigation,
        None => Self::get_navigation().await?,
      },
    })
  }

  pub async fn flush_popup_cache() -> laravel::Result<()> {
    cache::forget("site_popup").await?;

    Ok(())
  }

  /// Default canonical list of Syrian Zone navigation items (Homepage grid, Navbar, Mobile Menu, and Flutter app).
  ///
  /// The list itself is `resources/data/site-modules.json`, the same file the
  /// browser reads, so the server defaults and the client's fallback cannot
  /// disagree.
  pub fn default_navigation_items() -> laravel::Result<Vec<Value>> {
    let raw_items = &facts::site_modules()?["modules"];

    // PORT NOTE: PHP typed the callback `fn (array $item, int $index)`, so `modules` that is not a list, or an item
    // that is not an array, was a TypeError. Both are an `Err` here.
    let Some(raw_items) = raw_items.as_array() else {
      return Err(laravel::Error::msg("site-modules.json: `modules` is not a list"));
    };

    let mut items: Vec<Value> = Vec::new();
    for (index, item) in raw_items.iter().enumerate() {
      if !is_array(item) {
        return Err(laravel::Error::msg(format!("site-modules.json: module {index} is not an array")));
      }
      items.push(Self::normalize_navigation_item(item, index as i64, false, None)?);
    }

    Ok(items)
  }

  /// Normalize a single navigation catalog item so both the mobile/API schema
  /// (`id`, `title`, `subtitle`, `iconUrl`, `type`, `target`, `subCategories`, `surfaces`, `enabled`)
  /// and the web frontend schema (`text`, `href`, `iconKey`, `image`, `external`, `isInternal`, `showOnHome`, `showInNavbar`)
  /// are always present and synchronized.
  ///
  /// PORT NOTE: PHP's defaults (`$sortOrder = 0`, `$defaultIsCustom = true`, `$fallback = null`) are written at each
  /// call. `raw` and `fallback` are decoded JSON values.
  pub fn normalize_navigation_item(raw: &Value, sort_order: i64, default_is_custom: bool, fallback: Option<&Value>) -> laravel::Result<Value> {
    let empty = json!([]);
    let base = fallback.unwrap_or(&empty);

    let href = php::trim(&string_of(&[&raw["href"], &base["href"], &raw["target"]], "/")).to_owned();
    let title = php::trim(&string_of(&[&raw["title"], &raw["text"], &base["title"], &base["text"]], "")).to_owned();
    let subtitle = php::trim(&string_of(&[&raw["subtitle"], &base["subtitle"]], "")).to_owned();
    let id = php::trim(&string_of(&[&raw["id"], &base["id"]], &href)).to_owned();

    let is_external_href = href.starts_with("http://") || href.starts_with("https://");
    let external = if has_key(raw, "external") {
      php::truthy(&raw["external"])
    } else {
      bool_of(&[&base["external"]], is_external_href)
    };

    let mut r#type = php::trim(&string_of(&[&raw["type"], &base["type"]], if external { "external" } else { "web" })).to_owned();
    if !["native", "web", "external"].contains(&r#type.as_str()) {
      r#type = (if external { "external" } else { "web" }).to_owned();
    }

    let target = php::trim(&string_of(&[&raw["target"], &base["target"]], &href)).to_owned();
    let base_icon_key = coalesce(&[&base["iconKey"]]).map(php::value_to_string);
    let icon_key = if has_key(raw, "iconKey") {
      if php::truthy(&raw["iconKey"]) {
        Some(php::trim(&php::value_to_string(&raw["iconKey"])).to_owned())
      } else {
        None
      }
    } else {
      base_icon_key.clone()
    };

    let base_icon_url = if php::truthy(&base["iconUrl"]) {
      Some(php::value_to_string(&base["iconUrl"]))
    } else if php::truthy(&base["image"]) {
      Some(php::value_to_string(&base["image"]))
    } else {
      None
    };
    let base_icon_url_dark = if php::truthy(&base["iconUrlDark"]) {
      Some(php::value_to_string(&base["iconUrlDark"]))
    } else if php::truthy(&base["imageDark"]) {
      Some(php::value_to_string(&base["imageDark"]))
    } else {
      None
    };
    let icon_key_changed = base_icon_key != icon_key;

    let mut icon_url: Option<String> = None;
    if has_key(raw, "iconUrl") && php::truthy(&raw["iconUrl"]) {
      icon_url = Some(php::trim(&php::value_to_string(&raw["iconUrl"])).to_owned());
    } else if has_key(raw, "image") && php::truthy(&raw["image"]) {
      icon_url = Some(php::trim(&php::value_to_string(&raw["image"])).to_owned());
    } else if let Some(base_icon_url) = &base_icon_url
      && (!icon_key_changed || !Self::is_generated_module_icon_url(Some(base_icon_url)))
    {
      icon_url = Some(base_icon_url.clone());
    }

    let mut icon_url_dark: Option<String> = None;
    if has_key(raw, "iconUrlDark") {
      icon_url_dark = if php::truthy(&raw["iconUrlDark"]) {
        Some(php::trim(&php::value_to_string(&raw["iconUrlDark"])).to_owned())
      } else {
        None
      };
    } else if has_key(raw, "imageDark") {
      icon_url_dark = if php::truthy(&raw["imageDark"]) {
        Some(php::trim(&php::value_to_string(&raw["imageDark"])).to_owned())
      } else {
        None
      };
    } else if let Some(base_icon_url_dark) = &base_icon_url_dark
      && (!icon_key_changed || !Self::is_generated_module_icon_url(Some(base_icon_url_dark)))
    {
      icon_url_dark = Some(base_icon_url_dark.clone());
    }

    if icon_url.is_none()
      && let Some(icon_key) = &icon_key
    {
      let canonical_key = Self::resolve_icon_key(Some(icon_key))?;
      if let Some(canonical_key) = canonical_key {
        icon_url = Some(Self::module_icon_url(&canonical_key, false));
        if icon_url_dark.is_none() {
          icon_url_dark = Some(Self::module_icon_url(&canonical_key, true));
        }
      }
    }

    let icon_url = Self::normalize_icon_url(icon_url.as_deref());
    let icon_url_dark = Self::normalize_icon_url(icon_url_dark.as_deref());

    let valid_group_ids: Vec<String> = Self::navigation_groups()?
      .iter()
      .map(|group| php::value_to_string(&group["id"]))
      .collect();
    let mut group: Option<String> = None;
    if let Some(raw_group) = raw.get("group").and_then(Value::as_str)
      && !php::trim(raw_group).is_empty()
      && valid_group_ids.iter().any(|valid_id| valid_id == php::trim(raw_group))
    {
      group = Some(php::trim(raw_group).to_owned());
    } else if php::truthy(&base["group"])
      && let Some(base_group) = base["group"].as_str()
    {
      group = Some(php::trim(base_group).to_owned());
    }

    let group_order: Option<i64> = if has_key(raw, "groupOrder") && !raw["groupOrder"].is_null() {
      Some(php::value_to_int(&raw["groupOrder"]))
    } else if !base["groupOrder"].is_null() {
      Some(php::value_to_int(&base["groupOrder"]))
    } else {
      None
    };

    let enabled = if has_key(raw, "enabled") {
      php::truthy(&raw["enabled"])
    } else {
      bool_of(&[&base["enabled"]], true)
    };

    let mut show_on_home = if has_key(raw, "showOnHome") {
      php::truthy(&raw["showOnHome"])
    } else {
      bool_of(&[&base["showOnHome"]], true)
    };

    let mut show_in_navbar = if has_key(raw, "showInNavbar") {
      php::truthy(&raw["showInNavbar"])
    } else {
      bool_of(&[&base["showInNavbar"]], true)
    };

    let mut surfaces: Vec<String>;
    if !raw["surfaces"].is_null() && is_array(&raw["surfaces"]) {
      // `array_values(array_unique(array_filter(array_map('strval', ..))))`.
      surfaces = Vec::new();
      for surface in values(&raw["surfaces"]) {
        let surface = php::value_to_string(surface);
        if php::truthy_str(&surface) && !surfaces.contains(&surface) {
          surfaces.push(surface);
        }
      }
      if has_key(raw, "showOnHome") {
        if show_on_home && !surfaces.iter().any(|surface| surface == "home") {
          surfaces.push("home".to_owned());
        } else if !show_on_home {
          surfaces.retain(|surface| surface != "home");
        }
      } else {
        show_on_home = surfaces.iter().any(|surface| surface == "home");
      }
      if has_key(raw, "showInNavbar") {
        if show_in_navbar && !surfaces.iter().any(|surface| surface == "navbar") {
          surfaces.push("navbar".to_owned());
        } else if !show_in_navbar {
          surfaces.retain(|surface| surface != "navbar");
        }
      } else {
        show_in_navbar = surfaces.iter().any(|surface| surface == "navbar");
      }
    } else {
      surfaces = Vec::new();
      if show_on_home {
        surfaces.push("home".to_owned());
      }
      if show_in_navbar {
        surfaces.push("navbar".to_owned());
      }
      surfaces.push("mobile_menu".to_owned());
      surfaces.push("mobile_home".to_owned());
    }

    if !enabled {
      show_on_home = false;
      show_in_navbar = false;
    }

    let raw_sub_categories = coalesce(&[&raw["subCategories"], &base["subCategories"]]).unwrap_or(&empty);
    let mut sub_categories: Vec<Value> = Vec::new();
    if is_array(raw_sub_categories) {
      for (sub_idx, sub) in entries(raw_sub_categories) {
        if !is_array(sub) {
          continue;
        }
        let sub_title = php::trim(&string_of(&[&sub["title"], &sub["text"]], "")).to_owned();
        let sub_href = php::trim(&string_of(&[&sub["href"], &sub["target"]], "")).to_owned();
        if sub_title.is_empty() && sub_href.is_empty() {
          continue;
        }
        let sub_icon_key = if php::truthy(&sub["iconKey"]) {
          Some(php::trim(&php::value_to_string(&sub["iconKey"])).to_owned())
        } else {
          icon_key.clone()
        };
        let mut sub_icon_url = if php::truthy(&sub["iconUrl"]) {
          Self::normalize_icon_url(Some(php::trim(&php::value_to_string(&sub["iconUrl"]))))
        } else {
          None
        };
        let mut sub_icon_url_dark = if php::truthy(&sub["iconUrlDark"]) {
          Self::normalize_icon_url(Some(php::trim(&php::value_to_string(&sub["iconUrlDark"]))))
        } else {
          None
        };

        if sub_icon_url.is_none()
          && let Some(sub_icon_key) = &sub_icon_key
        {
          let canonical_sub_key = Self::resolve_icon_key(Some(sub_icon_key))?;
          if let Some(canonical_sub_key) = canonical_sub_key {
            sub_icon_url = Some(Self::module_icon_url(&canonical_sub_key, false));
            if sub_icon_url_dark.is_none() {
              sub_icon_url_dark = Some(Self::module_icon_url(&canonical_sub_key, true));
            }
          }
        }

        let sub_href_or_href = if sub_href.is_empty() { &href } else { &sub_href };
        let sub_type = sub["type"]
          .as_str()
          .filter(|sub_type| ["native", "web", "external"].contains(sub_type))
          .unwrap_or("web");
        sub_categories.push(json!({
          "id": php::trim(&string_of(&[&sub["id"]], &format!("{id}_sub_{sub_idx}"))),
          "title": sub_title,
          "subtitle": php::trim(&string_of(&[&sub["subtitle"]], "")),
          "href": sub_href_or_href,
          "type": sub_type,
          "target": php::trim(&string_of(&[&sub["target"]], sub_href_or_href)),
          "iconKey": sub_icon_key,
          "iconUrl": sub_icon_url,
          "iconUrlDark": sub_icon_url_dark,
        }));
      }
    }

    Ok(json!({
      "id": id,
      "title": title,
      "subtitle": subtitle,
      "text": title,
      "href": href,
      "type": r#type,
      "target": target,
      "iconKey": icon_key,
      "iconUrl": icon_url,
      "iconUrlDark": icon_url_dark,
      "image": icon_url,
      "imageDark": icon_url_dark,
      "group": group,
      "groupOrder": group_order,
      "isFlag": bool_of(&[&raw["isFlag"], &base["isFlag"]], false),
      "external": external,
      "isInternal": bool_of(&[&raw["isInternal"], &base["isInternal"]], !external),
      "enabled": enabled,
      "showOnHome": show_on_home,
      "showInNavbar": show_in_navbar,
      "surfaces": surfaces,
      "subCategories": sub_categories,
      "sortOrder": coalesce(&[&raw["sortOrder"]]).map_or(sort_order, php::value_to_int),
      "isCustom": bool_of(&[&base["isCustom"], &raw["isCustom"]], default_is_custom),
    }))
  }

  /// `[{id, title}]`.
  pub fn navigation_groups() -> laravel::Result<Vec<Value>> {
    let raw = &facts::site_modules()?["groups"];
    let mut groups: Vec<Value> = Vec::new();
    for entry in values(raw) {
      if !is_array(entry) {
        continue;
      }
      let id = php::trim(&string_of(&[&entry["id"]], "")).to_owned();
      let title = php::trim(&string_of(&[&entry["title"]], "")).to_owned();
      if id.is_empty() || title.is_empty() {
        continue;
      }
      groups.push(json!({ "id": id, "title": title }));
    }

    Ok(groups)
  }

  /// `{navbarTopCount, useSeparateNavbarOrder, navbarOrder, groups, items, version}`.
  pub fn navigation_defaults() -> laravel::Result<Value> {
    let items = Self::default_navigation_items()?;

    // PORT NOTE: a missing `navbar.topCount` was an ErrorException in PHP, outside the `try` of getNavigation, so
    // nothing was cached. It is an `Err` here too. A `null` stays `null`, as in PHP.
    let Some(navbar_top_count) = facts::site_modules()?["navbar"].get("topCount") else {
      return Err(laravel::Error::msg("site-modules.json: `navbar.topCount` is missing"));
    };

    Ok(json!({
      "navbarTopCount": navbar_top_count,
      "useSeparateNavbarOrder": false,
      "navbarOrder": items.iter().map(|item| php::value_to_string(&item["id"])).collect::<Vec<String>>(),
      "groups": Self::navigation_groups()?,
      "items": items,
      "version": 1,
    }))
  }

  /// Resolve the active site navigation configuration, merging any newly added
  /// built-in tools so future code additions never vanish behind an older DB row.
  ///
  /// The shape of `navigation_defaults()`.
  pub async fn get_navigation() -> laravel::Result<Value> {
    cache::remember("site_navigation", 300.seconds(), async || {
      let defaults = Self::navigation_defaults()?;

      // PHP `try { .. } catch (\Throwable)`: an error of the block answers the defaults.
      let attempt: laravel::Result<Value> = async {
        let row = Self::first_where(Self::key.eq(Self::SITE_NAVIGATION_KEY)).await?;
        let Some(row) = row.filter(|row| is_array(&row.value)) else {
          return Ok(defaults.clone());
        };

        let stored = row.value;
        let mut built_in_by_id: IndexMap<String, Value> = IndexMap::new();
        let mut built_in_by_href: IndexMap<String, Value> = IndexMap::new();
        for built_in in Self::default_navigation_items()? {
          built_in_by_id.insert(php::value_to_string(&built_in["id"]), built_in.clone());
          built_in_by_href.insert(php::value_to_string(&built_in["href"]), built_in);
        }

        let mut seen_ids: HashSet<String> = HashSet::new();
        let mut merged_items: Vec<Value> = Vec::new();

        if !stored["items"].is_null() && is_array(&stored["items"]) {
          for (idx, raw) in entries(&stored["items"]) {
            if !is_array(raw) {
              continue;
            }
            let raw_id = php::trim(&string_of(&[&raw["id"]], "")).to_owned();
            let raw_href = php::trim(&string_of(&[&raw["href"], &raw["target"]], "")).to_owned();
            let raw_title = php::trim(&string_of(&[&raw["title"], &raw["text"]], "")).to_owned();
            if raw_id.is_empty() || (raw_href.is_empty() && raw_title.is_empty()) {
              continue;
            }

            let base = built_in_by_id
              .get(&raw_id)
              .or_else(|| built_in_by_href.get(&raw_id))
              .or_else(|| built_in_by_href.get(&raw_href));
            let canonical_id = string_of(&[base.map_or(&Value::Null, |base| &base["id"])], &raw_id);
            if seen_ids.contains(&canonical_id) {
              continue;
            }
            seen_ids.insert(canonical_id.clone());

            // PORT NOTE: a list item has no `id` key and was skipped above, so `raw` is a map here.
            let mut raw = raw.clone();
            if let Value::Object(raw) = &mut raw {
              raw.insert("id".to_owned(), Value::from(canonical_id));
            }
            merged_items.push(Self::normalize_navigation_item(&raw, php::to_int(&idx), base.is_none(), base)?);
          }
        }

        // Append any built-in items that were added in code after the DB config was saved
        for (id, built_in) in &built_in_by_id {
          if !seen_ids.contains(id) {
            let mut built_in = built_in.clone();
            if let Value::Object(built_in) = &mut built_in {
              built_in.insert("sortOrder".to_owned(), Value::from(merged_items.len()));
            }
            merged_items.push(built_in);
            seen_ids.insert(id.clone());
          }
        }

        if merged_items.is_empty() {
          merged_items = values(&defaults["items"]).into_iter().cloned().collect();
        }

        let all_ids: Vec<String> = merged_items.iter().map(|item| php::value_to_string(&item["id"])).collect();
        let mut stored_navbar_order: Vec<String> = Vec::new();
        if !stored["navbarOrder"].is_null() && is_array(&stored["navbarOrder"]) {
          for nav_id in values(&stored["navbarOrder"]) {
            let nav_id_str = php::value_to_string(nav_id);
            let resolved_id = if built_in_by_id.contains_key(&nav_id_str) {
              nav_id_str
            } else {
              string_of(
                &[built_in_by_href.get(&nav_id_str).map_or(&Value::Null, |built_in| &built_in["id"])],
                &nav_id_str,
              )
            };
            if all_ids.contains(&resolved_id) && !stored_navbar_order.contains(&resolved_id) {
              stored_navbar_order.push(resolved_id);
            }
          }
        }

        for id in &all_ids {
          if !stored_navbar_order.contains(id) {
            stored_navbar_order.push(id.clone());
          }
        }

        let navbar_top_count = php::value_to_int(coalesce(&[&stored["navbarTopCount"], &defaults["navbarTopCount"]]).unwrap_or(&Value::Null));

        Ok::<_, laravel::Error>(json!({
          "navbarTopCount": std::cmp::max(1, std::cmp::min(10, navbar_top_count)),
          "useSeparateNavbarOrder": bool_of(&[&stored["useSeparateNavbarOrder"]], false),
          "navbarOrder": stored_navbar_order,
          "groups": defaults["groups"],
          "items": merged_items,
          "version": coalesce(&[&stored["version"]]).map_or(1, php::value_to_int),
        }))
      }
      .await;

      Ok(attempt.unwrap_or(defaults))
    })
    .await
  }

  pub async fn flush_navigation_cache() -> laravel::Result<()> {
    cache::forget("site_navigation").await?;

    Ok(())
  }
}

// ***** PHP array idioms over a decoded JSON value (no PHP source) *****

/// PHP `is_array` for a decoded JSON value: a list or a map.
fn is_array(value: &Value) -> bool {
  value.is_array() || value.is_object()
}

/// PHP `array_key_exists($key, $array)`: the key is there, also with a null value.
fn has_key(value: &Value, key: &str) -> bool {
  value.get(key).is_some()
}

/// What a PHP `foreach` visits: the items of a list, or the values of a map.
fn values(value: &Value) -> Vec<&Value> {
  match value {
    Value::Array(items) => items.iter().collect(),
    Value::Object(map) => map.values().collect(),
    _ => Vec::new(),
  }
}

/// The `$key => $value` pairs of a PHP `foreach`. The key of a list item is its position.
fn entries(value: &Value) -> Vec<(String, &Value)> {
  match value {
    Value::Array(items) => items.iter().enumerate().map(|(index, item)| (index.to_string(), item)).collect(),
    Value::Object(map) => map.iter().map(|(key, item)| (key.clone(), item)).collect(),
    _ => Vec::new(),
  }
}

/// PHP `$a ?? $b ?? ..`: the first value that is set and not null.
fn coalesce<'a>(values: &[&'a Value]) -> Option<&'a Value> {
  values.iter().copied().find(|value| !value.is_null())
}

/// PHP `(string) ($a ?? $b ?? 'default')`.
fn string_of(values: &[&Value], default: &str) -> String {
  coalesce(values).map_or_else(|| default.to_owned(), php::value_to_string)
}

/// PHP `(bool) ($a ?? $b ?? $default)`.
fn bool_of(values: &[&Value], default: bool) -> bool {
  coalesce(values).map_or(default, php::truthy)
}

/// PHP `array_merge($base, $over)` for the popup: a string key of `$over` replaces the value in place or is added at
/// the end, and a list item is added at the end under the next position. The base is the site-popup.json map, which
/// has no integer key, so the positions start at 0.
///
/// PORT NOTE: a stored value that is an empty JSON object, which PHP never wrote, stays `{}`. The `array` cast
/// (`json_decode(.., true)`) made it the empty array, which PHP printed as `[]`.
fn array_merge(base: Value, over: Value) -> Value {
  let mut merged = match json_map::of(base) {
    Value::Object(map) => map,
    _ => Map::new(),
  };
  match over {
    Value::Object(map) => {
      for (key, value) in map {
        merged.insert(key, value);
      }
    }
    Value::Array(items) => {
      for (index, item) in items.into_iter().enumerate() {
        merged.insert(index.to_string(), item);
      }
    }
    _ => {}
  }

  Value::Object(merged)
}

// PORT STATUS
//   source:     app/Models/SiteSetting.php (536 lines)
//   confidence: medium
//   todos:      0
//   notes:      popup, navigation, items and groups are serde_json::Value (the cached shape); shared() returns the struct SharedSettings; every function that reads facts returns laravel::Result; get_popup, get_navigation, shared and the flushes are async; module_icon_url and normalize_icon_url call laravel::url::to, which panics outside an application context; the icon manifest memo lives for the process; a missing navbar.topCount is an Err, as PHP threw; a stored empty JSON object in the popup prints {} where PHP printed [].
//   review:     3 fixed, 0 rejected
