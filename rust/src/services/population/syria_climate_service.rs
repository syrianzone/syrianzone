use std::collections::BTreeMap;
use std::fmt;

use indexmap::IndexMap;
use laravel::console::Console;
use laravel::http::client;
use laravel::model::update;
use laravel::prelude::*;
use laravel::task;
use laravel::time::ToSpan;
use serde_json::{Map, Value, json};

use crate::models::population::population_environmental_log::PopulationEnvironmentalLog;
use crate::support::facts;
use crate::support::php;

/// PORT NOTE: a plain struct, built with `SyriaClimateService::new()`. PHP builds it with `new` in the command and with
/// `app(..)` in one test, and its only state is the console of the run, a `&mut Console` that a container singleton
/// cannot hold. The `$progressBar` property is not ported: nothing reads or writes it, and a field that is never read
/// fails clippy.
///
/// PORT NOTE: `update_all_cities` holds `&self` over the awaits of `process_city`, so its future is `Send` only when
/// `Console` is `Sync`. Its fields are (laravel-rust-console-0.1.3 console/output.rs:20, signals.rs:141 to 151, 208):
/// read in the source, no probe compiles a stored console.
pub struct SyriaClimateService<'a> {
  output: Option<&'a mut Console>,
}

/// PORT NOTE: no PHP source. A PHP `\Error` (DivisionByZeroError, TypeError, ValueError) is not an `\Exception`, so
/// the `catch (\Exception $e)` of `update_all_cities` lets it through, and the run stops. This type marks those
/// errors. Every other error is an `\Exception` there.
#[derive(Debug)]
pub struct PhpError(pub String);

impl fmt::Display for PhpError {
  fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
    f.write_str(&self.0)
  }
}

impl std::error::Error for PhpError {}

impl<'a> SyriaClimateService<'a> {
  pub fn new() -> Self {
    Self { output: None }
  }

  pub fn set_output(mut self, output: &'a mut Console) -> Self {
    self.output = Some(output);
    self
  }

  pub async fn update_all_cities(&mut self) -> laravel::Result<()> {
    let mut cities = PopulationEnvironmentalLog::all().await?;
    let total_cities = cities.len();

    if total_cities == 0 {
      tracing::warn!("No cities found in pop_environmental_log table");
      return Ok(());
    }

    let mut processed = 0;

    for city in &mut cities {
      // PORT NOTE: the PHP `try` also holds the `usleep` and the `writeln`. Neither fails here.
      match self.process_city(city).await {
        Ok(()) => {
          task::sleep(500.milliseconds()).await;

          if let Some(output) = self.output.as_mut() {
            processed += 1;
            output.line(format!("✓ Processed {processed}/{total_cities}: {}", city.city_name));
          }
        }
        Err(e) if !e.is::<PhpError>() => {
          tracing::error!(exception = %e, city_id = city.id, "Failed to process city {}: {e}", city.city_name);

          if let Some(output) = self.output.as_mut() {
            processed += 1;
            output.line(format!("✗ Failed {processed}/{total_cities}: {}", city.city_name));
          }
        }
        Err(e) => return Err(e),
      }
    }

    Ok(())
  }

