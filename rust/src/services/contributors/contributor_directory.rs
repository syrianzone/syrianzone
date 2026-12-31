//! The contributors list, most contributions first, and one contributor with their contributions.

use laravel::pagination::Paginator;
use laravel::time::civil::Date;
use serde::Serialize;

use crate::models::contributor::Contributor;
use crate::support::php;

/// PHP `array{id, name, avatar_url, profile_url, total_contributions, created_at, updated_at}`, the return of
/// `present`.
#[derive(Serialize)]
pub struct ContributorPayload {
  pub id: i64,
  pub name: String,
  pub avatar_url: Option<String>,
  pub profile_url: Option<String>,
  pub total_contributions: i64,
  pub created_at: Option<String>,
  pub updated_at: Option<String>,
}

/// PHP `self::present($contributor) + ['contributions' => ..]`: the keys of `present` first, then `contributions`.
#[derive(Serialize)]
pub struct ContributorWithContributions {
  #[serde(flatten)]
  pub contributor: ContributorPayload,
  pub contributions: Vec<ContributionPayload>,
}

/// PHP `array{id, contributor_id, type, description, repository, url, date, created_at, updated_at}`.
#[derive(Serialize)]
pub struct ContributionPayload {
  pub id: i64,
  pub contributor_id: i64,
  // Serde drops the `r#`, so the key is `type`.
  pub r#type: String,
  pub description: Option<String>,
  pub repository: String,
  pub url: Option<String>,
  // PHP has no cast on `date` and sends the stored text `2026-01-31`, which is what a `Date` prints.
  pub date: Date,
  pub created_at: Option<String>,
  pub updated_at: Option<String>,
}

/// A page of contributors, each as the API answers it.
pub async fn paginate() -> laravel::Result<Paginator<ContributorPayload>> {
  let page = Contributor::query()
    .order_by(Contributor::total_contributions.desc())
    .paginate(20)
    .await?
    .map(|contributor| present(&contributor));

  Ok(page)
}

/// One contributor with their contributions. A missing row is the 404 error of `find_or_fail`.
///
/// PORT NOTE: PHP took `mixed $id`. The only caller passes the `{contributor}` segment, which the route limits to
/// `[0-9]{1,18}`, so the id is an `i64`. The 404 text differs from PHP's `ModelNotFoundException` (verified.md 17).
/// The Pest tests assert the 404 status only (`DirectoryRuleCapsTest.php:101`), so the ports of the `show` handler
/// and of its tests must not assert the PHP text.
pub async fn find_with_contributions_or_fail(id: i64) -> laravel::Result<ContributorWithContributions> {
  let contributor = Contributor::query().with(Contributor::contributions).find_or_fail(id).await?;

  Ok(ContributorWithContributions {
    contributor: present(&contributor),
    contributions: contributor
      .contributions
      .iter()
      .map(|contribution| ContributionPayload {
        id: contribution.id,
        contributor_id: contribution.contributor_id,
        // TODO(port): reads the model's raw field `r#type`, which no probe compiled (src/models/contribution.rs:13).
        // If that field changes its name, this line changes with it.
        r#type: contribution.r#type.clone(),
        description: contribution.description.clone(),
        repository: contribution.repository.clone(),
        url: contribution.url.clone(),
        date: contribution.date,
        created_at: contribution.created_at.as_ref().map(php::to_json),
        updated_at: contribution.updated_at.as_ref().map(php::to_json),
      })
      .collect(),
  })
}

fn present(contributor: &Contributor) -> ContributorPayload {
  ContributorPayload {
    id: contributor.id,
    name: contributor.name.clone(),
    avatar_url: contributor.avatar_url.clone(),
    profile_url: contributor.profile_url.clone(),
    // PHP `(int)`: the field is already an `i64`.
    total_contributions: contributor.total_contributions,
    created_at: contributor.created_at.as_ref().map(php::to_json),
    updated_at: contributor.updated_at.as_ref().map(php::to_json),
  }
}

// PORT STATUS
//   source:     app/Services/Contributors/ContributorDirectory.php (69 lines)
//   confidence: medium
//   todos:      1
//   notes:      a stateless class, so a module of free functions (DECISIONS.md); paginate() returns laravel::pagination::Paginator for http::responses::envelope::Envelope::paginated(&page); the id is i64 because the route limits it to [0-9]{1,18}; timestamps go through php::to_json as toJSON() did; the read of contribution.r#type waits on the model's uncompiled raw field (TODO); #[serde(flatten)] on a Serialize wrapper is verified.md 11.3 (PostResource); forms not in verified.md: .map(php::to_json) on Option<&Timestamp> (the usage of foundation.md 4), a raw r#type field on a plain Serialize struct (serde_derive 1.0.229 unraws field names, attr.rs:1039), a Date field on a plain Serialize struct (the same jiff Serialize impl that #[model] derives, model.rs:1411, prints 2026-01-31); the 404 of find_or_fail has the Rust text, which no Pest test asserts.
//   review:     3 fixed, 1 rejected
