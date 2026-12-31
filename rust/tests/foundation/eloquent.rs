use app::probe::measures::{Kind, Measure};
use laravel::model::create;
use laravel::numeric::Decimal;
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use laravel::time::civil::{Date, DateTime};

/// The form of the module doc of `src/support/eloquent.rs`, on a real `#[model]`: `float` on a DECIMAL and on a
/// DOUBLE column, `decimal2`, `array`, `date`, `datetime`, `timestamp` on the framework's timestamps, and `uuid_key`.
#[laravel::test]
async fn a_model_with_the_helpers_prints_what_eloquent_prints(app: Application) -> laravel::Result<()> {
  app.travel_to("2026-12-01T10:20:30.987654Z".parse::<Timestamp>()?);
  let measure = create!(Measure {
    code: "m1",
    name: "دمشق",
    lat: "36.0000000".parse::<Decimal>()?,
    price: "12.5".parse::<Decimal>()?,
    score: 36.0,
    meta: json!({ "n": 1.0, "list": [1.5, 2.0] }),
    kind: Kind::Micro,
    seen_on: "2026-01-31".parse::<Date>()?,
    starts_at: "2026-02-01T09:30:00".parse::<DateTime>()?,
    checked_at: "2026-11-30T08:00:00Z".parse::<Timestamp>()?,
  })
  .await?;

  // The `creating` hook gave the key: a version 7 UUID, as `HasUuids` makes.
  assert_eq!(measure.id.len(), 36);
  assert_eq!(&measure.id[14..15], "7");

  let expected = format!(
    concat!(
      r#"{{"id":"{id}","code":"m1","name":"دمشق","votes":0,"lat":36,"price":"12.50","score":36,"big":0,"#,
      r#""meta":{{"n":1,"list":[1.5,2]}},"tags":null,"kind":"micro","seen_on":"2026-01-31T00:00:00.000000Z","#,
      r#""starts_at":"2026-02-01T09:30:00.000000Z","checked_at":"2026-11-30T08:00:00.000000Z","#,
      r#""created_at":"2026-12-01T10:20:30.000000Z","updated_at":"2026-12-01T10:20:30.000000Z"}}"#
    ),
    id = measure.id,
  );
  let found = Measure::find_or_fail(measure.id.as_str()).await?;
  assert_eq!(serde_json::to_string(&found)?, expected);

  // The same on the wire, through route model binding by the string key.
  let response = app.get(format!("/api/probe/measures/{}", measure.id)).await;
  response.assert_ok();
  assert_eq!(response.text(), expected);

  // A fraction stays, a NULL prints null, and a key that the create gives is kept.
  let second = create!(Measure {
    id: "0196f5a0-0000-7000-8000-000000000001",
    code: "m2",
    name: "حلب",
    lat: "36.2021000".parse::<Decimal>()?,
    score: 0.5,
  })
  .await?;
  assert_eq!(second.id, "0196f5a0-0000-7000-8000-000000000001");
  let json = serde_json::to_value(Measure::find_or_fail(second.id.as_str()).await?)?;
  assert_eq!(json["lat"].to_string(), "36.2021");
  assert_eq!(json["score"].to_string(), "0.5");
  assert_eq!(json["price"], json!(null));
  assert_eq!(json["seen_on"], json!(null));
  assert_eq!(json["checked_at"], json!(null));

  // An empty key gets a new id too: `HasUniqueIds` tests the key with `empty()`.
  let third = create!(Measure {
    id: "",
    code: "m3",
    name: "حمص",
  })
  .await?;
  assert_eq!(third.id.len(), 36);
  assert_eq!(&third.id[14..15], "7");
  assert_eq!(Measure::find_or_fail(third.id.as_str()).await?.code, "m3");

  Ok(())
}
