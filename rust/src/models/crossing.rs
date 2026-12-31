use laravel::cache;
use laravel::db::{self, Builder, Condition};
use laravel::model::model;
use laravel::numeric::Decimal;
use laravel::prelude::*;
use laravel::time::Timestamp;
use serde_json::{Value, json};

use crate::models::concerns::has_unique_slug::HasUniqueSlug;
use crate::support::{eloquent, php};

#[model(table = "crossings")]
pub struct Crossing {
  pub id: i64,
  pub slug: String,
  pub name_ar: String,
  pub name_en: Option<String>,
  pub country: Option<String>,
  pub governorate: Option<String>,
  // TODO(port): unverified, a raw identifier model field. The column and the JSON key are `type` (models.md section 4).
  #[default]
  pub r#type: String,
  #[default]
  pub status: String,
  pub hours_ar: Option<String>,
  pub notes_ar: Option<String>,
  pub phone: Option<String>,
  #[serde(serialize_with = "eloquent::float_opt")]
  pub lat: Option<Decimal>,
  #[serde(serialize_with = "eloquent::float_opt")]
  pub lng: Option<Decimal>,
  #[default]
  pub sort_order: i64,
  #[default]
  pub is_active: bool,
  pub meta: Option<Value>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,
}

// PORT NOTE: `use HasUniqueSlug`. The trait cannot name the column, so the model gives the slug query.
impl HasUniqueSlug for Crossing {
  fn where_slug(slug: &str) -> Builder<Self> {
    Self::query().filter(Self::slug.eq(slug))
  }
}

impl Crossing {
  pub const CACHE_KEY: &'static str = "crossings:public_v1";

  pub fn scope_active() -> Condition {
    Self::is_active.eq(true)
  }

  pub fn scope_ordered(query: Builder<Self>) -> Builder<Self> {
    query.order_by(Self::sort_order).order_by(Self::id)
  }

  pub async fn forget_public_cache() -> laravel::Result<()> {
    cache::forget(Self::CACHE_KEY).await?;

    Ok(())
  }

  /// Canonical reader shared by Web, JSON API, and MCP tools: the active
  /// rows of the table. An empty table is an empty list, so a crossing an
  /// admin removed stays removed and a stale snapshot is never shown as
  /// live. The first rows come from `datasets:seed-once` at deploy.
  ///
  /// resources/data/crossings.json still gives the source attribution
  /// (`meta`), and the whole answer only while the table cannot be read
  /// (not yet migrated, or the database is down).
  ///
  /// `{meta, crossings}`. PORT NOTE: the PHP array is a `serde_json::Value`, the shape that the cache holds.
  pub async fn public_dataset() -> laravel::Result<Value> {
    let cached = cache::get::<Value>(Self::CACHE_KEY).await?;
    if let Some(cached) = cached.filter(|cached| is_array(cached) && !cached["crossings"].is_null()) {
      return Ok(cached);
    }

    let fallback = Self::from_json_fallback()?;

    // PHP `try { .. } catch (\Throwable $e)`: an error of the block falls back to the snapshot.
    let attempt: laravel::Result<Option<Value>> = async {
      let connection = db::default_connection()?;
      if connection.schema().has_table("crossings").await? {
        let rows = Self::query().filter(Self::scope_active()).scope(Self::scope_ordered).get().await?;
        let dataset = json!({
          "meta": fallback["meta"],
          "crossings": rows.iter().map(Self::to_public_payload).collect::<Vec<Value>>(),
        });
        cache::put(Self::CACHE_KEY, &dataset, 300.seconds()).await?;

        return Ok(Some(dataset));
      }

      Ok::<_, laravel::Error>(None)
    }
    .await;

    match attempt {
      Ok(Some(dataset)) => return Ok(dataset),
      Ok(None) => {}
      Err(error) => tracing::warn!(error = %error, "crossings DB read failed, falling back to JSON"),
    }

    Ok(fallback)
  }

