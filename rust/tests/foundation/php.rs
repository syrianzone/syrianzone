use laravel::testing::prelude::*;

#[laravel::test]
async fn a_float_goes_through_num_to_print_as_php_prints_it(app: Application) {
  let response = app.get("/api/probe/numbers").await;

  response.assert_ok();
  // `plain` is an `f64` straight in the map: serde prints `36.0`, where PHP printed `36`.
  assert_eq!(response.text(), r#"{"whole":36,"part":36.25,"plain":36.0,"rounded":0.29}"#);
}
