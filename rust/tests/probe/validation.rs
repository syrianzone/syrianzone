use app::probe::models::Tag;
use laravel::http::client::Attachment;
use laravel::model::create;
use laravel::storage;
use laravel::testing::prelude::*;
use serde_json::Value;

use crate::support::{self, wire};

fn valid_item(author_id: i64) -> Value {
  json!({
    "title": "  A title with spaces around it  ",
    "summary": "",
    "surah": 2,
    "rating": 5,
    "is_featured": true,
    "status": "published",
    "venue": "press_conference",
    "email": "editor@example.com",
    "website": "https://example.com/about",
    "code": "SY-963",
    "published_on": "2026-01-31",
    "statement_date": "2026-02-01",
    "starts_at": "2026-03-01T09:30:00+03:00",
    "sources": [{ "url": "https://example.com/1", "label": "One", "is_primary": true }, { "url": "https://example.com/2" }],
    "tags": ["economy", "health"],
    "author_id": author_id,
    "slug": "a-title",
    "tag_name": null,
    "unknown_field": "ignored",
  })
}

#[laravel::test]
async fn valid_input_reaches_the_handler_typed_and_trimmed(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;

  let response = app.post("/api/probe/v1/items").json(valid_item(author.id)).await;

  response.assert_created().assert_exact_json(json!({
    "title": "A title with spaces around it",
    "summary": null,
    "surah": 2,
    "rating": 5,
    "is_featured": true,
    "status": "published",
    "venue": "press_conference",
    "email": "editor@example.com",
    "website": "https://example.com/about",
    "code": "SY-963",
    "published_on": "2026-01-31",
    "statement_date": "2026-02-01",
    "starts_at": "2026-03-01T06:30:00Z",
    "sources": [
      { "url": "https://example.com/1", "label": "One", "is_primary": true },
      { "url": "https://example.com/2", "label": null, "is_primary": false },
    ],
    "tags": ["economy", "health"],
    "author_id": author.id,
    "slug": "a-title",
    "tag_name": null,
  }));

  Ok(())
}

/// PHP `boolean` takes true, false, 1, 0, "1" and "0". A `bool` field takes those and four more spellings, from a JSON
/// body as from a form.
#[laravel::test]
async fn a_bool_field_takes_the_spellings_of_a_form(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;

  let spellings = [
    (json!(1), true),
    (json!("1"), true),
    (json!("true"), true),
    (json!("on"), true),
    (json!("yes"), true),
    (json!(0), false),
    (json!("0"), false),
    (json!("false"), false),
    (json!("off"), false),
    (json!("no"), false),
  ];
  for (value, expected) in spellings {
    let mut input = valid_item(author.id);
    input["is_featured"] = value;

    app
      .post("/api/probe/v1/items")
      .json(input)
      .await
      .assert_created()
      .assert_json_path("is_featured", expected);
  }

  // Any other value is a 422.
  let mut input = valid_item(author.id);
  input["is_featured"] = json!(2);
  app
    .post("/api/probe/v1/items")
    .json(input)
    .await
    .assert_unprocessable()
    .assert_invalid_messages(&[("is_featured", "The is featured field must be true or false.")]);

  Ok(())
}

