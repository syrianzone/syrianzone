//! Enriches the canonical ministries & sovereign bodies dataset (`resources/data/government/ministries.json`) with
//! live read-only data from GovtOfficial (portraits, bios, CV links), OfficialEntity (official accounts &
//! websites), GovApp (published ministry apps), and Promise (minister promises).
//!
//! PORT NOTE: the class has no state, so it is a module of free functions (DECISIONS.md, Structure and names). A
//! PHP array from the facts file or built around its raw values is a `serde_json::Value`: the raw fields pass
//! through with the type the file gives them. Keys keep their insertion order (`preserve_order`).
//!
//! PORT NOTE: PHP raised an `ErrorException` for a key that an entry does not have (`$raw['slug']`). Indexing a
//! `Value` gives `null` there. The file is checked in, so this path is a broken deploy in both languages
//! (support/facts.rs has the same note).

use indexmap::IndexMap;
use laravel::prelude::*;
use serde::Serialize;
use serde_json::{Map, Value, json};

use crate::models::gov_app::GovApp;
use crate::models::govt_official::GovtOfficial;
use crate::models::official_entity::OfficialEntity;
use crate::models::promise::Promise;
use crate::models::promise_co_speaker::PromiseCoSpeaker;
use crate::models::promise_speaker::PromiseSpeaker;
use crate::support::{arabic_search, facts, json_map, php};

/// The return of `seo_context`: PHP `array{ministry, website, same_as}`.
#[derive(Clone, Debug, Serialize)]
pub struct SeoContext {
  pub ministry: Value,
  pub website: Option<String>,
  pub same_as: Vec<String>,
}

/// One item of `ministry_links_for_official`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct MinistryLink {
  pub slug: String,
  pub href: String,
  pub name_ar: String,
  pub kind: String,
  pub status: String,
  pub is_current: bool,
  pub role_title: String,
}

/// The value of `$speakerMeta[$id]` in `load_related_promises`.
struct SpeakerMeta {
  name: String,
  slug: String,
  is_current: bool,
}

/// All raw entries from `resources/data/government/ministries.json`.
pub fn all_raw() -> laravel::Result<Vec<&'static Value>> {
  Ok(list(&facts::ministries()?["ministries"]).iter().collect())
}

pub fn slugs() -> laravel::Result<Vec<String>> {
  Ok(all_raw()?.into_iter().map(|m| php::value_to_string(&m["slug"])).collect())
}

pub fn find_raw(slug: &str) -> laravel::Result<Option<&'static Value>> {
  for entry in all_raw()? {
    if entry["slug"].as_str() == Some(slug) {
      return Ok(Some(entry));
    }
  }

  Ok(None)
}

/// Full Inertia payload for `/ministries`, also the public API's `data`.
/// The shape is the documented contract: `meta`, `eras`, `restructurings`, `all_ministries`, `stats`.
pub async fn index_payload() -> laravel::Result<Value> {
  let facts = facts::ministries()?;
  let raw_list: Vec<&Value> = list(&facts["ministries"]).iter().collect();
  let officials_by_slug = load_officials_for(&raw_list).await;
  let entities_by_id = load_entities_for(&raw_list).await;
  let by_slug = index_by_slug(&raw_list);

  let enriched: Vec<Value> = raw_list
    .iter()
    .map(|entry| enrich_summary(entry, &officials_by_slug, &entities_by_id, &by_slug))
    .collect();

  let current_cabinet: Vec<&Value> = enriched.iter().filter(|m| m["kind"] == "ministry" && m["status"] == "current").collect();
  let historical_ministries: Vec<&Value> = enriched.iter().filter(|m| m["kind"] == "ministry" && m["status"] != "current").collect();
  let sovereign_bodies: Vec<&Value> = enriched.iter().filter(|m| m["kind"] == "sovereign").collect();

  let restructurings: Vec<Value> = list(&facts["restructurings"])
    .iter()
    .map(|r| {
      union(
        r,
        [
          ("from_ministries", json!(resolve_slug_refs(&r["from_slugs"], &by_slug))),
          ("to_ministries", json!(resolve_slug_refs(&r["to_slugs"], &by_slug))),
        ],
      )
    })
    .collect();

  Ok(json!({
    "meta": facts["meta"],
    "eras": facts["eras"],
    "restructurings": restructurings,
    // One copy of every entry: the page splits it into the current
    // cabinet, historical ministries and sovereign bodies itself.
    "all_ministries": enriched,
    "stats": {
      "current_ministries": current_cabinet.len(),
      "historical_ministries": historical_ministries.len(),
      "sovereign_bodies": sovereign_bodies.len(),
      "eras_count": list(&facts["eras"]).len(),
    },
  }))
}

