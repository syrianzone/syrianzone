use laravel::testing::TestResponse;
use laravel::testing::prelude::*;

fn wire(response: &TestResponse) -> String {
  format!("{} {}", response.status().as_u16(), response.text())
}

#[laravel::test]
async fn a_query_string_is_read_as_php_reads_it(app: Application) {
  // A percent-encoded Arabic value passes the rules and decodes.
  assert_eq!(
    wire(&app.get("/api/probe/v1/strict-search?q=%D8%AF%D9%85%D8%B4%D9%82&tags[]=a").await),
    r#"200 {"q":"دمشق","limit":10,"sort":null,"tags":["a"]}"#
  );

  // A bracket key makes an array, as in PHP, so a text rule refuses it.
  assert_eq!(
    wire(&app.get("/api/probe/v1/strict-search?q[]=x").await),
    r#"422 {"message":"The البحث field must be a string.","errors":{"q":["The البحث field must be a string."]}}"#
  );
  assert_eq!(
    wire(&app.get("/api/probe/v1/strict-search?q[a]=x").await),
    r#"422 {"message":"The البحث field must be a string.","errors":{"q":["The البحث field must be a string."]}}"#
  );
  assert_eq!(
    wire(&app.get("/api/probe/v1/strict-search?sort[]=votes").await),
    concat!(
      r#"422 {"message":"The sort field must be a string. (and 1 more error)","#,
      r#""errors":{"sort":["The sort field must be a string.","The selected sort is invalid."]}}"#
    )
  );
  // A list field needs the brackets, with or without an index. The index does not order the list.
  assert_eq!(
    wire(&app.get("/api/probe/v1/strict-search?tags=a").await),
    r#"422 {"message":"The tags field must be an array.","errors":{"tags":["The tags field must be an array."]}}"#
  );
  assert_eq!(
    wire(&app.get("/api/probe/v1/strict-search?tags[0]=a&tags[1]=b").await),
    r#"200 {"q":null,"limit":10,"sort":null,"tags":["a","b"]}"#
  );
  assert_eq!(
    wire(&app.get("/api/probe/v1/strict-search?tags[1]=a&tags[0]=b").await),
    r#"200 {"q":null,"limit":10,"sort":null,"tags":["b","a"]}"#
  );

  // The last value of a repeated key wins, for the rules and for the decoded struct.
  assert_eq!(
    wire(&app.get("/api/probe/v1/strict-search?limit=5&limit=70").await),
    r#"422 {"message":"The limit field must not be greater than 50.","errors":{"limit":["The limit field must not be greater than 50."]}}"#
  );
  assert_eq!(
    wire(&app.get("/api/probe/v1/strict-search?limit=70&limit=5").await),
    r#"200 {"q":null,"limit":5,"sort":null,"tags":[]}"#
  );

  // Text is trimmed, a number may have a space before it, and an unknown key is ignored.
  assert_eq!(
    wire(&app.get("/api/probe/v1/strict-search?q=+x+&limit=%205&unknown[]=1").await),
    r#"200 {"q":"x","limit":5,"sort":null,"tags":[]}"#
  );
}

/// PHP validated the input after `TrimStrings` and `ConvertEmptyStringsToNull`. The rules see the same input.
#[laravel::test]
async fn the_rules_see_trimmed_text_and_null_for_an_empty_value(app: Application) {
  // PHP: 'q' => 'nullable|string|max:5'. The padding does not count toward the length, and a padded choice passes.
  assert_eq!(
    wire(&app.get("/api/probe/v1/strict-search?q=+++abc+++&sort=%20votes").await),
    r#"200 {"q":"abc","limit":10,"sort":"votes","tags":[]}"#
  );
  assert_eq!(app.get("/api/probe/v1/strict-search?q=%C2%A0abcde%E2%80%8B").await.status().as_u16(), 200);

  // An empty value is `null`. It passes an `Option` field, which is nullable, as PHP `nullable|string` does.
  assert_eq!(
    wire(&app.get("/api/probe/v1/strict-search?q=&sort=").await),
    r#"200 {"q":null,"limit":10,"sort":null,"tags":[]}"#
  );
  // It fails a field that is not an `Option`, as PHP `sometimes|integer` without `nullable` does.
  let refused = wire(&app.get("/api/probe/v1/strict-search?limit=").await);
  assert!(refused.starts_with("422 ") && refused.contains(r#""limit":["#), "{refused}");
  let refused = wire(&app.get("/api/probe/v1/strict-search?tags=").await);
  assert!(refused.starts_with("422 ") && refused.contains(r#""tags":["#), "{refused}");
}