#[laravel::test]
async fn the_422_body(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  support::post(&author, "Taken", "taken").await?;

  let response = app
    .post("/api/probe/v1/items")
    .json(json!({
      "title": "",
      "summary": "x".repeat(1001),
      "surah": 115,
      "rating": -1,
      "is_featured": "maybe",
      "status": "deleted",
      "venue": "podcast",
      "email": "not-an-email",
      "website": "ftp://example.com",
      "code": "sy-1",
      "published_on": "2026-02-30",
      "statement_date": "01/02/2026",
      "starts_at": "2026-03-01 09:30",
      "sources": [{ "url": "nope", "label": "x".repeat(51) }, {}],
      "tags": ["a", "a", ""],
      "author_id": 999999,
      "slug": "taken",
      "tag_name": "missing",
    }))
    .await;

  assert_eq!(
    wire(&response),
    concat!(
      r#"422 {"message":"The title field is required. (and 20 more errors)","errors":{"#,
      r#""title":["The title field is required."],"#,
      r#""summary":["The summary field must not be greater than 1000 characters."],"#,
      r#""surah":["The surah field must not be greater than 114."],"#,
      r#""rating":["The rating field must be at least 0."],"#,
      r#""status":["The selected status is invalid."],"#,
      r#""email":["The email field must be a valid email address."],"#,
      r#""website":["The website field must be a valid URL."],"#,
      r#""code":["The code field format is invalid."],"#,
      r#""published_on":["The published on field must be a valid date."],"#,
      r#""statement_date":["The statement date field must match the format %Y-%m-%d."],"#,
      r#""starts_at":["The starts at field must be a valid date."],"#,
      r#""sources.0.url":["The sources.0.url field must be a valid URL."],"#,
      r#""sources.0.label":["The sources.0.label field must not be greater than 50 characters."],"#,
      r#""sources.1.url":["The sources.1.url field is required."],"#,
      r#""tags":["The tags field has a duplicate value."],"#,
      r#""tags.2":["The tags.2 field is required."],"#,
      r#""author_id":["The selected author id is invalid."],"#,
      r#""slug":["The slug has already been taken."],"#,
      r#""tag_name":["The selected tag name is invalid."],"#,
      // A value that does not fit its field's type is reported after the failures of the rules.
      r#""is_featured":["The is featured field must be true or false."],"#,
      r#""venue":["The selected venue is invalid."]"#,
      r#"}}"#,
    )
  );

  Ok(())
}

#[laravel::test]
async fn validation_assertions(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  create!(Tag { name: "economy" }).await?;

  let mut input = valid_item(author.id);
  input["slug"] = json!("Not A Slug");
  input["tag_name"] = json!("economy");
  input["sources"] = json!([]);

  app
    .post("/api/probe/v1/items")
    .json(input)
    .await
    .assert_unprocessable()
    .assert_invalid(&["slug", "sources"])
    .assert_valid(&["title", "tag_name"])
    .assert_invalid_messages(&[("slug", "must be a slug"), ("sources", "required")]);

  // A missing field is "required", whether or not the field has the `required` rule.
  assert_eq!(
    wire(&app.post("/api/probe/v1/items").json(json!({})).await),
    concat!(
      r#"422 {"message":"The title field is required. (and 7 more errors)","errors":{"#,
      r#""title":["The title field is required."],"#,
      r#""surah":["The surah field is required."],"#,
      r#""status":["The status field is required."],"#,
      r#""email":["The email field is required."],"#,
      r#""sources":["The sources field is required."],"#,
      r#""author_id":["The author id field is required."],"#,
      r#""slug":["The slug field is required."],"#,
      r#""venue":["The venue field is required."]"#,
      r#"}}"#,
    )
  );

  // A wrong JSON type has a message of its own.
  app
    .post("/api/probe/v1/items")
    .json(json!({ "title": 5, "surah": "two", "sources": "x", "tags": "y", "author_id": "z" }))
    .await
    .assert_unprocessable()
    .assert_invalid_messages(&[
      ("title", "The title field must be a string."),
      ("surah", "The surah field must be an integer."),
      ("sources", "The sources field must be an array."),
      ("tags", "The tags field must be an array."),
      ("author_id", "The author id field must be an integer."),
    ]);

  Ok(())
}

