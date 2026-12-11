//! The population atlas's two public datasets: the master data (demographic
//! figures by source, and rainfall by year) and the environmental report.
//! Both are remembered for an hour (PopulationCache).
//!
//! PORT NOTE: the class has no constructor parameter and no property, so it is a module of free functions
//! (DECISIONS.md, Structure). `$atlas->master()` is `population_atlas::master().await`.

use indexmap::IndexMap;
use laravel::cache;
use laravel::db;
use laravel::time::ToSpan;
use laravel::time::civil::Date;
use serde_json::{Map, Value, json};

use crate::models::population::population_environmental_log::PopulationEnvironmentalLog;
use crate::services::population::population_cache;
use crate::support::json_map;
use crate::support::php;

const REMEMBER_SECONDS: i64 = 3600;

// PORT NOTE: the three reads select a column subset and only print it, so each is a `db::table` row struct
// (DECISIONS.md, Database). The fields are the selected columns, in the order of the PHP `select`.
#[derive(Debug, db::FromRow)]
struct DemographicRow {
  data_type: String,
  source_id: i64,
  note: Option<String>,
  date: Option<Date>,
  source_url: Option<String>,
  city_name: String,
  value: i64,
}

#[derive(Debug, db::FromRow)]
struct RainfallRow {
  pcode: String,
  year: i64,
  rainfall: f64,
  rainfall_avg: f64,
}

#[derive(Debug, db::FromRow)]
struct EnvironmentalLogRow {
  city_name: String,
  lat: f64,
  lon: f64,
  population_ref: Option<i64>,
  current_conditions: Value,
  forecast_summary: Value,
  climate_trends: Value,
  air_quality: Value,
  drought_risk: Value,
  historical_summary: Value,
}

/// Demographic figures and rainfall.
///
/// `groups` is keyed by data type (`population`, `idp`, `environmental`,
/// ...), each a list of sources whose `cities` map a city name to its
/// figure. `rainfall_data` is keyed by governorate p-code, each a list of
/// years. Both are JSON objects, also when empty.
///
/// `{groups: {<type>: [{source_id, note?, date?, source_url?, cities: {<city>: int}}]},
/// rainfall_data: {<pcode>: [{year, rainfall, rainfall_avg}]}}`.
///
/// PORT NOTE: the PHP array is a `serde_json::Value`, the shape that the cache holds (foundation.md section 5).
pub async fn master() -> laravel::Result<Value> {
  let mut data: Value = cache::remember(population_cache::MASTER, REMEMBER_SECONDS.seconds(), async || build_master().await).await?;

  Ok(json!({
    "groups": json_map::of(data.get_mut("groups").map(Value::take).unwrap_or(Value::Null)),
    "rainfall_data": json_map::of(data.get_mut("rainfall_data").map(Value::take).unwrap_or(Value::Null)),
  }))
}

/// The environmental report: per city, the stored weather and climate
/// readings, with country-level context and a summary.
///
/// `cities` is keyed by city name. A city's six readings are objects whose
/// keys appear only when the weather source answered for them; a reading
/// with nothing in it is `{}`.
///
/// `{metadata: {country, report_date, data_sources, cities_analyzed},
/// cities: {<city>: {coordinates: {latitude, longitude}, population, current_conditions, daily_forecast_summary,
/// climate_trends, air_quality, drought_risk, historical_summary}},
/// country_level: {world_bank_climate_data: {status}, climate_context: {classification, main_climate_challenges,
/// key_water_basins}},
/// summary: {total_cities_analyzed, data_collection_date, key_findings, recommendations}}`.
pub async fn environment() -> laravel::Result<Value> {
  let mut report: Value = cache::remember(population_cache::ENVIRONMENT, REMEMBER_SECONDS.seconds(), async || {
    build_environment().await
  })
  .await?;

  // A reading with nothing in it is stored as an empty array: send it as
  // the object it is, like a filled one.
  let mut cities = report.get_mut("cities").map(Value::take).unwrap_or(Value::Null);
  if let Some(cities) = cities.as_object_mut() {
    for (_city, entry) in cities.iter_mut() {
      let Some(entry) = entry.as_object_mut() else {
        continue;
      };
      for reading in [
        "current_conditions",
        "daily_forecast_summary",
        "climate_trends",
        "air_quality",
        "drought_risk",
        "historical_summary",
      ] {
        let value = entry.get_mut(reading).map(Value::take).unwrap_or(Value::Null);
        entry.insert(
          reading.to_owned(),
          json_map::of(if value.is_array() || value.is_object() { value } else { json!([]) }),
        );
      }
    }
  }
  if let Some(report) = report.as_object_mut() {
    report.insert("cities".to_owned(), json_map::of(cities));
  }

  Ok(report)
}