/// The index payload with `all_ministries` narrowed for the public API:
/// by kind, by status, and by an Arabic-folded search over the slug, the
/// names and the current minister's name. The other sections stay whole.
///
/// PORT NOTE: the PHP defaults (`''` for each argument) are gone. A caller passes `""`.
pub async fn filtered_index_payload(kind: &str, status: &str, query: &str) -> laravel::Result<Value> {
  let mut index = index_payload().await?;
  let folded = arabic_search::fold(query);

  let all_ministries: Vec<Value> = list(&index["all_ministries"])
    .iter()
    .filter(|m| {
      if !kind.is_empty() && m["kind"].as_str() != Some(kind) {
        return false;
      }
      if !status.is_empty() && m["status"].as_str() != Some(status) {
        return false;
      }
      if folded.is_empty() {
        return true;
      }

      arabic_search::fold(
        &[
          php::value_to_string(&m["slug"]),
          php::value_to_string(&m["name_ar"]),
          php::value_to_string(&m["name_en"]),
          string_or(&m["current_holder"]["name"], ""),
        ]
        .join(" "),
      )
      .contains(&folded)
    })
    .cloned()
    .collect();
  index["all_ministries"] = Value::Array(all_ministries);

  Ok(index)
}

/// Full Inertia payload for `/ministries/{slug}`, or null when slug does
/// not exist. Also the public API's `data`, so the shape is the contract: `meta`, `eras`, `ministry`,
/// `official_accounts`, `gov_apps`, `promises`, `sources`, `siblings`.
pub async fn show_payload(slug: &str) -> laravel::Result<Option<Value>> {
  let facts = facts::ministries()?;
  let raw_list: Vec<&Value> = list(&facts["ministries"]).iter().collect();
  let Some(raw) = find_raw(slug)? else {
    return Ok(None);
  };

  let officials_by_slug = load_officials_for(&[raw]).await;
  let entities_by_id = load_entities_for(&[raw]).await;
  let by_slug = index_by_slug(&raw_list);

  let mut ministry = enrich_summary(raw, &officials_by_slug, &entities_by_id, &by_slug);
  ministry["lineage_events"] = list(&raw["lineage_events"])
    .iter()
    .map(|ev| union(ev, [("related_ministries", json!(resolve_slug_refs(&ev["related_slugs"], &by_slug)))]))
    .collect();

  let entity_ids = unique(
    std::iter::once(&raw["official_entity_id"])
      .chain(list(&raw["related_entity_ids"]))
      .filter(|id| php::truthy(id))
      .map(php::value_to_string)
      .collect(),
  );

  let official_accounts = build_official_accounts(raw, &entities_by_id);
  let gov_apps = load_related_gov_apps(&entity_ids).await;
  let promises = load_related_promises(list(&raw["holders"]), &officials_by_slug).await;
  let sources = collect_sources(raw, &facts["meta"]);

  // Sibling quick navigation: current ministries (or sovereign bodies if this is sovereign)
  let siblings: Vec<Value> = raw_list
    .iter()
    .filter(|m| m["slug"].as_str() != Some(slug) && m["kind"] == raw["kind"] && m["status"] == "current")
    .map(|m| {
      json!({
        "slug": m["slug"],
        "name_ar": m["name_ar"],
        "status": m["status"],
        "kind": m["kind"],
      })
    })
    .collect();

  Ok(Some(json!({
    "meta": facts["meta"],
    "eras": facts["eras"],
    "ministry": ministry,
    "official_accounts": official_accounts,
    "gov_apps": gov_apps,
    "promises": promises,
    "sources": sources,
    "siblings": siblings,
  })))
}

/// Resolve enriched SEO context for a single ministry slug (used by MinistryPreview).
pub async fn seo_context(slug: &str) -> laravel::Result<Option<SeoContext>> {
  let Some(raw) = find_raw(slug)? else {
    return Ok(None);
  };

  let officials_by_slug = load_officials_for(&[raw]).await;
  let entities_by_id = load_entities_for(&[raw]).await;
  let by_slug = index_by_slug(&all_raw()?);

  let summary = enrich_summary(raw, &officials_by_slug, &entities_by_id, &by_slug);
  let primary_entity = match &raw["official_entity_id"] {
    Value::Null => None,
    id => entities_by_id.get(&php::value_to_string(id)),
  };

  let mut website: Option<String> = None;
  let mut same_as: Vec<String> = Vec::new();
  if let Some(primary_entity) = primary_entity {
    for (platform, url) in socials_entries(primary_entity.socials.as_ref()) {
      let Some(url) = url.as_str() else {
        continue;
      };
      let trimmed = php::trim(url);
      if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) || !filter_validate_url(trimmed) {
        continue;
      }
      if platform == "website" && website.is_none() {
        website = Some(trimmed.to_owned());
      }
      same_as.push(trimmed.to_owned());
    }
  }

  Ok(Some(SeoContext {
    ministry: summary,
    website,
    same_as: unique(same_as),
  }))
}