#[laravel::test]
async fn validating_in_the_handler(app: Application) {
  assert_eq!(
    wire(&app.post("/api/probe/v1/coupons").json(json!({ "code": "TAKEN" })).await),
    r#"422 {"message":"The code is already taken.","errors":{"code":["The code is already taken."]}}"#
  );
  assert_eq!(
    wire(&app.post("/api/probe/v1/coupons").json(json!({})).await),
    r#"422 {"message":"The code field is required.","errors":{"code":["The code field is required."]}}"#
  );
  assert_eq!(
    wire(&app.post("/api/probe/v1/coupons").json(json!({ "code": "EID" })).await),
    r#"200 {"code":"EID","ip":"127.0.0.1"}"#
  );
  app
    .post("/api/probe/v1/coupons/echo")
    .header("user-agent", "probe")
    .json(json!({ "code": "EID" }))
    .await
    .assert_ok()
    .assert_exact_json(json!({ "code": "EID", "agent": "probe" }));

  // A form body works on the same handler. An API route still answers JSON.
  app
    .post("/api/probe/v1/coupons")
    .form([("code", "FORM")])
    .await
    .assert_ok()
    .assert_json_path("code", "FORM");

  // A body that is not JSON.
  let broken = app
    .post("/api/probe/v1/coupons")
    .header("content-type", "application/json")
    .body("{not json")
    .await;
  assert_eq!(
    wire(&broken),
    r#"400 {"message":"Invalid JSON body: key must be a string at line 1 column 2"}"#
  );
}

#[laravel::test]
async fn the_query_string(app: Application) {
  assert_eq!(
    wire(
      &app
        .get("/api/probe/v1/search?q=damascus&limit=20&sort=votes&status=published&tags[]=a&tags[]=b")
        .await
    ),
    r#"200 {"q":"damascus","limit":20,"sort":"votes","status":"published","tags":["a","b"]}"#
  );

  // Fields with a fallback drop bad values.
  assert_eq!(
    wire(&app.get("/api/probe/v1/search?q=damascus&limit=500&sort=bogus&status=").await),
    r#"200 {"q":"damascus","limit":10,"sort":null,"status":null,"tags":[]}"#
  );

  // A required field that is missing or invalid is a 400, not a 422.
  assert_eq!(
    wire(&app.get("/api/probe/v1/search").await),
    r#"400 {"message":"The q field is required.","errors":{"q":["The q field is required."]}}"#
  );
  assert_eq!(
    wire(&app.get("/api/probe/v1/search?q=d").await),
    r#"400 {"message":"The q field must be at least 2 characters.","errors":{"q":["The q field must be at least 2 characters."]}}"#
  );
}

#[laravel::test]
async fn the_authorization_forms(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let post = support::post(&author, "First", "first").await?;
  let (user, bearer) = support::user_with_token().await?;
  let admin = support::user_with_role("superadmin").await?;

  // `authenticated` on a route without a guard: a guest gets the 401 from the input itself.
  assert_eq!(
    wire(&app.put("/api/probe/v1/profile-open").json(json!({ "name": "Rima" })).await),
    r#"401 {"message":"Unauthenticated."}"#
  );
  app
    .put("/api/probe/v1/profile-open")
    .acting_as(&user)
    .json(json!({ "name": "Rima" }))
    .await
    .assert_ok();

  // `authenticated` behind the token guard: the guard answers a guest first.
  assert_eq!(
    wire(&app.put("/api/probe/v1/profile").json(json!({ "name": "Rima" })).await),
    r#"401 {"message":"Unauthenticated."}"#
  );
  app
    .put("/api/probe/v1/profile")
    .token(&bearer)
    .json(json!({ "name": "Rima" }))
    .await
    .assert_ok();

  // `authorize(PostPolicy::update, route("post"))`: the policy denies a user who is not the reviewer.
  let uri = format!("/api/probe/v1/posts/{}", post.id);
  assert_eq!(
    wire(&app.patch(&uri).token(&bearer).json(json!({ "title": "Edited" })).await),
    r#"403 {"message":"This action is unauthorized."}"#
  );
  app
    .patch(&uri)
    .acting_as(&admin)
    .json(json!({ "title": "Edited" }))
    .await
    .assert_ok()
    .assert_json_path("title", "Edited")
    .assert_json_path("slug", "first");

  // A hand-written `authorize` that returns false, then the rules it adds from the input.
  let review = format!("/api/probe/v1/posts/{}/review", post.id);
  assert_eq!(
    wire(&app.post(&review).acting_as(&user).json(json!({ "verdict": "approve" })).await),
    r#"403 {"message":"This action is unauthorized."}"#
  );
  // The authorization runs before the rules: an empty body from a user who may not submit is a 403, not a 422.
  assert_eq!(
    wire(&app.post(&review).acting_as(&user).json(json!({})).await),
    r#"403 {"message":"This action is unauthorized."}"#
  );
  app
    .post(&review)
    .acting_as(&admin)
    .json(json!({ "verdict": "reject", "reason": "short" }))
    .await
    .assert_unprocessable()
    .assert_invalid_messages(&[("reason", "at least 10 characters")]);
  app
    .post(&review)
    .acting_as(&admin)
    .json(json!({ "verdict": "approve" }))
    .await
    .assert_ok();

  Ok(())
}

