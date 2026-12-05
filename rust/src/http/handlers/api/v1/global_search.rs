use laravel::prelude::*;

use crate::http::responses::envelope::Envelope;
use crate::services::search::global_search;
use crate::services::search::search_rules::GlobalSearchInput;
use crate::support::php;
use crate::support::validation::strict_query::strict_query;

/// The site-wide search box: a few matches per module, keyed by module. A
/// query under two characters answers every module empty.
///
/// PORT NOTE: `GlobalSearch` has no state, so it is a module of free functions and the constructor injection is gone
/// (DECISIONS.md, Structure and names).
pub async fn search(request: Request) -> laravel::Result<Envelope> {
  let validated: GlobalSearchInput = strict_query(&request).await?;

  // PORT NOTE: PHP validated the input after `TrimStrings`. The struct that `strict_query` returns has only the
  // framework's trim (foundation.md section 7), so the value gets `php::str_trim` first.
  //
  // TODO(port): `strict_query` checks the rules on its `parse_query` map (PHP `parse_str`, then `php::str_trim`), but
  // it decodes the struct with `request.query::<T>()`, which reads the query string again with the framework's
  // `parse_form` and trim (the gap of `phonebook_api::index`). Where the two disagree, the answer differs from PHP:
  //   - a `q` that fits `max_length(255)` only after `Str::trim` arrives here as `None` and answers every module
  //     empty, where PHP searched;
  //   - a key that only PHP renames: `%20q=..` is `q` in PHP and searched, and here `q` is `None`;
  //   - the other way, `q[=..` is `q_` in PHP and answered every module empty, and the framework decodes it as `q`
  //     and searches;
  //   - PHP stopped at 1000 pairs (`max_input_vars`) and the framework does not, so a `q` after the 1000th pair
  //     searches here and did not in PHP.
  // The fix is in `strict_query`: decode `T` from the normalized map that passed the rules.
  //
  // TODO(port): on a request with a JSON Content-Type, PHP `$request->validate()` read the JSON body and then the
  // query (`Request::getInputSource`), so a body `q` won over a query `q`, and a body that is not JSON counted as
  // empty. `strict_query` reads only the query string, and the `Request` extractor answers 400 "Invalid JSON body"
  // for a body that does not parse. So a GET with the body `{"q":".."}` and no query answers every module empty
  // where PHP searched, `{"q":["x"]}` is a 200 where PHP answered 422, and `?q=..` with the body `{` is a 400 where
  // PHP searched. This holds for every `strict_query` caller, and the fix is there too.
  let results = global_search::results(php::str_trim(validated.q.as_deref().unwrap_or(""))).await?;

  Ok(Envelope::make(results))
}

// PORT STATUS
//   source:     app/Http/Controllers/Api/V1/GlobalSearchController.php (28 lines)
//   confidence: medium
//   todos:      2
//   notes:      one GET handler: GlobalSearchInput (#[laravel::query], q: Option<String>) read with strict_query, then global_search::results(&str) -> laravel::Result<Value> into Envelope::make; returns laravel::Result<Envelope> as poll.rs and transit.rs do; both TODOs are open gaps of the shared strict_query and make the confidence medium until it is fixed: (1) the struct is decoded from the framework's parse, not from the map that passed the rules (trim, key renaming in both directions, the 1000-pair cap), (2) the JSON body of a GET request is not an input source, and a body that does not parse is a 400; GlobalSearchInput uses `invalid = ..` on a #[laravel::query] field, which no compiled probe covers (TODO(port) in search_rules.rs), but the macro source takes it: #[laravel::query] adds only QueryInput (laravel-rust-validation-macros, validation/mod.rs expand_query) and the field attribute goes through the same parser as an input struct (validation/entries.rs, "invalid"); if CI refuses it, the fix is in search_rules.rs, not here; the route is GET /api/v1/search/global under throttle:60,1, name api.v1.search.global
//   review:     5 fixed, 0 rejected