  pub fn to_public_payload(&self) -> Value {
    // PORT NOTE: a stored empty JSON object, which PHP never wrote, stays `{}` here, also nested (`windows`,
    // `override`). The `array` cast (`json_decode(.., true)`) made it the empty array, which PHP printed as `[]`.
    let meta = self.meta.clone().filter(is_array).unwrap_or_else(|| json!([]));

    let maps_url = match coalesce(&[&meta["mapsUrl"]]) {
      Some(maps_url) => maps_url.clone(),
      None => match (&self.lat, &self.lng) {
        // PHP `sprintf('%s', $float)` is `(string) $float`.
        (Some(lat), Some(lng)) => Value::from(format!(
          "https://maps.google.com/?q={},{}",
          php::float_str(lat.to_f64().unwrap_or_default()),
          php::float_str(lng.to_f64().unwrap_or_default())
        )),
        _ => Value::Null,
      },
    };
    let opening_soon = coalesce(&[&meta["openingSoon"]]).map_or(self.status == "opening_soon", php::truthy);

    json!({
      "id": self.id,
      "slug": self.slug,
      "name_ar": self.name_ar,
      "name_en": self.name_en,
      "country": self.country,
      "governorate": self.governorate,
      "type": self.r#type,
      "status": self.status,
      "hours_ar": self.hours_ar,
      "notes_ar": self.notes_ar,
      "phone": self.phone,
      "lat": eloquent::float_value(&self.lat),
      "lng": eloquent::float_value(&self.lng),
      "sort_order": self.sort_order,
      "meta": meta,
      // Backwards-compatible keys matching resources/data/crossings.json
      "n": coalesce(&[&meta["n"]]).cloned().unwrap_or_else(|| Value::from(self.sort_order)),
      "name": self.name_ar,
      "intl": self.phone,
      "category": self.r#type,
      "direction": meta["direction"],
      "lon": eloquent::float_value(&self.lng),
      "opType": coalesce(&[&meta["opType"]]).cloned().unwrap_or_else(|| json!(self.notes_ar)),
      "windows": coalesce(&[&meta["windows"]]).cloned().unwrap_or_else(|| json!([])),
      "mapsUrl": maps_url,
      "openingSoon": opening_soon,
      "override": meta["override"],
    })
  }