  pub async fn process_city(&self, city: &mut PopulationEnvironmentalLog) -> laravel::Result<()> {
    let current_weather = self.fetch_current_weather(city.lat, city.lon).await?;

    if !php::truthy(&current_weather) {
      tracing::warn!("No current weather data retrieved for {}", city.city_name);
    }

    task::sleep(500.milliseconds()).await;

    let historical_weather = self.fetch_historical_weather(city.lat, city.lon, 5).await?;

    if !php::truthy(&historical_weather) {
      tracing::warn!("No historical weather data retrieved for {}", city.city_name);
    }

    task::sleep(500.milliseconds()).await;

    let current_conditions = self.build_current_conditions(&current_weather)?;
    let forecast_summary = self.build_forecast_summary(&current_weather)?;
    let climate_trends = self.calculate_climate_trends(&historical_weather)?;
    let air_quality = self.estimate_air_quality(&current_weather);
    let drought_risk = self.analyze_drought_risk(&historical_weather)?;
    let historical_summary = self.build_historical_summary(&historical_weather)?;

    // TODO(port): UNVERIFIED: `update!` on a `&mut PopulationEnvironmentalLog` binding, as place_image_service.rs
    // does. verified.md 11.4 has `let mut post` only. Also unverified: a `serde_json::Value` as the value of a JSON
    // column in `update!`.
    // The `array` cast stores `json_encode` text, which prints a whole float without `.0`.
    update!(city {
      current_conditions: php::whole_floats_as_integers(current_conditions),
      forecast_summary: php::whole_floats_as_integers(forecast_summary),
      climate_trends: php::whole_floats_as_integers(climate_trends),
      air_quality: php::whole_floats_as_integers(air_quality),
      drought_risk: php::whole_floats_as_integers(drought_risk),
      historical_summary: php::whole_floats_as_integers(historical_summary),
      last_updated_at: laravel::now(),
    })
    .await?;

    tracing::info!("Successfully updated environmental data for {}", city.city_name);

    Ok(())
  }

  async fn fetch_current_weather(&self, lat: f64, lon: f64) -> laravel::Result<Value> {
    // PORT NOTE: Guzzle builds the query with `http_build_query`, which prints a float as `(string) $float` does.
    let response = match client::get("https://api.open-meteo.com/v1/forecast")
      .query(json!({
        "latitude": php::float_str(lat),
        "longitude": php::float_str(lon),
        "current": "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,rain,showers,snowfall,weather_code,cloud_cover,pressure_msl,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m",
        "daily": "temperature_2m_max,temperature_2m_min,temperature_2m_mean,apparent_temperature_max,apparent_temperature_min,sunrise,sunset,daylight_duration,sunshine_duration,precipitation_sum,rain_sum,precipitation_hours,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant",
        "timezone": "auto",
      }))
      .timeout(30.seconds())
      .await
    {
      Ok(response) => response,
      Err(e) => {
        tracing::error!(exception = %e, lat = lat, lon = lon, "Exception fetching current weather");
        return Ok(json!([]));
      }
    };

    if response.successful() {
      return json_array(&response);
    }

    tracing::error!(
      status = response.status().as_u16(),
      body = %response.text(),
      lat = lat,
      lon = lon,
      "Open-Meteo current weather API failed"
    );

    Ok(json!([]))
  }

  async fn fetch_historical_weather(&self, lat: f64, lon: f64, years: i64) -> laravel::Result<Value> {
    // PORT NOTE: source looks wrong, `now()` is a mutable Carbon (the app does not switch to CarbonImmutable), so
    // `$endDate->subYears($years)` moves `$endDate` too and returns the same object. Both dates are the day that is
    // two days and `$years` years back, and the archive answers one day. Ported as it is.
    let two_days_ago = laravel::now().minus(2.days());
    let mut end_date = two_days_ago.minus(years.years());
    // Carbon lets February 29 minus `$years` overflow to March 1 of a common year. jiff stops at February 28.
    if two_days_ago.month() == 2 && two_days_ago.day() == 29 && end_date.day() == 28 {
      end_date = end_date.plus(1.day());
    }
    let start_date = end_date.clone();

    let response = match client::get("https://archive-api.open-meteo.com/v1/archive")
      .query(json!({
        "latitude": php::float_str(lat),
        "longitude": php::float_str(lon),
        "start_date": php::date_format(&start_date, "Y-m-d"),
        "end_date": php::date_format(&end_date, "Y-m-d"),
        "daily": "temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum,wind_speed_10m_max,et0_fao_evapotranspiration,surface_pressure_mean",
        "timezone": "auto",
      }))
      .timeout(60.seconds())
      .await
    {
      Ok(response) => response,
      Err(e) => {
        tracing::error!(exception = %e, lat = lat, lon = lon, "Exception fetching historical weather");
        return Ok(json!([]));
      }
    };

    if response.successful() {
      return json_array(&response);
    }

    tracing::error!(
      status = response.status().as_u16(),
      body = %response.text(),
      lat = lat,
      lon = lon,
      "Open-Meteo historical weather API failed"
    );

    Ok(json!([]))
  }

