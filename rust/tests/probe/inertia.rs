use laravel::testing::prelude::*;

use crate::support;

#[laravel::test]
async fn a_page_with_props_and_shared_props(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let post = support::post(&author, "First", "first").await?;

  let response = app.get(format!("/probe/inertia/posts/{}", post.id)).await;

  // The first visit is a full HTML document. No Vite manifest exists in tests: the root view prints a comment where
  // the asset tags would be, and the page still renders.
  response
    .assert_ok()
    .assert_header_contains("content-type", "text/html")
    .assert_see_html("<!-- Vite manifest not found -->");

  response
    .assert_inertia()
    .component("Probe/Posts/Show")
    .url(&format!("/probe/inertia/posts/{}", post.id))
    // Props of the handler. A key keeps its casing.
    .equals("post.id", post.id)
    .equals("post.title", "First")
    .missing("post.internal_note")
    .equals("can_edit", true)
    .equals("canDelete", false)
    .missing("can_delete")
    .equals("page.title", "Probe")
    .equals("filters", json!({ "sort": "newest", "perPage": 15 }))
    .has("server_time")
    // Props shared by `HandleInertiaRequests::share`.
    // PORT NOTE: the skeleton's share (`name`, `status`) is gone. The ported share of
    // app/Http/Middleware/HandleInertiaRequests.php has `auth`, `client`, `dev` and no `name` or `status`.
    .has("client")
    .equals("auth.user", json!(null))
    .missing("name")
    .missing("status")
    .has("errors")
    // Deferred and optional props are not in the first response.
    .missing("comments_count")
    .missing("related")
    .deferred("default", &["comments_count"]);

  Ok(())
}

#[laravel::test]
async fn deferred_and_optional_props_load_later(app: Application) -> laravel::Result<()> {
  let author = support::author("Rima", "rima").await?;
  let post = support::post(&author, "First", "first").await?;
  support::post(&author, "Second", "second").await?;

  let page = app.get(format!("/probe/inertia/posts/{}", post.id)).await.assert_inertia();

  page.load_deferred_props().await.equals("comments_count", 0);
  page
    .reload_only(&["related"])
    .await
    .has_count("related", 1)
    .equals("related.0.title", "Second")
    .missing("post");

  Ok(())
}

#[laravel::test]
async fn an_inertia_visit_gets_json(app: Application) {
  // What the client sends after the first page: the page object as JSON.
  let response = app
    .get("/probe/inertia/notes/create")
    .header("x-inertia", "true")
    .header("x-requested-with", "XMLHttpRequest")
    .await;

  response
    .assert_ok()
    .assert_header("x-inertia", "true")
    .assert_header("content-type", "application/json")
    .assert_json_path("component", "Probe/Notes/Create")
    .assert_json_path("url", "/probe/inertia/notes/create")
    .assert_json_structure(json!({ "props": ["errors", "auth", "client"] }));

  // A page registered with `route.inertia` has no handler.
  app
    .get("/probe/inertia/about")
    .await
    .assert_inertia()
    .component("Probe/About")
    .has("auth");
}

#[laravel::test]
async fn a_form_redirects_back_with_errors(app: Application) {
  let invalid = app
    .post("/probe/inertia/notes")
    .from("/probe/inertia/notes/create")
    .form([("title", "")])
    .await;
  invalid
    .assert_redirect_back_with_errors(&["title"])
    .assert_invalid_messages(&[("title", "The title field is required.")]);

  // The next page gets the errors in its `errors` prop, the first message of each field.
  app
    .get("/probe/inertia/notes/create")
    .with_cookies_from(&invalid)
    .await
    .assert_inertia()
    .equals("errors", json!({ "title": "The title field is required." }));

  // The errors are flashed: one more request and they are gone.
  let too_long = app
    .post("/probe/inertia/notes")
    .from("/probe/inertia/notes/create")
    .form([("title", "x".repeat(21).as_str())])
    .follow_redirects()
    .await;
  too_long
    .assert_ok()
    .assert_inertia()
    .component("Probe/Notes/Create")
    .equals("errors.title", "The title field must not be greater than 20 characters.");
}

#[laravel::test]
async fn a_form_redirects_back_with_flash_data(app: Application) {
  let saved = app
    .post("/probe/inertia/notes")
    .from("/probe/inertia/notes/create")
    .form([("title", "Note")])
    .await;
  saved.assert_found().assert_redirect_back_without_errors();

  // `inertia::flash` lands in the page's `flash` field, not in its props.
  app
    .get("/probe/inertia/notes/create")
    .with_cookies_from(&saved)
    .await
    .assert_inertia()
    .flash("toast", "Saved Note")
    .missing("toast")
    .equals("errors", json!({}));

  // The `Inertia` extractor does the same in one chain.
  app
    .post("/probe/inertia/notes/chained")
    .from("/probe/inertia/notes/create")
    .form([("title", "Two")])
    .follow_redirects()
    .await
    .assert_inertia()
    .flash("toast", "Chained Two");

  // `Redirect::with` is session flash data, not Inertia flash data. It reaches a page only when `share` reads it.
  // PORT NOTE: the skeleton's share read it into a `status` prop. The ported share reads no session flash value, as
  // the PHP share does not, so the page has neither the prop nor the flash value.
  let status = app.post("/probe/inertia/status").from("/probe/inertia/notes/create").await;
  status.assert_found().assert_session_has("status", "Profile updated!");
  app
    .get("/probe/inertia/notes/create")
    .with_cookies_from(&status)
    .await
    .assert_inertia()
    .missing("status")
    .missing_flash("status");
}
