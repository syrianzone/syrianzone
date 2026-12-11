use laravel::inertia::{self, HttpResponse, Inertia, Page, props};
use laravel::prelude::*;
use serde_json::json;

use super::models::{Comment, Post};

/// A page with props. A key keeps the casing it is written with: nothing converts `can_edit` to `canEdit`.
pub async fn show(post: Post) -> Page {
  let post_id = post.id;

  inertia::render(
    "Probe/Posts/Show",
    props! {
      post,
      can_edit => true,
      canDelete => false,
      "page.title" => "Probe",
      filters => json!({ "sort": "newest", "perPage": 15 }),
      // Left out of the first response. The client asks for it right after the page mounts.
      comments_count => inertia::defer(async move || {
        Comment::query().filter(Comment::post_id.eq(post_id)).count().await
      }),
      // Sent only when a partial reload names it.
      related => inertia::optional(async move || {
        Post::query().filter(Post::id.ne(post_id)).order_by(Post::id).limit(3).get().await
      }),
      // Evaluated only when the response includes it.
      server_time => inertia::lazy(async || laravel::now().timestamp().to_string()),
    },
  )
}

/// A page without props of its own. It still gets the shared props of `HandleInertiaRequests::share`.
pub async fn create() -> Page {
  inertia::render("Probe/Notes/Create", ())
}

#[laravel::input]
#[validate(anyone)]
pub struct StoreNote {
  #[validate(required, max_length(20))]
  pub title: String,
}

/// A form post. Invalid input redirects back with the errors, valid input redirects back with flash data.
pub async fn store(Valid(input): Valid<StoreNote>) -> laravel::Result<Redirect> {
  inertia::flash("toast", format!("Saved {}", input.title))?;

  Ok(Redirect::back())
}

/// The same with the `Inertia` extractor, in one chain.
pub async fn store_chained(inertia: Inertia, Valid(input): Valid<StoreNote>) -> HttpResponse {
  inertia.flash("toast", format!("Chained {}", input.title)).back()
}

/// A session flash value (`Redirect::with`) is not an Inertia flash value. `HandleInertiaRequests::share` reads it
/// from the session and shares it as the `status` prop.
pub async fn store_with_status() -> Redirect {
  Redirect::back().with("status", "Profile updated!")
}