  fn calculate_climate_trends(&self, historical_data: &Value) -> laravel::Result<Value> {
    let mut trends = Map::new();

    if !php::truthy(historical_data) || historical_data["daily"].is_null() {
      return Ok(php_array(trends));
    }

    let daily = &historical_data["daily"];

    if daily["time"].is_null() || daily["temperature_2m_mean"].is_null() {
      return Ok(php_array(trends));
    }

    // `ksort` by year: a BTreeMap keeps its keys sorted.
    let mut yearly_data: BTreeMap<i64, YearlyData> = BTreeMap::new();

    for (index, date_string) in each(&daily["time"])?.into_iter().enumerate() {
      let year = php::to_int(&php::date_format(&parse(date_string)?, "Y"));

      let yearly = yearly_data.entry(year).or_insert(YearlyData {
        temp_sum: 0.0,
        temp_count: 0,
        precip_sum: 0.0,
      });

      let temperature = at(&daily["temperature_2m_mean"], index);
      if !temperature.is_null() {
        yearly.temp_sum += php::value_to_float(temperature);
        yearly.temp_count += 1;
      }

      let precipitation = at(&daily["precipitation_sum"], index);
      if !precipitation.is_null() {
        yearly.precip_sum += php::value_to_float(precipitation);
      }
    }

    let years: Vec<i64> = yearly_data.keys().copied().collect();

    if years.len() < 2 {
      return Ok(php_array(trends));
    }

    let first_year = years[0];
    let last_year = years[years.len() - 1];

    let first_year_avg_temp = divide(yearly_data[&first_year].temp_sum, yearly_data[&first_year].temp_count as f64)?;
    let last_year_avg_temp = divide(yearly_data[&last_year].temp_sum, yearly_data[&last_year].temp_count as f64)?;

    let temp_change = last_year_avg_temp - first_year_avg_temp;
    trends.insert("temperature_trend_celsius".to_owned(), json!(php::round(temp_change, 2)));
    trends.insert(
      "temperature_change_rate_per_year".to_owned(),
      json!(php::round(temp_change / (years.len() - 1) as f64, 3)),
    );

    let first_year_precip = yearly_data[&first_year].precip_sum;
    let last_year_precip = yearly_data[&last_year].precip_sum;

    let rainfall_change = last_year_precip - first_year_precip;
    trends.insert("rainfall_trend_mm".to_owned(), json!(php::round(rainfall_change, 2)));

    let total_precipitation: f64 = yearly_data.values().map(|yearly| yearly.precip_sum).sum();
    trends.insert(
      "average_annual_rainfall_mm".to_owned(),
      json!(php::round(total_precipitation / yearly_data.len() as f64, 2)),
    );

    if !daily["surface_pressure_mean"].is_null() {
      let pressures = items(&daily["surface_pressure_mean"])?;
      let avg_pressure = divide(array_sum(&pressures), pressures.len() as f64)?;
      trends.insert("avg_surface_pressure_hpa".to_owned(), json!(php::round(avg_pressure, 1)));
    }

    Ok(php_array(trends))
  }

  fn estimate_air_quality(&self, weather_data: &Value) -> Value {
    let mut aqi_data = Map::new();
    aqi_data.insert("estimated".to_owned(), json!(true));
    aqi_data.insert("method".to_owned(), json!("Weather-based estimation"));

    let current = &weather_data["current"];

    let mut factors = Map::new();
    factors.insert("wind_speed_m_s".to_owned(), or(&current["wind_speed_10m"], json!(0)));
    factors.insert("humidity_percent".to_owned(), or(&current["relative_humidity_2m"], json!(0)));
    factors.insert("cloud_cover_percent".to_owned(), or(&current["cloud_cover"], json!(0)));
    factors.insert("pressure_msl_hpa".to_owned(), or(&current["pressure_msl"], json!(1013)));
    aqi_data.insert("factors".to_owned(), Value::Object(factors));

    let wind_speed = php::value_to_float(&current["wind_speed_10m"]);

    let aqi_category;
    let aqi_score;
    if wind_speed < 5.0 {
      aqi_category = "Poor (Low dispersion)";
      aqi_score = 100;
    } else if wind_speed < 10.0 {
      aqi_category = "Moderate";
      aqi_score = 70;
    } else {
      aqi_category = "Good (Good dispersion)";
      aqi_score = 40;
    }

    aqi_data.insert("estimated_aqi".to_owned(), json!(aqi_score));
    aqi_data.insert("category".to_owned(), json!(aqi_category));
    aqi_data.insert("health_recommendation".to_owned(), json!(self.get_health_recommendation(aqi_score)));

    Value::Object(aqi_data)
  }

