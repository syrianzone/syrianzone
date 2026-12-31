//! The JSON of Laravel PHP's `LengthAwarePaginator`, which `paginate()` returns, from the framework's `Paginator`.
//!
//! The framework's own JSON already has the PHP keys in the PHP order: `current_page`, `data`, `first_page_url`,
//! `from`, `last_page`, `last_page_url`, `links`, `next_page_url`, `path`, `per_page`, `prev_page_url`, `to`,
//! `total`. A link is `{url, label, page, active}`, and the gap is `{url: null, label: "...", active: false}`. The
//! window of links, the page past the end (empty `data`, `from` and `to` null, a previous link, no next link) and
//! the page URLs are the same too. One thing differs: the labels of the first and the last link. PHP takes them
//! from `lang/ar/pagination.php`, and the framework has English text only. `LengthAwarePaginator` puts the Arabic
//! labels in.
//!
//! ```ignore
//! use crate::support::pagination::LengthAwarePaginator;
//!
//! // PHP: $query->paginate(15)->withQueryString()->through(fn ($user) => $this->serializeUser($user))
//! let users = User::query().order_by(User::id).paginate(15).await?.with_query_string().map(serialize_user);
//!
//! inertia::render("Admin/Users/Index", Props { users: LengthAwarePaginator(users), .. })
//! ```
//!
//! What the app uses, and what it does not:
//!
//! - Only `App\Services\Users\UserAdminService::search()` sends a paginator as it is (the `users` prop of
//!   `Admin/Users/Index`), with `withQueryString()` and the flat filters `q`, `role` and `status`. Every other
//!   `paginate()` goes through `Envelope::paginated()` or a hand-built array, which read `currentPage()`,
//!   `lastPage()`, `perPage()`, `total()` and `items()`: the framework's `current_page()`, `last_page()`,
//!   `per_page()`, `total()` and `items()`.
//! - `simplePaginate()` and `cursorPaginate()` have no caller. The framework's `SimplePaginator` already prints
//!   what PHP prints (`tests/support/pagination.rs` compares it with the PHP output), so it needs no wrapper.
//! - The app has no API Resource class and no `::collection(..)` call (`app/Http/Resources` does not exist), so
//!   there is no `{data, links, meta}` shape to wrap.
//!
//! Differences that remain, none of which the app's page reads:
//!
//! - `?page=%202` (a space before the number) is page 2 in PHP and page 1 here.
//! - PHP's `withQueryString()` writes a list as `tags%5B0%5D=a`, and drops a parameter whose value is empty
//!   (`ConvertEmptyStringsToNull` makes it null). The framework keeps both as the request sent them.
//!
//! Golden values: `tests/fixtures/golden/pagination.json`, written by `porting/golden/pagination.php`.

use laravel::pagination::Paginator;
use serde::{Serialize, Serializer};
use serde_json::Value;

/// `__('pagination.previous')` of `lang/ar/pagination.php`.
pub const PREVIOUS: &str = "&laquo; السابق";

/// `__('pagination.next')` of `lang/ar/pagination.php`.
pub const NEXT: &str = "التالي &raquo;";

/// A page that serializes as `LengthAwarePaginator::toArray()` of the PHP app: the framework's page, with the
/// labels of `lang/ar/pagination.php` on its previous and next links. `LengthAwarePaginator(page)`.
#[derive(Clone, Debug)]
pub struct LengthAwarePaginator<T>(pub Paginator<T>);

impl<T> From<Paginator<T>> for LengthAwarePaginator<T> {
  fn from(page: Paginator<T>) -> Self {
    Self(page)
  }
}

impl<T: Serialize> Serialize for LengthAwarePaginator<T> {
  fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
    let mut page = serde_json::to_value(&self.0).map_err(serde::ser::Error::custom)?;
    if let Some(links) = page.get_mut("links").and_then(Value::as_array_mut) {
      if let Some(previous) = links.first_mut() {
        previous["label"] = Value::from(PREVIOUS);
      }
      if let Some(next) = links.last_mut() {
        next["label"] = Value::from(NEXT);
      }
    }

    page.serialize(serializer)
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  const GOLDEN: &str = include_str!("../../tests/fixtures/golden/pagination.json");

  /// The pairs that the page URLs of a golden scenario carry beside the page.
  fn kept_query(scenario: &Value) -> Vec<(String, String)> {
    match scenario["mode"].as_str().expect("a mode") {
      "appends" => vec![("sort".to_owned(), "votes".to_owned()), ("view".to_owned(), "grid".to_owned())],
      "query" => {
        let url = scenario["url"].as_str().expect("a url");
        let query = url.split_once('?').map_or("", |(_, query)| query);
        let pairs: Vec<(String, String)> = serde_urlencoded::from_str(query).expect("a query string");
        pairs.into_iter().filter(|(key, _)| key != "page").collect()
      }
      _ => Vec::new(),
    }
  }

  #[test]
  fn a_page_prints_what_laravel_php_prints() {
    let cases: Vec<Value> = serde_json::from_str(GOLDEN).expect("the golden file is JSON");
    let mut checked = 0;
    for case in cases.iter().filter(|case| case["fn"] == "paginate") {
      let (scenario, php) = (&case["args"][0], &case["out"]);
      // The rows, the total and the page number are what the PHP query gave. The paginator makes the rest.
      let rows = php["data"].as_array().expect("rows").clone();
      let number = |key: &str| php[key].as_u64().expect("a number");
      let page = Paginator::new(rows, number("total"), number("per_page"), number("current_page"))
        .with_path(php["path"].as_str().expect("a path"))
        .appends(kept_query(scenario));

      let json = serde_json::to_value(LengthAwarePaginator(page)).expect("the page serializes");
      assert_eq!(&json, php, "{scenario}");
      let keys: Vec<&String> = json.as_object().expect("an object").keys().collect();
      let php_keys: Vec<&String> = php.as_object().expect("an object").keys().collect();
      assert_eq!(keys, php_keys, "{scenario}");
      checked += 1;
    }
    assert!(checked > 25, "the golden file lost cases: {checked}");
  }

  #[test]
  fn the_labels_are_those_of_the_arabic_language_file() {
    let page = LengthAwarePaginator::from(Paginator::new(vec![1, 2], 5, 2, 2).with_path("http://localhost/admin/users"));
    let json = serde_json::to_string(&page).expect("the page serializes");
    assert!(json.contains(r#""label":"&laquo; السابق","page":1,"active":false"#), "{json}");
    assert!(json.contains(r#""label":"التالي &raquo;","page":3,"active":false"#), "{json}");
    assert!(!json.contains("Previous") && !json.contains("Next"), "{json}");
  }
}