/// Ministry/sovereign-body pages associated with a given GovtOfficial (for cross-links on `/govtcvs/{slug}`).
pub fn ministry_links_for_official(official: &GovtOfficial) -> laravel::Result<Vec<MinistryLink>> {
  let mut links: Vec<MinistryLink> = Vec::new();
  let mut seen: IndexMap<String, usize> = IndexMap::new();

  for entry in all_raw()? {
    for holder in list(&entry["holders"]).iter().chain(list(&entry["deputies"])) {
      if holder["govtcvs_slug"].as_str() != Some(official.slug.as_str()) {
        continue;
      }
      let slug = php::value_to_string(&entry["slug"]);
      if let Some(&index) = seen.get(&slug) {
        // Prefer current status if the same official held the ministry across eras
        if php::truthy(&holder["is_current"]) {
          links[index].is_current = true;
        }

        continue;
      }
      seen.insert(slug.clone(), links.len());
      links.push(MinistryLink {
        href: format!("/ministries/{slug}"),
        slug,
        name_ar: php::value_to_string(&entry["name_ar"]),
        kind: php::value_to_string(&entry["kind"]),
        status: php::value_to_string(&entry["status"]),
        is_current: php::truthy(&holder["is_current"]),
        role_title: php::value_to_string(&holder["title"]),
      });
    }
  }

  // Both sorts are stable: `usort` since PHP 8.0, and `sort_by_key`.
  links.sort_by_key(|a| std::cmp::Reverse(a.is_current));

  Ok(links)
}

/// Map of `/ministries` and `/ministries/{slug}` => list of portrait URLs rendered on those pages
/// (used by ImageSitemapBuilder).
pub async fn portraits_by_path() -> laravel::Result<IndexMap<String, Vec<String>>> {
  let raw_list = all_raw()?;
  let officials_by_slug = load_officials_for(&raw_list).await;

  let mut by_path: IndexMap<String, Vec<String>> = IndexMap::new();
  let mut hub_images: Vec<String> = Vec::new();

  for entry in raw_list {
    let slug = php::value_to_string(&entry["slug"]);
    let mut page_images: Vec<String> = Vec::new();

    for holder in list(&entry["holders"]).iter().chain(list(&entry["deputies"])) {
      let Some(cv_slug) = holder["govtcvs_slug"].as_str().filter(|cv_slug| !cv_slug.is_empty()) else {
        continue;
      };
      let Some(official) = officials_by_slug.get(cv_slug) else {
        continue;
      };
      let portrait = official.resolved_portrait();
      if let Some(portrait) = portrait.filter(|portrait| !php::trim(portrait).is_empty()) {
        page_images.push(portrait.clone());
        if php::truthy(&holder["is_current"]) && entry["status"] == "current" {
          hub_images.push(portrait);
        }
      }
    }

    let unique = unique(page_images);
    if !unique.is_empty() {
      by_path.insert(format!("/ministries/{slug}"), unique);
    }
  }

  let unique_hub = unique(hub_images);
  if !unique_hub.is_empty() {
    by_path.insert("/ministries".to_owned(), unique_hub);
  }

  Ok(by_path)
}

async fn load_officials_for(entries: &[&Value]) -> IndexMap<String, GovtOfficial> {
  let mut slugs: Vec<String> = Vec::new();
  for entry in entries {
    for holder in list(&entry["holders"]).iter().chain(list(&entry["deputies"])) {
      if php::truthy(&holder["govtcvs_slug"]) {
        slugs.push(php::value_to_string(&holder["govtcvs_slug"]));
      }
    }
  }

  let slugs = unique(slugs);
  if slugs.is_empty() {
    return IndexMap::new();
  }

  // PORT NOTE: PHP `catch (\Throwable)` is the `Err` arm. A panic is not caught.
  // `is_in(&Vec<String>)` on a `String` column is the form of services/voting_service.rs:212.
  // TODO(port): a `with` tuple that mixes relation functions and a nested `Relation.with((..))` is not in verified.md
  // (11.6 has each form alone). It is from the IntoEager impls, db/model/relation.rs:512 to 551.
  let officials = GovtOfficial::query()
    .filter(GovtOfficial::scope_published())
    .filter(GovtOfficial::slug.is_in(&slugs))
    .with((
      GovtOfficial::official_entity,
      GovtOfficial::candidate,
      GovtOfficial::promise_speaker.with((PromiseSpeaker::candidate, PromiseSpeaker::official_entity)),
    ))
    .get()
    .await;

  match officials {
    Ok(officials) => officials.into_iter().map(|official| (official.slug.clone(), official)).collect(),
    Err(_) => IndexMap::new(),
  }
}

async fn load_entities_for(entries: &[&Value]) -> IndexMap<String, OfficialEntity> {
  let mut ids: Vec<String> = Vec::new();
  for entry in entries {
    if php::truthy(&entry["official_entity_id"]) {
      ids.push(php::value_to_string(&entry["official_entity_id"]));
    }
    for rel_id in list(&entry["related_entity_ids"]) {
      if let Some(rel_id) = rel_id.as_str().filter(|rel_id| !rel_id.is_empty()) {
        ids.push(rel_id.to_owned());
      }
    }
  }

  let ids = unique(ids);
  if ids.is_empty() {
    return IndexMap::new();
  }

  let entities = OfficialEntity::query()
    .filter(OfficialEntity::is_active.eq(true))
    .filter(OfficialEntity::id.is_in(&ids))
    .get()
    .await;

  match entities {
    Ok(entities) => entities.into_iter().map(|entity| (entity.id.clone(), entity)).collect(),
    Err(_) => IndexMap::new(),
  }
}