/// `{groups: {..}, rainfall_data: {..}}`.
async fn build_master() -> laravel::Result<Value> {
  // TODO(port): `get::<DemographicRow>()`, a `db::FromRow` struct with an `Option<Date>` field from the table builder,
  // is not in verified.md (11.7 reads tuples). The same form is in governorate_data_service.rs (`PopulationRow`).
  let demographics = db::table("pop_demographics")
    .select(["data_type", "source_id", "note", "date", "source_url", "city_name", "value"])
    .get::<DemographicRow>()
    .await?;
  let mut grouped: IndexMap<String, IndexMap<i64, Value>> = IndexMap::new();

  for item in demographics {
    let r#type = item.data_type.clone();
    let source_id = item.source_id;

    // PORT NOTE: `cities` starts as an object. PHP printed a list when the city names of a source were the texts
    // `0`, `1`, .. in order, which no stored name is.
    let source = grouped.entry(r#type).or_default().entry(source_id).or_insert_with(|| {
      json!({
        "source_id": source_id,
        "note": item.note,
        "date": item.date.as_ref().map(|date| php::date_format(date, "Y-m-d")),
        "source_url": item.source_url,
        "cities": {},
      })
    });

    source["cities"][item.city_name.as_str()] = Value::from(item.value);
  }

  let mut formatted_demographics = Map::new();
  for (r#type, sources) in grouped {
    formatted_demographics.insert(r#type, Value::Array(sources.into_values().collect()));
  }

  let env_logs = PopulationEnvironmentalLog::query().pluck(PopulationEnvironmentalLog::city_name).await?;

  if !env_logs.is_empty() {
    let mut env_cities = Map::new();
    for city in env_logs {
      env_cities.insert(city, Value::from(1));
    }

    let env_availability = json!([
      {
        "source_id": 1,
        "cities": env_cities,
      },
    ]);

    if !formatted_demographics.contains_key("environmental") {
      formatted_demographics.insert("environmental".to_owned(), env_availability);
    }
  }

  // TODO(port): `get::<RainfallRow>()`, a `db::FromRow` struct from the table builder with a YEAR column as `i64`
  // (database db/neutral/row.rs:368) and a FLOAT column as `f64`, is not in verified.md.
  let rainfall = db::table("pop_rainfall")
    .select(["pcode", "year", "rainfall", "rainfall_avg"])
    .order_by("year")
    .get::<RainfallRow>()
    .await?;
  let mut rainfall_data: IndexMap<String, Vec<Value>> = IndexMap::new();

  for item in rainfall {
    // `or_default` is the PHP `if (! isset(..)) { .. = []; }`.
    rainfall_data.entry(item.pcode).or_default().push(json!({
      "year": item.year,
      "rainfall": php::num(item.rainfall),
      "rainfall_avg": php::num(item.rainfall_avg),
    }));
  }

  Ok(json!({
    "groups": formatted_demographics,
    "rainfall_data": rainfall_data,
  }))
}

