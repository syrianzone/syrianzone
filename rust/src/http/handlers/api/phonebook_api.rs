//! Public read-only JSON API for the Syrian phonebook directory.

use laravel::prelude::*;
use serde_json::json;

use crate::http::responses::cached_json;
use crate::services::phonebook::phonebook_cache;
use crate::services::phonebook::phonebook_rules::PublicIndexInput;
use crate::support::php;
use crate::support::validation::strict_query::strict_query;

pub async fn index(request: Request) -> laravel::Result<Response> {
  let filters: PublicIndexInput = strict_query(&request).await?;
  // PORT NOTE: PHP validated the input after `TrimStrings`. The struct that `strict_query` returns has only the
  // framework's trim (foundation.md section 7), so a value that it kept gets `php::str_trim` first.
  //
  // TODO(port): `strict_query` checks the rules on its `parse_query` map (PHP `parse_str`, then `php::str_trim`), but
  // it decodes the struct with `request.query::<T>()`, which reads the query string again with the framework's
  // `parse_form` and trim. Where the two disagree, the rules pass and the filter arrives here as `None`, so every
  // entry is returned where PHP filtered:
  //   - a value that fits its `max_length` only after `Str::trim`: a `category_id` of 64 characters plus `%E2%80%8B`;
  //   - a key that only PHP renames: `category.id`, `category+id` and `%20category_id` are `category_id` in PHP.
  // The other way, PHP stopped at 1000 pairs (`max_input_vars`) and the framework does not, so a `q` after the 1000th
  // pair filters here and did not in PHP. All of this holds for `q` and `category_id`. The fix is in `strict_query`:
  // decode `T` from the normalized map that passed the rules.
  let category_id = php::trim(php::str_trim(filters.category_id.as_deref().unwrap_or("")));
  let query = php::trim(php::str_trim(filters.q.as_deref().unwrap_or("")));

  let category_payload = phonebook_cache::public_categories().await?;
  let filtered = phonebook_cache::search(category_id, query).await?;

  let payload = json!({
    "data": {
      "categories": category_payload,
      "entries": filtered,
    },
    "meta": {
      "categories_count": category_payload.len(),
      "entries_count": filtered.len(),
      "filters": {
        "category_id": if !category_id.is_empty() { Some(category_id) } else { None },
        "q": if !query.is_empty() { Some(query) } else { None },
      },
    },
  });

  cached_json::make(&request, payload, cached_json::MAX_AGE)
}

// PORT STATUS
//   source:     app/Http/Controllers/Api/PhonebookApiController.php (43 lines)
//   confidence: medium
//   todos:      1
//   notes:      one GET handler, the shape of crossing_api::index: PublicIndexInput (a #[laravel::query] struct, q and category_id as Option<String>) read with strict_query, then phonebook_cache::public_categories() and search(&str, &str), both async Result; the payload is a json! map in the PHP key order (Vec<PublicCategory> and Vec<Entry> are Serialize) and goes to cached_json::make(&request, payload, MAX_AGE); the TODO is the shared strict_query gap of abroad_api and crossing_api (the struct is decoded from the framework's parse, not from the map that passed the rules: trim, key renaming, the 1000-pair cap), and it makes the confidence medium until strict_query is fixed; PublicIndexInput uses `invalid = ..` on a #[laravel::query] struct, which no compiled probe covers (TODO(port) in phonebook_rules.rs): if CI refuses it, the fix is there, not here; the route is GET /api/v1/phonebook under throttle public-api, name api.v1.phonebook.index
//   review:     3 fixed, 1 rejected
