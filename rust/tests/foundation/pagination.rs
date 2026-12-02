use laravel::db::{self, values};
use laravel::testing::prelude::*;
use serde_json::Value;

const GOLDEN: &str = include_str!("../fixtures/golden/pagination.json");

/// Makes `probe_people` hold `count` rows with the ids 1 to `count`, as the table of the PHP script.
async fn people(count: i64) -> laravel::Result<()> {
  db::query!("DELETE FROM probe_people").update().await?;
  for start in (1..=count).step_by(100) {
    let rows: Vec<_> = (start..=(start + 99).min(count))
      .map(|number| values! { id: number, name: format!("شخص {number}") })
      .collect();
    db::table("probe_people").insert(rows).await?;
  }

  Ok(())
}

/// The page that the Rust app answers for the request of a golden scenario, with the path of the PHP request.
async fn page(app: &Application, base: &str, scenario: &Value) -> Value {
  let url = scenario["url"].as_str().expect("a url");
  let (php_path, query) = url.split_once('?').unwrap_or((url, ""));
  let uri = if query.is_empty() { base.to_owned() } else { format!("{base}?{query}") };
  let response = app
    .get(uri)
    .header("x-per-page", scenario["per_page"].to_string())
    .header("x-mode", scenario["mode"].as_str().expect("a mode"))
    .await;
  response.assert_ok();

  serde_json::from_str(&response.text().replace(&format!("http://localhost{base}"), php_path)).expect("the page is JSON")
}

fn keys(value: &Value) -> Vec<&String> {
  value.as_object().expect("an object").keys().collect()
}

#[laravel::test]
async fn a_page_of_a_real_query_prints_what_laravel_php_prints(app: Application) -> laravel::Result<()> {
  let cases: Vec<Value> = serde_json::from_str(GOLDEN).expect("the golden file is JSON");
  let mut rows = i64::MAX;
  let mut checked = 0;
  for case in &cases {
    let (scenario, php) = (&case["args"][0], &case["out"]);
    // PHP reads `?page=%202` as page 2. The framework reads it as page 1 (the module doc of `pagination.rs`).
    if scenario["url"].as_str().is_some_and(|url| url.contains("page=%20")) {
      continue;
    }
    let count = scenario["rows"].as_i64().expect("a row count");
    if count != rows {
      people(count).await?;
      rows = count;
    }

    // `paginate()` goes through `LengthAwarePaginator`. `simplePaginate()` is the framework's own JSON, which already
    // is the PHP JSON: the app has no caller, and this pins it for the day it gets one.
    let base = if case["fn"] == "paginate" {
      "/api/probe/people"
    } else {
      "/api/probe/people/simple"
    };
    let json = page(&app, base, scenario).await;
    assert_eq!(&json, php, "{} {scenario}", case["fn"]);
    assert_eq!(keys(&json), keys(php), "{} {scenario}", case["fn"]);
    checked += 1;
  }
  assert_eq!(checked, 60);

  Ok(())
}