  /// The bundled snapshot in the shape of the table's rows: what the
  /// seeder loads, and the answer while the table cannot be read.
  ///
  /// `{meta, crossings}`.
  pub fn from_json_fallback() -> laravel::Result<Value> {
    let path = laravel::config().app.resource_path("data/crossings.json");
    if !path.is_file() {
      return Ok(json!({ "meta": [], "crossings": [] }));
    }

    // PORT NOTE: a read error of `file_get_contents` was a warning that Laravel turned into an exception, so it is
    // an `Err` here. Bytes that are not JSON are `null` in both. An empty JSON object in the file stays `{}`, also
    // nested (`meta`, `windows`, `override`), where `json_decode(.., true)` gave the empty array that PHP printed as
    // `[]`. The checked-in snapshot has none.
    let decoded = serde_json::from_slice::<Value>(&std::fs::read(&path)?).ok();
    let Some(decoded) = decoded.filter(is_array) else {
      return Ok(json!({ "meta": [], "crossings": [] }));
    };

    // PORT NOTE: a `foreach` over a scalar `crossings` was a warning that Laravel turned into an exception, outside the
    // `try` of publicDataset. It is an `Err` here too.
    let crossings = &decoded["crossings"];
    if !crossings.is_null() && !is_array(crossings) {
      return Err(laravel::Error::msg("crossings.json: `crossings` is not an array"));
    }

    let mut rows: Vec<Value> = Vec::new();
    // PORT NOTE: the snapshot's `crossings` is a list, so `$index` is the position. A map, where PHP used the key, is
    // read as the list of its values.
    for (index, item) in values(crossings).into_iter().enumerate() {
      if !is_array(item) || !php::truthy(&item["slug"]) {
        continue;
      }

      let windows = if is_array(&item["windows"]) {
        item["windows"].clone()
      } else {
        json!([])
      };
      let opening_soon = php::truthy(&item["openingSoon"]);
      let r#override = if is_array(&item["override"]) {
        item["override"].clone()
      } else {
        Value::Null
      };

      let status = if opening_soon {
        "opening_soon".to_owned()
      } else {
        string_of(&[&r#override["status"]], "open")
      };

      let position = index as i64 + 1;
      let n = coalesce(&[&item["n"]]).cloned().unwrap_or_else(|| Value::from(position));
      let intl = if item["intl"].is_null() {
        None
      } else {
        Some(php::value_to_string(&item["intl"]))
      };
      let lat = if item["lat"].is_null() {
        Value::Null
      } else {
        php::num(php::value_to_float(&item["lat"]))
      };
      let lon = if item["lon"].is_null() {
        Value::Null
      } else {
        php::num(php::value_to_float(&item["lon"]))
      };

      rows.push(json!({
        "id": null,
        "slug": php::value_to_string(&item["slug"]),
        "name_ar": string_of(&[&item["name"]], ""),
        "name_en": null,
        "country": item["country"],
        "governorate": null,
        "type": string_of(&[&item["category"]], "crossing"),
        "status": status,
        "hours_ar": Self::format_windows_ar(&windows),
        "notes_ar": item["opType"],
        "phone": intl,
        "lat": lat,
        "lng": lon,
        "sort_order": coalesce(&[&item["n"]]).map_or(position, php::value_to_int),
        "meta": {
          "n": n,
          "direction": item["direction"],
          "opType": item["opType"],
          "windows": windows,
          "mapsUrl": item["mapsUrl"],
          "openingSoon": opening_soon,
          "override": r#override,
        },
        "n": n,
        "name": string_of(&[&item["name"]], ""),
        "intl": intl,
        "category": string_of(&[&item["category"]], "crossing"),
        "direction": item["direction"],
        "lon": lon,
        "opType": item["opType"],
        "windows": windows,
        "mapsUrl": item["mapsUrl"],
        "openingSoon": opening_soon,
        "override": r#override,
      }));
    }

    Ok(json!({
      "meta": if is_array(&decoded["meta"]) { decoded["meta"].clone() } else { json!([]) },
      "crossings": rows,
    }))
  }

  /// PORT NOTE: PHP typed `$windows` as an array, a list or a map. The caller passes the decoded JSON value.
  pub fn format_windows_ar(windows: &Value) -> Option<String> {
    if is_empty_array(windows) {
      return None;
    }

    let mut parts: Vec<String> = Vec::new();
    for win in values(windows) {
      if !is_array(win) {
        continue;
      }
      let label = if php::truthy(&win["label"]) {
        format!("{}: ", php::trim(&php::value_to_string(&win["label"])))
      } else {
        String::new()
      };
      if php::truthy(&win["h24"]) {
        parts.push(format!("{label}على مدار الساعة"));
      } else if php::truthy(&win["start"]) && php::truthy(&win["end"]) {
        parts.push(format!(
          "{label}{} - {}",
          php::value_to_string(&win["start"]),
          php::value_to_string(&win["end"])
        ));
      }
    }

    if parts.is_empty() { None } else { Some(parts.join(" | ")) }
  }
}

// ***** PHP array idioms over a decoded JSON value (no PHP source) *****

/// PHP `is_array` for a decoded JSON value: a list or a map.
fn is_array(value: &Value) -> bool {
  value.is_array() || value.is_object()
}

/// PHP `$array === []`: an empty list or an empty map.
fn is_empty_array(value: &Value) -> bool {
  match value {
    Value::Array(items) => items.is_empty(),
    Value::Object(map) => map.is_empty(),
    _ => false,
  }
}

/// What a PHP `foreach` visits: the items of a list, or the values of a map.
fn values(value: &Value) -> Vec<&Value> {
  match value {
    Value::Array(items) => items.iter().collect(),
    Value::Object(map) => map.values().collect(),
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

// PORT STATUS
//   source:     app/Models/Crossing.php (238 lines)
//   confidence: medium
//   todos:      1
//   notes:      public_dataset and from_json_fallback return serde_json::Value ({meta, crossings}), the cached shape; to_public_payload returns a Value; public_dataset, forget_public_cache are async and return laravel::Result; format_windows_ar takes &Value; HasUniqueSlug impl gives where_slug; scope_ordered takes a Builder; lat and lng are Option<Decimal> with eloquent::float_opt; the type column is the raw field r#type, which no probe ran (the TODO); an empty JSON object prints {} where PHP printed [] (PORT NOTE).
//   review:     4 fixed, 0 rejected