fn index_by_slug<'a>(entries: &[&'a Value]) -> IndexMap<String, &'a Value> {
  let mut map = IndexMap::new();
  for entry in entries {
    map.insert(php::value_to_string(&entry["slug"]), *entry);
  }

  map
}

fn enrich_summary(
  raw: &Value,
  officials_by_slug: &IndexMap<String, GovtOfficial>,
  entities_by_id: &IndexMap<String, OfficialEntity>,
  by_slug: &IndexMap<String, &Value>,
) -> Value {
  let holders: Vec<Value> = list(&raw["holders"]).iter().map(|h| enrich_holder(h, officials_by_slug)).collect();
  let deputies: Vec<Value> = list(&raw["deputies"]).iter().map(|d| enrich_holder(d, officials_by_slug)).collect();

  let mut current_holder: Option<&Value> = None;
  for holder in &holders {
    if holder["is_current"] == true {
      current_holder = Some(holder);
      break;
    }
  }

  let primary_entity = match &raw["official_entity_id"] {
    Value::Null => None,
    id => entities_by_id.get(&php::value_to_string(id)),
  };

  json!({
    "slug": raw["slug"],
    "kind": raw["kind"],
    "name_ar": raw["name_ar"],
    "name_en": coalesce(&raw["name_en"], json!("")),
    "status": raw["status"],
    "sort_order": coalesce(&raw["sort_order"], json!(999)),
    "official_entity_id": raw["official_entity_id"],
    "entity_image": primary_entity.and_then(|entity| entity.image.clone()),
    "entity_description_ar": primary_entity.and_then(|entity| entity.description_ar.clone()),
    "predecessors": resolve_slug_refs(&raw["predecessors"], by_slug),
    "successors": resolve_slug_refs(&raw["successors"], by_slug),
    "lineage_summary_ar": raw["lineage_summary_ar"],
    "jard_url": coalesce(&raw["jard_url"], json!("https://jard.chat/government")),
    "current_holder": current_holder,
    "holders": holders,
    "deputies": deputies,
  })
}

fn enrich_holder(holder: &Value, officials_by_slug: &IndexMap<String, GovtOfficial>) -> Value {
  let cv_slug = holder["govtcvs_slug"].as_str();
  let official = cv_slug
    .filter(|cv_slug| !cv_slug.is_empty())
    .and_then(|cv_slug| officials_by_slug.get(cv_slug));

  json!({
    "name": php::value_to_string(&holder["name"]),
    "title": php::value_to_string(&holder["title"]),
    "era": string_or(&holder["era"], "transitional_2025"),
    "start_date": holder["start_date"],
    "end_date": holder["end_date"],
    "is_current": php::truthy(&holder["is_current"]),
    "decree": holder["decree"],
    "notes": holder["notes"],
    "source_url": string_or(&holder["source_url"], "https://jard.chat/government"),
    "source_label": string_or(&holder["source_label"], "جَرد"),
    "govtcvs_slug": official.map(|official| official.slug.clone()),
    "govtcvs_url": official.map(|official| format!("/govtcvs/{}", official.slug)),
    "portrait_url": official.and_then(GovtOfficial::resolved_portrait),
    "bio_summary_ar": official.and_then(|official| official.bio_summary_ar.clone()),
    "office_status": official.map(|official| official.office_status.clone()),
    "cv_completeness": official.map(|official| official.cv_completeness.clone()),
  })
}

/// The items are PHP `array{slug: string, name_ar: string, status: string, kind: string}`.
fn resolve_slug_refs(slugs: &Value, by_slug: &IndexMap<String, &Value>) -> Vec<Value> {
  let mut out = Vec::new();
  for r#ref in list(slugs) {
    // PORT NOTE: PHP `isset($bySlug[$ref])` also takes an integer `$ref`. The file has strings only.
    let Some(m) = r#ref.as_str().and_then(|r#ref| by_slug.get(r#ref)) else {
      continue;
    };
    out.push(json!({
      "slug": php::value_to_string(&m["slug"]),
      "name_ar": php::value_to_string(&m["name_ar"]),
      "status": php::value_to_string(&m["status"]),
      "kind": php::value_to_string(&m["kind"]),
    }));
  }

  out
}

/// PHP `array{primary: ?array, affiliated: list<array>}`.
fn build_official_accounts(raw: &Value, entities_by_id: &IndexMap<String, OfficialEntity>) -> Value {
  let serialize = |entity: &OfficialEntity| -> Value {
    let mut socials = Map::new();
    for (k, v) in socials_entries(entity.socials.as_ref()) {
      if let Some(v) = v.as_str().filter(|v| !php::trim(v).is_empty()) {
        socials.insert(k, json!(php::trim(v)));
      }
    }

    let name_ar = if php::truthy_str(&entity.name_ar) {
      &entity.name_ar
    } else {
      &entity.name
    };

    json!({
      "id": entity.id,
      "name_ar": name_ar,
      "name_en": entity.name,
      "description_ar": entity.description_ar,
      "image": entity.image,
      "socials": json_map::of(Value::Object(socials)),
      "syofficial_url": format!("/syofficial?q={}", php::urlencode(name_ar)),
    })
  };

  let primary_id = raw["official_entity_id"].as_str();
  let primary = primary_id.and_then(|primary_id| entities_by_id.get(primary_id)).map(&serialize);

  let mut affiliated: Vec<Value> = Vec::new();
  for rel_id in list(&raw["related_entity_ids"]) {
    if let Some(rel_id) = rel_id.as_str()
      && Some(rel_id) != primary_id
      && let Some(entity) = entities_by_id.get(rel_id)
    {
      affiliated.push(serialize(entity));
    }
  }

  json!({
    "primary": primary,
    "affiliated": affiliated,
  })
}

