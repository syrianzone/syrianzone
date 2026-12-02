use std::io::Write;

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

  // TODO: observations for now. They become assertions once CI has shown the answers.
  for query in [
    "q[]=x",
    "q[a]=x",
    "sort[]=votes",
    "limit=5&limit=70",
    "limit=70&limit=5",
    "tags[0]=a&tags[1]=b",
    "tags[1]=a&tags[0]=b",
    "tags=a",
    "tags[]=a&tags[]=b&tags[]=c",
    "q=+x+",
    "q=",
    "limit=",
    "limit=%205",
    "unknown[]=1",
  ] {
    let answer = wire(&app.get(&format!("/api/probe/v1/strict-search?{query}")).await);
    let _ = writeln!(std::io::stderr(), "OBSERVE strict_query {query} => {answer}");
  }
}
