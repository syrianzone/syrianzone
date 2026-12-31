use laravel::prelude::*;

use crate::http::responses::cached_json;
use crate::http::responses::envelope::Envelope;
use crate::services::contributors::contributor_directory;
use crate::services::contributors::contributor_rules::IndexInput;
use crate::support::validation::strict_query::strict_query;

// PORT NOTE: `ContributorDirectory` has no state, so it is the module `contributor_directory` (DECISIONS.md) and the
// constructor property `$this->contributors` is gone.

/// The contributors, most contributions first, 20 to a page.
pub async fn index(request: Request) -> laravel::Result<Response> {
  // PORT NOTE: in PHP the validator and the paginator read one `page`: trimmed by `TrimStrings`, the last of a repeated
  // key, up to PHP_INT_MAX. Here `strict_query` validates that value, but `paginate(20)` reads `?page=` itself: the
  // first value, untrimmed, capped at 4294967295 (laravel-rust-database pagination/mod.rs:83-89, 169-173). So
  // `?page=%202` and `?page=abc&page=2` pass and serve page 1 where PHP served page 2, and `?page=99999999999` reports
  // current_page 4294967295. No Pest test sends these (ContributorTest.php:48-49 sends `page=2` and `page=0`), so the
  // framework behavior stays (DECISIONS.md).
  strict_query::<IndexInput>(&request).await?;

  let response = Envelope::paginated(&contributor_directory::paginate().await?);
  // The same for every caller: cached, and a 304 when nothing changed.
  cached_json::share(&request, response, cached_json::MAX_AGE)
}

/// One contributor with their contributions.
pub async fn show(Params(contributor): Params<String>, request: Request) -> laravel::Result<Response> {
  // PORT NOTE: PHP passed the string to `findOrFail`, the service takes an `i64` (its PORT NOTE). Every segment that
  // the route's `[0-9]{1,18}` lets through parses. A segment outside it was a 404 in PHP, so a failed parse is too.
  // The 404 texts are the framework's: `Not Found` here and the `find_or_fail` text of the service's PORT NOTE, where
  // PHP named the route or the model. DirectoryRuleCapsTest.php:99-101 asserts the status only.
  let id = contributor.parse::<i64>().ok().or_abort(404)?;
  let response = Envelope::make(contributor_directory::find_with_contributions_or_fail(id).await?);
  cached_json::share(&request, response, cached_json::MAX_AGE)
}

// PORT STATUS
//   source:     app/Http/Controllers/ContributorController.php (36 lines)
//   confidence: high
//   todos:      0
//   notes:      a module of handlers; index validates ?page= with strict_query::<IndexInput> and drops the value, while paginate(20) serves the first raw ?page=, untrimmed, capped at u32::MAX (PORT NOTE, kept by the DECISIONS.md rule); the 422 path of index rests on the uncompiled custom rule, .message, label and invalid of IndexInput, and `?page=` answers one message where PHP gave two (the 2 TODOs of contributor_rules.rs, fixed there, not here); show takes Params<String> as PHP `string $contributor` and parses to i64 with .ok().or_abort(404)?, a form not in verified.md but the generic `impl OrAbort<T> for Option<T>` of laravel-rust-core error.rs:888, in the prelude; the 404 texts are the framework's (PORT NOTE); both return cached_json::share(.., MAX_AGE), the PHP default; the route needs constrain::handle("contributor", "[0-9]{1,18}") (core.md 4.2), without it `+5` parses and reaches find_or_fail where PHP answered 404
//   review:     7 fixed, 0 rejected