async fn load_related_gov_apps(entity_ids: &[String]) -> Vec<Value> {
  if entity_ids.is_empty() {
    return Vec::new();
  }

  // `GovApp::not_trashed()` is the SoftDeletes scope that PHP adds to `GovApp::query()`.
  // TODO(port): `is_in(&[String])` on the `Option<String>` column `official_entity_id` is not in verified.md and no
  // earlier file has it. It is from model/column.rs:644.
  let apps = GovApp::query()
    .filter(GovApp::not_trashed())
    .filter(GovApp::is_active.eq(true))
    .filter(GovApp::official_entity_id.is_in(entity_ids))
    .order_by(GovApp::order_column)
    .get()
    .await;

  match apps {
    Ok(apps) => apps
      .iter()
      .map(|app| {
        json!({
          "id": app.id,
          "name_ar": app.name_ar.as_deref().filter(|name_ar| php::truthy_str(name_ar)).unwrap_or(&app.name),
          "description_ar": app
            .description_ar
            .as_deref()
            .filter(|description_ar| php::truthy_str(description_ar))
            .or(app.description.as_deref()),
          "icon": app.icon,
          "has_guide": app.has_rich_guide(),
          "url": if app.has_rich_guide() { format!("/govapps/{}", app.id) } else { "/govapps".to_owned() },
          "website": app.links.as_ref().and_then(|links| links.get("website")),
        })
      })
      .collect(),
    Err(_) => Vec::new(),
  }
}

/// Published promises made by ministers/leaders of this ministry.
async fn load_related_promises(holders: &[Value], officials_by_slug: &IndexMap<String, GovtOfficial>) -> Vec<Value> {
  let mut speaker_meta: IndexMap<String, SpeakerMeta> = IndexMap::new();
  for holder in holders {
    let Some(official) = holder["govtcvs_slug"].as_str().and_then(|cv_slug| officials_by_slug.get(cv_slug)) else {
      continue;
    };
    let Some(promise_speaker_id) = official.promise_speaker_id.as_deref().filter(|id| php::truthy_str(id)) else {
      continue;
    };
    speaker_meta.insert(
      promise_speaker_id.to_owned(),
      SpeakerMeta {
        name: if php::truthy_str(&official.display_name_ar) {
          official.display_name_ar.clone()
        } else {
          official.full_name_ar.clone()
        },
        slug: official.slug.clone(),
        is_current: php::truthy(&holder["is_current"]),
      },
    );
  }

  if speaker_meta.is_empty() {
    return Vec::new();
  }

  let speaker_ids: Vec<String> = speaker_meta.keys().cloned().collect();

  // PORT NOTE: the `try` block is this async block, and `catch (\Throwable)` is `unwrap_or_default`.
  let rows: laravel::Result<Vec<Value>> = async {
    let today = Promise::today()?;
    // `Promise::not_trashed()` is the SoftDeletes scope that PHP adds to `Promise::published()`.
    // PORT NOTE: `speaker` is a required `BelongsTo<PromiseSpeaker>` (models/promise.rs), so PHP
    // `$p->speaker?->name ?? ''` has no null arm here. A promise whose speaker row is missing fails the whole query
    // (framework tests/model_relations.rs, `a_required_relation_with_no_row_fails_to_load_at_the_query`), and the
    // `promises` list becomes `[]`, where PHP listed the rows with `speaker_name` set to `''`. The foreign key of
    // `promises.speaker_id` with `restrictOnDelete` (2026_11_08_100000_create_promises_tables) makes this unreachable
    // on an intact database.
    // TODO(port): `exists_where` inside `|` is from models.md section 5 and db/model/relation.rs:175, not from
    // verified.md (11.5 has `has_where` only).
    // TODO(port): a `with` tuple of a relation function and `Relation.query(fn item)` is not in verified.md (11.6 has
    // `query` with a closure, alone). The models name this form (models/promise.rs, `co_speaker_rows_order`).
    let rows = Promise::query()
      .filter(Promise::not_trashed())
      .filter(Promise::scope_published())
      .with((Promise::speaker, Promise::co_speaker_rows.query(Promise::co_speaker_rows_order)))
      .filter(Promise::speaker_id.is_in(&speaker_ids) | Promise::co_speaker_rows.exists_where(PromiseCoSpeaker::speaker_id.is_in(&speaker_ids)))
      .order_by(Promise::statement_date.desc())
      .order_by(Promise::number.desc())
      .limit(12)
      .get()
      .await?;

    let mut out: Vec<Value> = Vec::new();
    for p in &rows {
      let state = p.display_state(Some(&today))?;
      let mut matched_speaker = speaker_meta.get(&p.speaker_id);
      if matched_speaker.is_none() {
        for row in p.co_speaker_rows.iter() {
          if let Some(meta) = speaker_meta.get(&row.speaker_id) {
            matched_speaker = Some(meta);
            break;
          }
        }
      }

      out.push(json!({
        "id": p.id,
        "number": p.number,
        "title": p.title,
        "status": p.status,
        "display_state": state,
        "statement_date": php::to_date_string(&p.statement_date),
        "deadline_date": p.deadline_date.as_ref().map(php::to_date_string),
        "speaker_name": matched_speaker.map_or_else(|| p.speaker.name.clone(), |meta| meta.name.clone()),
        "speaker_slug": matched_speaker.map(|meta| meta.slug.clone()),
        "is_current_minister": matched_speaker.is_some_and(|meta| meta.is_current),
        "url": format!("/promises/{}", p.number.map(|number| number.to_string()).unwrap_or_default()),
      }));
    }

    Ok(out)
  }
  .await;

  rows.unwrap_or_default()
}