  fn get_health_recommendation(&self, aqi_score: i64) -> String {
    if aqi_score <= 50 {
      "Air quality is good. Outdoor activities are safe.".to_owned()
    } else if aqi_score <= 75 {
      "Moderate air quality. Sensitive individuals should limit prolonged outdoor exertion.".to_owned()
    } else {
      "Poor air quality. Everyone should limit prolonged outdoor exertion.".to_owned()
    }
  }

  fn analyze_drought_risk(&self, precipitation_data: &Value) -> laravel::Result<Value> {
    let mut drought_analysis = Map::new();

    if !php::truthy(precipitation_data) || precipitation_data["daily"].is_null() {
      return Ok(php_array(drought_analysis));
    }

    let daily = &precipitation_data["daily"];

    if daily["time"].is_null() || daily["precipitation_sum"].is_null() {
      return Ok(php_array(drought_analysis));
    }

    // The months stay in the order of their first day in the data, as the PHP array keeps them.
    let mut monthly_rainfall: IndexMap<i64, Vec<&Value>> = IndexMap::new();

    for (index, date_string) in each(&daily["time"])?.into_iter().enumerate() {
      let month = php::to_int(&php::date_format(&parse(date_string)?, "n"));

      let values = monthly_rainfall.entry(month).or_default();

      let precipitation = at(&daily["precipitation_sum"], index);
      if !precipitation.is_null() {
        values.push(precipitation);
      }
    }

    let mut monthly_averages: IndexMap<i64, f64> = IndexMap::new();
    for (month, values) in &monthly_rainfall {
      if !values.is_empty() {
        monthly_averages.insert(*month, array_sum(values) / values.len() as f64);
      }
    }

    let mut dry_season_months = Vec::new();
    let mut wet_season_months = Vec::new();

    for (month, avg) in &monthly_averages {
      if *avg < 20.0 {
        dry_season_months.push(*month);
      } else {
        wet_season_months.push(*month);
      }
    }

    drought_analysis.insert("dry_season_months".to_owned(), json!(dry_season_months));
    drought_analysis.insert("wet_season_months".to_owned(), json!(wet_season_months));

    let annual_precipitation = monthly_averages.values().fold(0.0, |sum, avg| sum + avg) * 30.44;
    let annual_precipitation_mm = php::round(annual_precipitation, 2);
    drought_analysis.insert("annual_precipitation_mm".to_owned(), json!(annual_precipitation_mm));

    if annual_precipitation_mm < 300.0 {
      drought_analysis.insert("drought_risk".to_owned(), json!("Very High"));
      drought_analysis.insert("classification".to_owned(), json!("Arid/Semi-arid"));
    } else if annual_precipitation_mm < 600.0 {
      drought_analysis.insert("drought_risk".to_owned(), json!("High"));
      drought_analysis.insert("classification".to_owned(), json!("Semi-arid"));
    } else {
      drought_analysis.insert("drought_risk".to_owned(), json!("Moderate"));
      drought_analysis.insert("classification".to_owned(), json!("Sub-humid"));
    }

    Ok(php_array(drought_analysis))
  }

