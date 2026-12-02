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
  strict_query::<IndexInput>(&request).await?;

  let response = Envelope::paginated(&contributor_directory::paginate().await?);
  // The same for every caller: cached, and a 304 when nothing changed.
  cached_json::share(&request, response, cached_json::MAX_AGE)
}

/// One contributor with their contributions.
pub async fn show(Params(contributor): Params<String>, request: Request) -> laravel::Result<Response> {
  // PORT NOTE: PHP passed the string to `findOrFail`, the service takes an `i64` (its PORT NOTE). Every segment that
  // the route's `[0-9]{1,18}` lets through parses. A segment outside it was a 404 in PHP, so a failed parse is too.
  let id = contributor.parse::<i64>().ok().or_abort(404)?;
  let response = Envelope::make(contributor_directory::find_with_contributions_or_fail(id).await?);
  cached_json::share(&request, response, cached_json::MAX_AGE)
}

// PORT STATUS
//   source:     app/Http/Controllers/ContributorController.php (36 lines)
//   confidence: high
//   todos:      0
//   notes:      a module of handlers; index validates ?page= with strict_query::<IndexInput> and discards the value as PHP did; show takes Params<String> as PHP `string $contributor` and parses to i64 for contributor_directory::find_with_contributions_or_fail; both return cached_json::share(.., MAX_AGE), the PHP default; the route needs constrain::handle("contributor", "[0-9]{1,18}") (core.md 4.2)