/// Deduplicated reference sources for a ministry page. The items are PHP `array{label_ar: string, url: string}`.
///
/// PORT NOTE: the PHP literals have U+2014 between the two parts of a label. It is written as an escape here,
/// because the style bans the character in source files. The text is the same.
fn collect_sources(raw: &Value, meta: &Value) -> Vec<Value> {
  let mut by_url: IndexMap<String, Value> = IndexMap::new();

  let mut add = |url: Option<&str>, label: String| {
    let Some(url) = url.filter(|url| !php::trim(url).is_empty()) else {
      return;
    };
    let clean = php::trim(url).to_owned();
    if !by_url.contains_key(&clean) {
      by_url.insert(clean.clone(), json!({ "label_ar": label, "url": clean }));
    }
  };

  // PORT NOTE: the closure takes `?string`. PHP coerced a number to its text there. The file has strings only.
  add(
    raw["jard_url"].as_str(),
    format!("جَرد \u{2014} {}", php::value_to_string(&raw["name_ar"])),
  );
  add(
    meta["source_url"].as_str(),
    string_or(&meta["source_name_ar"], "جَرد \u{2014} هيكلية الحكومة السورية"),
  );

  for holder in list(&raw["holders"]).iter().chain(list(&raw["deputies"])) {
    let url = holder["source_url"].as_str();
    let label = if php::truthy(&holder["decree"]) {
      format!(
        "{} \u{2014} {}",
        php::value_to_string(&holder["decree"]),
        php::value_to_string(&holder["name"])
      )
    } else if !holder["source_label"].is_null() {
      php::value_to_string(&holder["source_label"])
    } else {
      format!("مصدر سجل {}", php::value_to_string(&holder["name"]))
    };
    add(url, label);
  }

  for ev in list(&raw["lineage_events"]) {
    let label = if !ev["decree"].is_null() {
      php::value_to_string(&ev["decree"])
    } else {
      string_or(&ev["label_ar"], "مصدر التعديل الهيكلي")
    };
    add(ev["source_url"].as_str(), label);
  }

  by_url.into_values().collect()
}

// ***** PHP array idioms *****

/// PHP `$value ?? []` under a `foreach` or an `array_map`: the items of a list, and nothing for a missing key or
/// a null.
///
/// PORT NOTE: PHP would also walk a keyed map, and fail on a scalar. The facts file has lists at every such key.
fn list(value: &Value) -> &[Value] {
  value.as_array().map(Vec::as_slice).unwrap_or_default()
}

/// PHP `$value ?? $default`.
fn coalesce(value: &Value, default: Value) -> Value {
  if value.is_null() { default } else { value.clone() }
}

/// PHP `(string) ($value ?? $default)`.
fn string_or(value: &Value, default: &str) -> String {
  if value.is_null() {
    default.to_owned()
  } else {
    php::value_to_string(value)
  }
}

/// PHP `$row + [..]`: the keys of `row` stay, and a key of `extra` is added only when `row` does not have it.
fn union<const N: usize>(row: &Value, extra: [(&str, Value); N]) -> Value {
  let mut map = row.as_object().cloned().unwrap_or_default();
  for (key, value) in extra {
    if !map.contains_key(key) {
      map.insert(key.to_owned(), value);
    }
  }

  Value::Object(map)
}

/// PHP `array_values(array_unique($values))` for a list of strings: the first of each text stays.
fn unique(values: Vec<String>) -> Vec<String> {
  let mut out: Vec<String> = Vec::new();
  for value in values {
    if !out.contains(&value) {
      out.push(value);
    }
  }

  out
}

