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

  // Text is trimmed, an empty value is no value, a number may have a space before it, and an unknown key is ignored.
  assert_eq!(
    wire(&app.get("/api/probe/v1/strict-search?q=+x+&limit=%205&unknown[]=1").await),
    r#"200 {"q":"x","limit":5,"sort":null,"tags":[]}"#
  );
  assert_eq!(
    wire(&app.get("/api/probe/v1/strict-search?q=&limit=").await),
    r#"200 {"q":null,"limit":10,"sort":null,"tags":[]}"#
  );
}