  fn build_current_conditions(&self, weather_data: &Value) -> laravel::Result<Value> {
    let mut conditions = Map::new();

    if !php::truthy(weather_data) || weather_data["current"].is_null() {
      return Ok(php_array(conditions));
    }

    let current = &weather_data["current"];

    conditions.insert("temperature_celsius".to_owned(), current["temperature_2m"].clone());
    conditions.insert("feels_like_celsius".to_owned(), current["apparent_temperature"].clone());
    conditions.insert("humidity_percent".to_owned(), current["relative_humidity_2m"].clone());
    conditions.insert("precipitation_mm".to_owned(), or(&current["precipitation"], json!(0)));
    conditions.insert("wind_speed_kmh".to_owned(), or(&current["wind_speed_10m"], json!(0)));
    conditions.insert("wind_direction_degrees".to_owned(), current["wind_direction_10m"].clone());
    conditions.insert("pressure_msl_hpa".to_owned(), current["pressure_msl"].clone());
    conditions.insert("pressure_surface_hpa".to_owned(), current["surface_pressure"].clone());
    conditions.insert("cloud_cover_percent".to_owned(), current["cloud_cover"].clone());

    let weather_code = or(&current["weather_code"], json!(0));
    conditions.insert(
      "weather_description".to_owned(),
      json!(self.get_weather_description(int_param(&weather_code)?)?),
    );

    Ok(php_array(conditions))
  }

  fn build_forecast_summary(&self, weather_data: &Value) -> laravel::Result<Value> {
    let mut summary = Map::new();

    if !php::truthy(weather_data) || weather_data["daily"].is_null() {
      return Ok(php_array(summary));
    }

    let daily = &weather_data["daily"];

    if !daily["temperature_2m_max"].is_null() && items(&daily["temperature_2m_max"])?.len() > 1 {
      summary.insert("tomorrow_max_temp_c".to_owned(), at(&daily["temperature_2m_max"], 1).clone());
    }

    if !daily["temperature_2m_min"].is_null() && items(&daily["temperature_2m_min"])?.len() > 1 {
      summary.insert("tomorrow_min_temp_c".to_owned(), at(&daily["temperature_2m_min"], 1).clone());
    }

    if !daily["precipitation_sum"].is_null() && items(&daily["precipitation_sum"])?.len() > 1 {
      summary.insert("tomorrow_precipitation_mm".to_owned(), at(&daily["precipitation_sum"], 1).clone());
    }

    Ok(php_array(summary))
  }

  fn build_historical_summary(&self, historical_data: &Value) -> laravel::Result<Value> {
    let mut summary = Map::new();

    if !php::truthy(historical_data) || historical_data["daily"].is_null() {
      return Ok(php_array(summary));
    }

    let daily = &historical_data["daily"];

    if !daily["time"].is_null() {
      let time = &daily["time"];
      summary.insert("period_start".to_owned(), at(time, 0).clone());
      let count = items(time)?.len();
      summary.insert(
        "period_end".to_owned(),
        count.checked_sub(1).map_or(Value::Null, |last| at(time, last).clone()),
      );
    }

    if !daily["temperature_2m_max"].is_null() {
      let values = items(&daily["temperature_2m_max"])?;
      summary.insert(
        "avg_max_temp_c".to_owned(),
        json!(php::round(divide(array_sum(&values), values.len() as f64)?, 2)),
      );
    }

    if !daily["temperature_2m_min"].is_null() {
      let values = items(&daily["temperature_2m_min"])?;
      summary.insert(
        "avg_min_temp_c".to_owned(),
        json!(php::round(divide(array_sum(&values), values.len() as f64)?, 2)),
      );
    }

    if !daily["precipitation_sum"].is_null() {
      let values = items(&daily["precipitation_sum"])?;
      summary.insert("total_precipitation_mm".to_owned(), json!(php::round(array_sum(&values), 2)));
    }

    if !daily["wind_speed_10m_max"].is_null() {
      let values = items(&daily["wind_speed_10m_max"])?;
      summary.insert("max_wind_speed_kmh".to_owned(), json!(php::round(max(&values)?, 2)));
    }

    if !daily["surface_pressure_mean"].is_null() {
      let values = items(&daily["surface_pressure_mean"])?;
      summary.insert(
        "avg_surface_pressure_hpa".to_owned(),
        json!(php::round(divide(array_sum(&values), values.len() as f64)?, 2)),
      );
    }

    Ok(php_array(summary))
  }