#[laravel::test]
async fn unique_ignores_the_route_model(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let first = support::post(&author, "First", "first").await?;
  support::post(&author, "Second", "second").await?;
  let admin = support::user_with_role("superadmin").await?;
  let uri = format!("/api/probe/v1/posts/{}", first.id);

  // Its own slug passes, another post's slug fails.
  app.patch(&uri).acting_as(&admin).json(json!({ "slug": "first" })).await.assert_ok();
  app
    .patch(&uri)
    .acting_as(&admin)
    .json(json!({ "slug": "second" }))
    .await
    .assert_unprocessable()
    .assert_invalid_messages(&[("slug", "has already been taken")]);

  // PATCH with `Sometimes`: a field left out keeps its value, an explicit null clears a nullable column.
  app
    .patch(&uri)
    .acting_as(&admin)
    .json(json!({ "body": "Body text" }))
    .await
    .assert_ok()
    .assert_json_path("title", "First")
    .assert_json_path("body", "Body text");
  app
    .patch(&uri)
    .acting_as(&admin)
    .json(json!({ "body": null }))
    .await
    .assert_ok()
    .assert_json_path("body", json!(null));
  app
    .patch(&uri)
    .acting_as(&admin)
    .json(json!({ "title": null }))
    .await
    .assert_unprocessable()
    .assert_invalid(&["title"]);

  Ok(())
}

#[laravel::test]
async fn an_uploaded_file(app: Application) -> laravel::Result<()> {
  let disk = storage::fake("public")?;

  let response = app
    .post("/api/probe/upload")
    .attach("avatar", Attachment::fake_image("rima.png", 64, 48))
    .form([("caption", "Profile")])
    .await;
  response
    .assert_ok()
    .assert_json_path("client_name", "rima.png")
    .assert_json_path("content_type", "image/png")
    .assert_json_path("extension", "png")
    .assert_json_path("caption", "Profile");
  let path = response.json()["path"].as_str().expect("a path").to_owned();
  assert!(path.starts_with("avatars/") && path.ends_with(".png"), "{path}");
  disk.assert_exists(&path).await;

  // The rules read the file's contents, not its name.
  assert_eq!(
    wire(
      &app
        .post("/api/probe/upload")
        .attach("avatar", Attachment::from_data("not an image", "fake.png"))
        .await
    ),
    r#"422 {"message":"The avatar field must be an image.","errors":{"avatar":["The avatar field must be an image."]}}"#
  );
  assert_eq!(
    wire(&app.post("/api/probe/upload").form([("caption", "No file")]).await),
    r#"422 {"message":"The avatar field is required.","errors":{"avatar":["The avatar field is required."]}}"#
  );

  Ok(())
}

