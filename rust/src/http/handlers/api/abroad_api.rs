//! Public, read-only API of the Syrians-abroad directory. A directory of
//! sources: each resource says who runs it, what it is and its languages,
//! with the date its page was last checked.
//!
//! PORT NOTE: the PHP constructor took the `AbroadDirectory` service. It is a module of free functions here, so the
//! handlers call `abroad_directory::..` and there is no struct.
//!
//! PORT NOTE: `CachedJson::share` changed the response in place. Here it takes the `Envelope` and gives back the
//! response, which the handler returns (`cached_json.rs`).

use laravel::prelude::*;
use serde_json::json;

use crate::http::responses::cached_json;
use crate::http::responses::envelope::Envelope;
use crate::services::abroad::abroad_directory;
use crate::services::abroad::abroad_rules::PublicResourceIndexInput;
use crate::support::php;
use crate::support::validation::strict_query::strict_query;

/// The host countries the directory covers, with their resource counts.
pub async fn countries(request: Request) -> laravel::Result<Response> {
  let countries = abroad_directory::countries().await?;
  let verified_at = abroad_directory::last_verified_at().await?;

  let response = Envelope::make(&countries).meta(json!({
    "total": countries.len(),
    "verified_at": verified_at,
  }));

  cached_json::share(&request, response, cached_json::MAX_AGE)
}

/// One host country and the resources listed for it.
pub async fn country(Params(slug): Params<String>, request: Request) -> laravel::Result<Response> {
  let country = abroad_directory::country_with_resources(&slug).await?;
  laravel::abort_if(country.is_none(), 404)?;

  let response = Envelope::make(country);

  cached_json::share(&request, response, cached_json::MAX_AGE)
}

/// Resources, filtered by the query. `country=global` lists the resources
/// that apply in every country.
pub async fn resources(request: Request) -> laravel::Result<Response> {
  let mut filters: PublicResourceIndexInput = strict_query(&request).await?;
  // PORT NOTE: PHP validated the input after `TrimStrings` and `ConvertEmptyStringsToNull`. The struct that
  // `strict_query` returns has only the framework's trim (foundation.md section 7), so each value that it kept gets
  // the PHP trim here, as the TODO of `abroad_directory::search` asks.
  //
  // TODO(port): this does not restore a value that is valid only after `Str::trim`. `strict_query` checks the
  // `php::str_trim` copy, then decodes with `request.query::<T>()`, which runs the rules again on the value with the
  // framework's trim (white space and NUL only) and makes a failed `Option` field `None`. So `?kind=mission%E2%80%8F`
  // and `?country=sweden%E2%80%8B` (`one_of`, the regex, `max_length`) arrive here as `None` and the filter is lost:
  // every resource is returned where PHP filtered by the trimmed value. The fix is in `strict_query`: decode `T`
  // from the normalized map that passed the rules. Then this pass can go.
  let clean = |value: Option<String>| value.map(|text| php::str_trim(&text).to_owned()).filter(|text| !text.is_empty());
  filters.country = clean(filters.country);
  filters.kind = clean(filters.kind);
  filters.topic = clean(filters.topic);
  filters.language = clean(filters.language);
  filters.q = clean(filters.q);

  let items = abroad_directory::search(&filters).await?;

  let response = Envelope::make(&items).meta(json!({ "total": items.len() }));

  cached_json::share(&request, response, cached_json::MAX_AGE)
}

// PORT STATUS
//   source:     app/Http/Controllers/Api/AbroadApiController.php (67 lines)
//   confidence: medium
//   todos:      1
//   notes:      three GET handlers, each returns laravel::Result<Response> from cached_json::share; resources reads PublicResourceIndexInput with strict_query and trims its five Option<String> fields with php::str_trim before abroad_directory::search(&filters); that trim reaches only the values that request.query::<T>() kept, so a filter that is valid only after Str::trim (an invisible character at its edge) is dropped until strict_query decodes T from its normalized map (TODO in resources, and the TODO on abroad_directory::search stays open); the routes need constrain::handle("slug", "[a-z0-9-]+") on country
//   review:     2 fixed, 0 rejected