  /// The stored English wording of a WMO code. The table is
  /// `resources/data/weather.json` (the atlas's Arabic labels and the
  /// aggregator's copy are built from the same rows), so the description a log
  /// row carries and the label the client prints cannot diverge.
  fn get_weather_description(&self, code: i64) -> laravel::Result<String> {
    Ok(
      facts::weather_codes()?
        .get(&code)
        .cloned()
        .unwrap_or_else(|| format!("Unknown (code: {code})")),
    )
  }
}

impl Default for SyriaClimateService<'_> {
  fn default() -> Self {
    Self::new()
  }
}

// ***** helpers with no PHP source: the PHP array semantics that the methods above lean on *****

// PORT NOTE: the readings go through `php::value_to_float`, which casts every value. Open-Meteo sends a number or a
// null there. For a text or an array PHP differs: `+=`, `round` and `max` are a TypeError or a warning, `array_sum`
// skips an array with a warning, and `$windSpeed < 5` compares a text that is not numeric as text.

struct YearlyData {
  temp_sum: f64,
  temp_count: i64,
  precip_sum: f64,
}

/// A PHP array that goes to an `array` cast: an empty one is stored as `[]`, a filled one as an object.
fn php_array(map: Map<String, Value>) -> Value {
  if map.is_empty() { json!([]) } else { Value::Object(map) }
}

/// `$response->json()` behind the `array` return type: a body that is not a JSON array or object is a TypeError.
fn json_array(response: &client::Response) -> laravel::Result<Value> {
  match response.json::<Value>() {
    Ok(body) if body.is_array() || body.is_object() => Ok(body),
    _ => Err(PhpError("Return value must be of type array".to_owned()).into()),
  }
}

/// `$value ?? $default`.
fn or(value: &Value, default: Value) -> Value {
  if value.is_null() { default } else { value.clone() }
}

/// The values of a PHP array, for `count`, `array_sum` and `max`. Each of them is a TypeError on a scalar.
fn items(value: &Value) -> laravel::Result<Vec<&Value>> {
  match value {
    Value::Array(list) => Ok(list.iter().collect()),
    Value::Object(map) => Ok(map.values().collect()),
    _ => Err(PhpError("Argument #1 must be of type array".to_owned()).into()),
  }
}

/// The values of a PHP array, for `foreach`. A scalar there is a warning, which Laravel throws as an ErrorException:
/// an `\Exception`, so the city loop catches it and goes on.
fn each(value: &Value) -> laravel::Result<Vec<&Value>> {
  match value {
    Value::Array(_) | Value::Object(_) => items(value),
    _ => Err(laravel::Error::msg("foreach() argument must be of type array|object")),
  }
}

/// A value that PHP passes to an `int` parameter (coercive typing, the file has no `strict_types`). A bool, a number
/// and a numeric string are cast. An array, an object, a text that is not numeric and a number outside the int range
/// are a TypeError. A text that only starts with a number is a warning, so an ErrorException.
fn int_param(value: &Value) -> laravel::Result<i64> {
  let type_error = || -> laravel::Result<i64> { Err(PhpError("Argument #1 ($code) must be of type int".to_owned()).into()) };
  let fits = |x: f64| (-9_223_372_036_854_775_808.0..9_223_372_036_854_775_808.0).contains(&x);

  match value {
    Value::Null | Value::Array(_) | Value::Object(_) => type_error(),
    Value::Number(number) if number.as_i64().is_none() && !fits(number.as_f64().unwrap_or(f64::NAN)) => type_error(),
    Value::String(text) if php::is_numeric(text) && !fits(php::to_float(text)) => type_error(),
    Value::String(text) if !php::is_numeric(text) => {
      let rest = text.trim_start_matches([' ', '\t', '\n', '\r', '\u{b}', '\u{c}']);
      let rest = rest.strip_prefix(['+', '-']).unwrap_or(rest);
      let rest = rest.strip_prefix('.').unwrap_or(rest);
      if rest.starts_with(|c: char| c.is_ascii_digit()) {
        Err(laravel::Error::msg("A non-numeric value encountered"))
      } else {
        type_error()
      }
    }
    other => Ok(php::value_to_int(other)),
  }
}