#[laravel::test]
async fn messages_and_labels_in_arabic(app: Application) -> laravel::Result<()> {
  let response = app
    .post("/api/probe/v1/sectors")
    .json(json!({ "id": 5, "icon": "star", "order_column": -1, "tags": ["a", "b", "toolong"] }))
    .await;
  assert_eq!(
    wire(&response),
    concat!(
      r#"422 {"message":"حقل المعرّف يجب أن يكون نصاً. (and 5 more errors)","errors":{"#,
      r#""id":["حقل المعرّف يجب أن يكون نصاً."],"#,
      r#""label":["اكتب اسم القطاع"],"#,
      r#""icon":["حقل الأيقونة غير صالح."],"#,
      r#""order_column":["حقل الترتيب يجب ألا يقل عن 0."],"#,
      r#""tags":["حقل الوسوم يجب ألا يحتوي على أكثر من 2 عناصر."],"#,
      r#""tags.2":["حقل الوسم يجب ألا يتجاوز 5 حرفاً."]"#,
      r#"}}"#,
    )
  );

  app
    .post("/api/probe/v1/sectors")
    .json(json!({ "id": "economy", "label": "الاقتصاد", "icon": "coins", "order_column": 3 }))
    .await
    .assert_created()
    .assert_json_path("id", "economy")
    .assert_json_path("order_column", 3);

  // The unique rule with its own message, and a number where a string belongs in another field.
  assert_eq!(
    wire(
      &app
        .post("/api/probe/v1/sectors")
        .json(json!({ "id": "economy", "label": "x", "order_column": "many" }))
        .await
    ),
    concat!(
      r#"422 {"message":"قيمة المعرّف مستخدمة من قبل. (and 1 more error)","errors":{"#,
      r#""id":["قيمة المعرّف مستخدمة من قبل."],"#,
      r#""order_column":["حقل الترتيب يجب أن يكون عدداً صحيحاً."]"#,
      r#"}}"#,
    )
  );

  Ok(())
}

#[laravel::test]
async fn a_query_string_validated_strictly(app: Application) {
  assert_eq!(
    wire(&app.get("/api/probe/v1/strict-search?q=sham&limit=20&sort=votes&tags[]=a&tags[]=b").await),
    r#"200 {"q":"sham","limit":20,"sort":"votes","tags":["a","b"]}"#
  );
  assert_eq!(
    wire(&app.get("/api/probe/v1/strict-search").await),
    r#"200 {"q":null,"limit":10,"sort":null,"tags":[]}"#
  );

  // Every bad value is a 422, where `Query<T>` alone falls back to the default.
  assert_eq!(
    wire(
      &app
        .get("/api/probe/v1/strict-search?q=damascus&limit=500&sort=bogus&tags[]=a&tags[]=b&tags[]=long")
        .await
    ),
    concat!(
      r#"422 {"message":"حقل البحث يجب ألا يتجاوز 5 حرفاً. (and 4 more errors)","errors":{"#,
      r#""q":["حقل البحث يجب ألا يتجاوز 5 حرفاً."],"#,
      r#""limit":["The limit field must not be greater than 50."],"#,
      r#""sort":["The selected sort is invalid."],"#,
      r#""tags":["The tags field must not have more than 2 items."],"#,
      r#""tags.2":["The tags.2 field must not be greater than 3 characters."]"#,
      r#"}}"#,
    )
  );
  assert_eq!(
    wire(&app.get("/api/probe/v1/strict-search?limit=abc").await),
    r#"422 {"message":"The limit field must be a number.","errors":{"limit":["The limit field must be a number."]}}"#
  );
}

/// `request.parse::<Map<String, Value>>()` is PHP `$request->all()` for the body: every key, with the types of a
/// JSON body, or the strings and the bracket keys of a form. An empty string is `null`, as in PHP.
#[laravel::test]
async fn the_whole_body_as_a_map(app: Application) {
  let json = app
    .post("/api/probe/raw-body")
    .json(json!({ "a": 1, "b": { "c": [1, 2, "x"] }, "d": "text", "e": null, "f": true, "g": 1.5, "h": "" }))
    .await;
  assert_eq!(
    wire(&json),
    r#"200 {"a":1,"b":{"c":[1,2,"x"]},"d":"text","e":null,"f":true,"g":1.5,"h":null}"#
  );

  let form = app
    .post("/api/probe/raw-body")
    .form([("a", "1"), ("b[c]", "x"), ("tags[]", "p"), ("tags[]", "q"), ("empty", ""), ("d", "نص")])
    .await;
  assert_eq!(wire(&form), r#"200 {"a":"1","b":{"c":"x"},"tags":["p","q"],"empty":null,"d":"نص"}"#);
}