/// PHP `is_array($entity->socials)` and `foreach ($entity->socials as $k => $v)` on the `AsJsonMap` value: a JSON
/// object, or a list, whose indexes become the keys (the form of `GovtOfficial::resolved_socials`).
fn socials_entries(socials: Option<&Value>) -> Vec<(String, &Value)> {
  match socials {
    Some(Value::Object(map)) => map.iter().map(|(platform, url)| (platform.clone(), url)).collect(),
    Some(Value::Array(items)) => items.iter().enumerate().map(|(platform, url)| (platform.to_string(), url)).collect(),
    _ => Vec::new(),
  }
}

/// PHP `filter_var($url, FILTER_VALIDATE_URL) !== false`: a port of `php_filter_validate_url` (ext/filter
/// logical_filters.c) on `php::parse_url`. The `url` crate reads a URL by the WHATWG rules and accepts hosts that PHP
/// rejects.
///
/// TODO(port): the address in a bracketed host goes to `Ipv6Addr`, not to a port of `_php_filter_validate_ipv6`. The
/// two were not compared on odd addresses.
pub fn filter_validate_url(url: &str) -> bool {
  // `php_filter_url` removes every other byte, and a string that became shorter fails.
  if !url
    .bytes()
    .all(|byte| byte.is_ascii_alphanumeric() || br#"$-_.+!*'(),{}|\^~[]`<>#%";/?:@&="#.contains(&byte))
  {
    return false;
  }

  let Some(parts) = php::parse_url(url) else {
    return false;
  };
  let Some(scheme) = parts.scheme.as_deref() else {
    return false;
  };

  if scheme.eq_ignore_ascii_case("http") || scheme.eq_ignore_ascii_case("https") {
    let Some(host) = parts.host.as_deref() else {
      return false;
    };
    let is_ipv6 = host
      .strip_prefix('[')
      .and_then(|host| host.strip_suffix(']'))
      .is_some_and(|address| address.parse::<std::net::Ipv6Addr>().is_ok());
    if !is_ipv6 && !filter_validate_hostname(host) {
      return false;
    }
  }

  // Some schemes allow the host to be empty.
  if parts.host.is_none() && !matches!(scheme, "mailto" | "news" | "file") {
    return false;
  }

  parts.user.as_deref().is_none_or(is_userinfo_valid) && parts.pass.as_deref().is_none_or(is_userinfo_valid)
}

/// PHP `_php_filter_validate_domain($domain, FILTER_FLAG_HOSTNAME)`, statement for statement.
///
/// PORT NOTE: source looks wrong, a label that ends with `-` passes when a dot follows it and that dot ends the
/// host (`a-.`). A byte past the end reads as the `\0` that ends the C string.
fn filter_validate_hostname(domain: &str) -> bool {
  let bytes = domain.as_bytes();
  let at = |index: usize| bytes.get(index).copied().unwrap_or(0);

  // The trailing dot is ignored, and it does not count in the 253 bytes.
  let end = if bytes.last() == Some(&b'.') { bytes.len() - 1 } else { bytes.len() };
  if end > 253 {
    return false;
  }

  if !at(0).is_ascii_alphanumeric() {
    return false;
  }

  let mut label = 1;
  for (s, byte) in bytes[..end].iter().copied().enumerate() {
    if byte == b'.' {
      // The first byte is alphanumeric, so `s` is 1 or more here.
      if at(s + 1) == b'.' || !at(s - 1).is_ascii_alphanumeric() || !at(s + 1).is_ascii_alphanumeric() {
        return false;
      }
      label = 1;
    } else {
      if label > 63 || ((byte != b'-' || at(s + 1) == 0) && !byte.is_ascii_alphanumeric()) {
        return false;
      }
      label += 1;
    }
  }

  true
}

/// PHP `is_userinfo_valid` of ext/filter. PORT NOTE: source looks wrong, the first digit of a `%XX` must be decimal.
fn is_userinfo_valid(userinfo: &str) -> bool {
  let bytes = userinfo.as_bytes();
  let mut p = 0;
  while p < bytes.len() {
    if bytes[p].is_ascii_alphanumeric() || b"-._~!$&'()*+,;=:".contains(&bytes[p]) {
      p += 1;
    } else if bytes[p] == b'%' && p + 3 <= bytes.len() && bytes[p + 1].is_ascii_digit() && bytes[p + 2].is_ascii_hexdigit() {
      p += 3;
    } else {
      return false;
    }
  }

  true
}

#[cfg(test)]
mod tests {
  use super::filter_validate_url;

  /// Each value is `filter_var($url, FILTER_VALIDATE_URL) !== false` on PHP 8.4.24.
  #[test]
  fn filter_validate_url_matches_php() {
    let cases: &[(&str, bool)] = &[
      ("https://my_site.gov.sy", false),
      ("https://-a.com", false),
      ("https://a-.com/x", false),
      ("https://a..com", false),
      ("http://example.com/\x01", false),
      ("https://example.com\\path", false),
      ("http://user:p@ss@x.com", false),
      ("https://a-./", true),
      ("https://a.com.", true),
      ("https://a.com..", false),
      ("https://a-", false),
      ("https://a-/x", false),
      ("http://[::1]/", true),
      ("http://[::1]:80/x", true),
      ("http://[fe80::1%eth0]/", false),
      ("http://[1.2.3.4]/", false),
      ("http://[]/", false),
      ("http://1.2.3.4/", true),
      ("https://x.com:8080/p?q=1#f", true),
      ("https://u:p@x.com/", true),
      ("https://u%2Fa@x.com/", true),
      ("https://u%A0@x.com/", false),
      ("https://u%zz@x.com/", false),
      ("https://u%2@x.com", false),
      ("https://u<@x.com/", false),
      ("https:///x", false),
      ("https://", false),
      ("http://?q", false),
      ("https://x.com/\u{627}", false),
      ("http://exa mple.com", false),
      ("https://a.b-c.d", true),
      ("https://a.-b.c", false),
      ("https://a.b-.c", false),
      ("https://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.com", true),
      ("https://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.com", false),
      ("https://x.com:99999/", false),
      ("https://x.com:/", true),
      ("https://x.com:0/", true),
      ("HTTPS://X.com/", true),
      ("https://x.com/a b", false),
      ("https://x.com/%zz", true),
      ("https://x.com/~{}|^[]`<>\"", true),
      ("https://@x.com/", true),
      ("https://:@x.com/", true),
      ("https://:p@x.com", true),
      ("https://u:@x.com", true),
      ("https://a@b@c.com/", false),
      ("https://x.com?a@b", true),
      ("https://x.com#a@b", true),
      ("https://.a.com", false),
      ("https://a.com-", false),
      ("https://a.com-.", true),
      ("https://1", true),
      ("https://a.b.c.d.e.", true),
      ("https://xn--mgbtf8fl.sy/", true),
      ("https://www.facebook.com/SyrianMOFA?locale=ar_AR", true),
      ("https://t.me/s/x_y", true),
      ("https://x.com/@handle", true),
      ("http://a:b:c@d.com", true),
      ("https://a.com:80:90/", false),
      ("https://[::1", false),
      ("https://a]b.com", false),
      ("https://a.com./x", true),
      ("https://a_b@x.com/", true),
      ("https://x.com\t", false),
      ("https://x.com/\x7f", false),
      ("https://x.com/\u{e9}", false),
      ("mailto:a@b.c", true),
      ("ftp://x.y", true),
      ("javascript:alert(1)", false),
      ("//x.y/p", false),
      ("x.com", false),
      ("news:a", true),
      ("file:///etc", true),
      ("http:x.com", false),
      ("https://a.com/?x='(1)'", true),
      ("https://a.com;b", false),
      ("https://a.com,b/", false),
      ("https://a+b.com", false),
      ("https://a.com?", true),
      ("https://a.com#", true),
    ];
    for (url, expected) in cases {
      assert_eq!(filter_validate_url(url), *expected, "{url:?}");
    }

    let long: [(String, bool); 5] = [
      (format!("https://{}.com", "a".repeat(63)), true),
      (format!("https://{}.com", "a".repeat(64)), false),
      (format!("https://{}a", "a.".repeat(126)), true),
      (format!("https://{}a", "a.".repeat(127)), false),
      (format!("https://{}", "a.".repeat(127)), true),
    ];
    for (url, expected) in &long {
      assert_eq!(filter_validate_url(url), *expected, "{url:?}");
    }
  }
}

// PORT STATUS
//   source:     app/Services/Ministries/MinistryDirectoryService.php (736 lines)
//   confidence: medium
//   todos:      5
//   notes:      module of free functions (no state). Payloads are serde_json::Value built with json! in the PHP key order (raw facts fields pass through), seo_context returns Option<SeoContext> and ministry_links_for_official Vec<MinistryLink> (Serialize structs), portraits_by_path IndexMap<String, Vec<String>>. all_raw, slugs, find_raw and ministry_links_for_official are sync and return laravel::Result (facts can fail); index_payload, filtered_index_payload(kind, status, query, no defaults), show_payload, seo_context and portraits_by_path are async. The four loaders swallow a query Err as PHP caught Throwable. Not from verified.md: Relation::exists_where inside `|` (models.md section 5), a tuple of with() that mixes relation methods and a nested Eager on a BelongsTo<Option<_>> (IntoEager impls, db/model/relation.rs:512 to 551), Relation::query with a fn item for the ordered co_speaker_rows, is_in(&[String]) on the Option<String> column gov_apps.official_entity_id (model/column.rs:644), Value == bool and Value == Value comparisons (serde_json), a const generic helper, let chains. Each of the first four has a TODO(port) at its site; is_in(&Vec<String>) on a String column is the form of services/voting_service.rs:212. filter_validate_url is a port of php_filter_validate_url on php::parse_url with the hostname and userinfo rules of ext/filter (a PHP model of it matched filter_var on 400000 fuzzed URLs on 8.4.24), the bracketed IPv6 host goes to std Ipv6Addr (TODO); the url crate is no longer used here. A #[cfg(test)] module holds 86 golden cases from PHP 8.4.24. A promise with no speaker row fails the eager load and gives promises [] (unreachable: FK restrictOnDelete).
//   review:     5 fixed, 0 rejected