/// `$array[$index]`, null when it is not set.
///
/// PORT NOTE: `index` is the position of the `foreach` over `time`. For a JSON object PHP used the key of `time`.
/// Open-Meteo sends lists.
fn at(value: &Value, index: usize) -> &Value {
  match value {
    Value::Object(map) => map.get(&index.to_string()).unwrap_or(&Value::Null),
    other => other.get(index).unwrap_or(&Value::Null),
  }
}

/// `Carbon::parse($dateString)`: an empty text or a null is the current time.
fn parse(date_string: &Value) -> laravel::Result<laravel::time::Timestamp> {
  let text = php::value_to_string(date_string);
  if text.is_empty() {
    return Ok(laravel::now().timestamp());
  }

  php::parse_date(&text)
}

/// `array_sum`: a null counts as 0. The fold starts at 0.0, as PHP does: `Iterator::sum` of no floats is -0.0.
fn array_sum(values: &[&Value]) -> f64 {
  values.iter().fold(0.0, |sum, value| sum + php::value_to_float(value))
}

/// `$a / $b`, a DivisionByZeroError when `$b` is 0.
fn divide(a: f64, b: f64) -> laravel::Result<f64> {
  if b == 0.0 {
    return Err(PhpError("Division by zero".to_owned()).into());
  }

  Ok(a / b)
}

/// `max($array)` and then the float that `round` makes of it. An empty array is a ValueError.
///
/// A null compares with a number as `false` with a bool: it is below every number but 0, and equal to 0. PHP keeps
/// the first of two equal values.
fn max(values: &[&Value]) -> laravel::Result<f64> {
  let Some(mut max) = values.first().copied() else {
    return Err(PhpError("max(): Argument #1 ($value) must contain at least one element".to_owned()).into());
  };

  for value in values.iter().skip(1).copied() {
    let greater = match (max.is_null(), value.is_null()) {
      (_, true) => false,
      (true, false) => php::value_to_float(value) != 0.0,
      (false, false) => php::value_to_float(max) < php::value_to_float(value),
    };
    if greater {
      max = value;
    }
  }

  Ok(php::value_to_float(max))
}

// PORT STATUS
//   source:     app/Services/Population/SyriaClimateService.php (444 lines)
//   confidence: medium
//   todos:      1
//   notes:      plain struct SyriaClimateService<'a> holding Option<&'a mut Console>: SyriaClimateService::new().set_output(console).update_all_cities().await? in the command, SyriaClimateService::new().process_city(&mut city).await? in the test; both are async and return laravel::Result<()>; the JSON columns are built as serde_json::Value, `[]` for an empty PHP array and an object otherwise, and go through php::whole_floats_as_integers before update!, as json_encode stored them; pub struct PhpError marks a PHP \Error (division by zero, TypeError, ValueError), which the city loop lets through as PHP's catch (\Exception) did, and a plain laravel::Error::msg marks a warning that Laravel throws (foreach over a scalar, a leading-numeric weather_code), which the loop catches; fetch_historical_weather keeps the PHP bug where start_date equals end_date (mutable Carbon) and Carbon's overflow of February 29 to March 1 (.month() and .day() of the jiff ZonedDateTime, php-to-rust.md); process_city sleeps 1 second in all, as PHP, so a test of it is slow; not from verified.md: update! on a &mut binding with Value columns and laravel::now() for a Timestamp column (TODO); compiled in green files: Model::all() (poll_directory.rs), .minus(n.days()) (guide_leaderboard.rs:105), tracing fields with % (crossing.rs:106, index_now.rs:183), laravel::Error::msg (guide_leaderboard.rs), client .query(json!({..})), response.successful() and response.json::<Value>() (prayer_times_service.rs); read in the source only: i64 .years() (jiff ToSpan), response.text() (client response.rs:99), the type path client::Response, laravel::task::sleep (core task.rs:153), Error::is (core error.rs:227), PhpError into laravel::Error (core error.rs:452), console.line through Option<&mut Console>::as_mut, a format message after tracing fields; update_all_cities holds &self over an await, so its future is Send only if Console is Sync: it is by its fields (console output.rs:20, signals.rs:141 to 151), not compiled
//   review:     9 fixed, 2 rejected