async fn build_environment() -> laravel::Result<Value> {
  // TODO(port): `get::<EnvironmentalLogRow>()`, a `db::FromRow` struct with `serde_json::Value` fields on JSON columns
  // from the table builder, is not in verified.md. `Value` decodes a JSON column (database neutral/row.rs:494).
  let env_logs = db::table("pop_environmental_log")
    .select([
      "city_name",
      "lat",
      "lon",
      "population_ref",
      "current_conditions",
      "forecast_summary",
      "climate_trends",
      "air_quality",
      "drought_risk",
      "historical_summary",
    ])
    .get::<EnvironmentalLogRow>()
    .await?;
  let mut cities_data = Map::new();

  for log in env_logs {
    // The six readings hold Open-Meteo floats, and the PHP `array` cast printed `25` for 25.0.
    cities_data.insert(
      log.city_name,
      json!({
        "coordinates": {
          "latitude": php::num(log.lat),
          "longitude": php::num(log.lon),
        },
        "population": log.population_ref,
        "current_conditions": php::whole_floats_as_integers(log.current_conditions),
        "daily_forecast_summary": php::whole_floats_as_integers(log.forecast_summary),
        "climate_trends": php::whole_floats_as_integers(log.climate_trends),
        "air_quality": php::whole_floats_as_integers(log.air_quality),
        "drought_risk": php::whole_floats_as_integers(log.drought_risk),
        "historical_summary": php::whole_floats_as_integers(log.historical_summary),
      }),
    );
  }

  let metadata = json!({
    "country": "Syria",
    "report_date": php::to_iso8601_string(&laravel::now()),
    "data_sources": ["Open-Meteo", "NASA POWER", "World Bank Climate API"],
    "cities_analyzed": cities_data.len(),
  });

  let country_level = json!({
    "world_bank_climate_data": {
      "status": "Data available via SyriaClimateService",
    },
    "climate_context": {
      "classification": "Mostly semi-arid to arid",
      "main_climate_challenges": [
        "Water scarcity and declining groundwater levels",
        "Increasing drought frequency and severity",
        "Rising temperatures and heat waves",
        "Rainfall pattern changes affecting agriculture",
        "Air quality concerns in urban areas",
      ],
      "key_water_basins": [
        "Euphrates River Basin",
        "Orontes River Basin",
        "Yarmouk River Basin",
        "Barada and Awaj Basin",
        "Coastal Basin",
      ],
    },
  });

  // PHP `in_array` without the strict flag: a text must be equal, and `true == 'High'` holds.
  let drought_high_count = cities_data
    .values()
    .map(|entry| &entry["drought_risk"]["drought_risk"])
    .filter(|r| matches!(r, Value::String(s) if s == "High" || s == "Very High") || r.as_bool() == Some(true))
    .count();

  // PHP `$aqi > 75` over a decoded JSON value: a numeric text compares as a number, any other text compares with
  // the text `75`, an array is greater than a number, and null and a bool are not.
  let aqi_poor_count = cities_data
    .values()
    .map(|entry| &entry["air_quality"]["estimated_aqi"])
    .filter(|aqi| match aqi {
      Value::Number(number) => number.as_f64().is_some_and(|number| number > 75.0),
      Value::String(s) if php::is_numeric(s) => php::to_float(s) > 75.0,
      Value::String(s) => s.as_str() > "75",
      Value::Array(_) | Value::Object(_) => true,
      Value::Null | Value::Bool(_) => false,
    })
    .count();

  let key_findings = [
    format!("{drought_high_count}/{} cities at high/very high drought risk", cities_data.len()),
    format!("{aqi_poor_count}/{} cities with poor air quality conditions", cities_data.len()),
    format!("Generated by Laravel Climate Service at {}", php::to_date_time_string(&laravel::now())),
  ];

  let summary = json!({
    "total_cities_analyzed": cities_data.len(),
    "data_collection_date": php::to_iso8601_string(&laravel::now()),
    "key_findings": key_findings,
    "recommendations": [
      "Implement water conservation and efficient irrigation systems",
      "Develop drought-resistant agricultural practices",
      "Monitor air quality in major urban centers",
      "Enhance early warning systems for extreme weather events",
      "Invest in renewable energy to reduce pollution",
    ],
  });

  Ok(json!({
    "metadata": metadata,
    "cities": cities_data,
    "country_level": country_level,
    "summary": summary,
  }))
}

// PORT STATUS
//   source:     app/Services/Population/PopulationAtlas.php (247 lines)
//   confidence: medium
//   todos:      3
//   notes:      a module of free functions (no state): master() and environment() are async and return laravel::Result<Value>, and the cache holds the same Value; the three column-subset reads are db::table row structs (DemographicRow with Option<Date>, RainfallRow with the YEAR column as i64 and FLOAT as f64, EnvironmentalLogRow with six serde_json::Value fields on JSON columns), none of which verified.md has as a FromRow form; floats go through php::num and the six readings through php::whole_floats_as_integers; not from verified.md: cache::remember with a Value and an i64 `.seconds()` lifetime (the form of feed_service.rs and prayer_times_service.rs), `Value::take` through `get_mut`, IndexMap::into_values, index assignment `source["cities"][name] = ..` on a json! object, laravel::now() (as in tierlist_leaderboard.rs); on MySQL a JSON column returns its keys sorted, as PHP read them in production; no test yet: call each function twice (the cache hit) and compare
//   review:     1 fixed, 0 rejected
