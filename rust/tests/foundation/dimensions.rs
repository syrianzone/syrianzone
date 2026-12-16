use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use laravel::http::client::Attachment;
use laravel::testing::TestResponse;
use laravel::testing::prelude::*;
use serde_json::Value;

const GOLDEN: &str = include_str!("../fixtures/golden/dimensions.json");

fn wire(response: &TestResponse) -> String {
  format!("{} {}", response.status().as_u16(), response.text())
}

/// A JPEG that PHP GD made, from the golden file.
fn jpeg(width: u64, height: u64) -> Vec<u8> {
  let cases: Vec<Value> = serde_json::from_str(GOLDEN).expect("the golden file is JSON");
  let case = cases
    .iter()
    .find(|case| case["args"][0] == "jpeg" && case["out"]["size"] == json!([width, height]))
    .expect("a JPEG of that size");

  STANDARD.decode(case["args"][1].as_str().expect("base64")).expect("base64")
}

#[laravel::test]
async fn the_dimensions_rule_reads_an_uploaded_image(app: Application) {
  // Inside the bounds: a PNG that the framework makes, and a JPEG that PHP made.
  app
    .post("/api/probe/photo")
    .attach("photo", Attachment::fake_image("photo.png", 12, 12))
    .await
    .assert_ok();
  app
    .post("/api/probe/photo")
    .attach("photo", Attachment::from_data(jpeg(16, 16), "photo.jpg"))
    .attach("icon", Attachment::fake_image("icon.png", 16, 4))
    .await
    .assert_ok();

  // Outside: the message of the rule.
  let message = "أبعاد الصورة يجب أن تكون بين 8x8 و 16x16 بكسل";
  let refused = format!(r#"422 {{"message":"{message}","errors":{{"photo":["{message}"]}}}}"#);
  for attachment in [
    Attachment::fake_image("small.png", 7, 8),
    Attachment::fake_image("wide.png", 17, 16),
    Attachment::from_data(jpeg(12, 30), "tall.jpg"),
  ] {
    assert_eq!(wire(&app.post("/api/probe/photo").attach("photo", attachment).await), refused);
  }

  // Without a message of its own the rule gives the text of lang/ar/validation.php, with the label of the field.
  assert_eq!(
    wire(
      &app
        .post("/api/probe/photo")
        .attach("photo", Attachment::fake_image("photo.png", 8, 8))
        .attach("icon", Attachment::fake_image("icon.png", 17, 4))
        .await
    ),
    r#"422 {"message":"أبعاد الأيقونة غير صالحة.","errors":{"icon":["أبعاد الأيقونة غير صالحة."]}}"#
  );
}

/// PHP: `'photos.*' => 'image|dimensions:..'` with the message `'photos.*.dimensions'`. The form is
/// `each(image, Dimensions::max(..).message(".."))` on a `Vec<UploadedFile>`, and the error names the file.
#[laravel::test]
async fn the_dimensions_rule_checks_each_file_of_a_list(app: Application) {
  app
    .post("/api/probe/photo")
    .attach("photo", Attachment::fake_image("photo.png", 12, 12))
    .attach("photos[]", Attachment::fake_image("one.png", 16, 16))
    .attach("photos[]", Attachment::fake_image("two.png", 8, 16))
    .await
    .assert_ok();

  let message = "أبعاد كل صورة يجب ألا تتجاوز 16 بكسل";
  let response = app
    .post("/api/probe/photo")
    .attach("photo", Attachment::fake_image("photo.png", 12, 12))
    .attach("photos[]", Attachment::fake_image("one.png", 16, 16))
    .attach("photos[]", Attachment::fake_image("wide.png", 17, 16))
    .await;
  assert_eq!(
    wire(&response),
    format!(r#"422 {{"message":"{message}","errors":{{"photos.1":["{message}"]}}}}"#)
  );
}
