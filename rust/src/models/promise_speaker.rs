use std::sync::LazyLock;

use laravel::db::Condition;
use laravel::model::{BelongsTo, Draft, Faker, HasMany, Hooks, IntoCreate, create, factory, model};
use laravel::time::Timestamp;
use regex::Regex;
use serde::Serialize;

use crate::models::candidate::Candidate;
use crate::models::house_member2026::HouseMember2026;
use crate::models::official_entity::OfficialEntity;
use crate::models::promise::Promise;
use crate::support::{eloquent, php};

/// The person who made a promise.
///
/// Rows link back to people the site already knows (tier-list candidates,
/// officials-directory entries, People's Assembly members) so photos and handles
/// are read from there instead of being re-entered. A row with none of the links
/// is a person added by an editor or proposed by the public.
#[model(hooks, table = "promise_speakers")]
pub struct PromiseSpeaker {
  pub id: String,
  pub name: String,
  pub title: Option<String>,
  pub institution_id: Option<String>,
  pub image_url: Option<String>,
  pub x_handle: Option<String>,
  pub candidate_id: Option<String>,
  pub official_entity_id: Option<String>,
  pub house_member_id: Option<i64>,
  #[default]
  pub status: String,
  pub submitted_by: Option<i64>,
  pub reviewed_by: Option<i64>,
  #[serde(serialize_with = "eloquent::datetime_opt")]
  pub reviewed_at: Option<Timestamp>,
  pub rejection_reason: Option<String>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  // PORT NOTE: the filter is the SoftDeletes scope of `Promise`: a trashed promise is neither listed nor counted, as
  // in PHP (models.md section 7).
  #[has_many(foreign_key = "speaker_id", filter = Promise::not_trashed())]
  pub promises: HasMany<Promise>,
  #[belongs_to(foreign_key = "institution_id")]
  pub institution: BelongsTo<Option<OfficialEntity>>,
  #[belongs_to(foreign_key = "candidate_id")]
  pub candidate: BelongsTo<Option<Candidate>>,
  #[belongs_to(foreign_key = "official_entity_id")]
  pub official_entity: BelongsTo<Option<OfficialEntity>>,
  #[belongs_to(foreign_key = "house_member_id")]
  pub house_member: BelongsTo<Option<HouseMember2026>>,
}

// PORT NOTE: `use HasUuids`. The framework makes no `String` key, so this hook does (models.md, decision M1).
impl Hooks for PromiseSpeaker {
  async fn creating(draft: &mut Draft<Self>) -> laravel::Result<()> {
    eloquent::uuid_key(draft, Self::id);

    Ok(())
  }
}

static X_HANDLE: LazyLock<Regex> = LazyLock::new(|| php::preg(r"~(?:x|twitter)\.com/([A-Za-z0-9_]{1,15})~"));

/// The shape of `to_public_payload()`, keys in the PHP order.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PromiseSpeakerPublicPayload {
  pub id: String,
  pub name: String,
  pub title: Option<String>,
  pub image: Option<String>,
  pub x_handle: Option<String>,
}

/// The shape of `to_admin_payload()`: the public keys, then the admin keys, in the PHP order.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PromiseSpeakerAdminPayload {
  #[serde(flatten)]
  pub public: PromiseSpeakerPublicPayload,
  pub image_url: Option<String>,
  pub institution_id: Option<String>,
  pub institution_name: Option<String>,
  pub status: String,
  pub link: Option<&'static str>,
  pub candidate_id: Option<String>,
  pub official_entity_id: Option<String>,
  pub house_member_id: Option<i64>,
  pub promises_count: u64,
  pub rejection_reason: Option<String>,
}

impl PromiseSpeaker {
  pub const STATUSES: &'static [&'static str] = &["approved", "pending", "rejected"];

  pub fn scope_approved() -> Condition {
    Self::status.eq("approved")
  }

  /// People proposed by the public, waiting in the review queue.
  pub fn scope_in_review_queue() -> Condition {
    Self::status.eq("pending")
  }

  /// How the promise forms and agent tools refer to this person (see SpeakerDirectory::resolve).
  pub fn r#ref(&self) -> String {
    format!("speaker:{}", self.id)
  }

  /// Own photo first, then whatever the linked record carries.
  ///
  /// Needs: candidate, official_entity.
  pub fn resolved_image(&self) -> Option<String> {
    truthy(self.image_url.as_deref())
      .or_else(|| truthy(self.candidate.as_ref().and_then(|candidate| candidate.image_url.as_deref())))
      .or_else(|| truthy(self.official_entity.as_ref().and_then(|entity| entity.image.as_deref())))
      .map(str::to_owned)
  }

  /// Needs: candidate, official_entity, house_member.
  pub fn resolved_x_handle(&self) -> Option<String> {
    if let Some(x_handle) = truthy(self.x_handle.as_deref()) {
      return Some(x_handle.to_owned());
    }
    if let Some(x_handle) = truthy(self.candidate.as_ref().and_then(|candidate| candidate.x_handle.as_deref())) {
      return Some(x_handle.to_owned());
    }

    // `socials['twitter'] ?? twitter_url`: a stored twitter value that is not text wins the `??` and then fails the
    // `is_string` check, so the House record is not read.
    let social = self
      .official_entity
      .as_ref()
      .and_then(|entity| entity.socials.as_ref())
      .and_then(|socials| socials.get("twitter"))
      .filter(|twitter| !twitter.is_null());
    let twitter = match social {
      Some(twitter) => twitter.as_str(),
      None => self.house_member.as_ref().and_then(|member| member.twitter_url.as_deref()),
    };
    if let Some(found) = twitter.and_then(|twitter| X_HANDLE.captures(twitter)) {
      return found.get(1).map(|handle| handle.as_str().to_owned());
    }

    None
  }

  /// Which existing record this speaker is linked to, for admin display.
  pub fn link_kind(&self) -> Option<&'static str> {
    if self.candidate_id.is_some() {
      Some("candidate")
    } else if self.official_entity_id.is_some() {
      Some("official")
    } else if self.house_member_id.is_some() {
      Some("house")
    } else {
      None
    }
  }

  /// Needs: candidate, official_entity, house_member.
  pub fn to_public_payload(&self) -> PromiseSpeakerPublicPayload {
    PromiseSpeakerPublicPayload {
      id: self.id.clone(),
      name: self.name.clone(),
      title: self.title.clone(),
      image: self.resolved_image(),
      x_handle: self.resolved_x_handle(),
    }
  }

  /// Needs: candidate, official_entity, house_member, institution, and the count of promises (`with_count` or
  /// `load_count` of `PromiseSpeaker::promises`).
  pub fn to_admin_payload(&self) -> PromiseSpeakerAdminPayload {
    let institution: &Option<OfficialEntity> = &self.institution;

    PromiseSpeakerAdminPayload {
      public: self.to_public_payload(),
      image_url: self.image_url.clone(),
      institution_id: self.institution_id.clone(),
      institution_name: truthy(institution.as_ref().map(|institution| institution.name_ar.as_str()))
        .or_else(|| institution.as_ref().map(|institution| institution.name.as_str()))
        .map(str::to_owned),
      status: self.status.clone(),
      link: self.link_kind(),
      candidate_id: self.candidate_id.clone(),
      official_entity_id: self.official_entity_id.clone(),
      house_member_id: self.house_member_id,
      // TODO(port): PHP `(int) ($this->promises_count ?? 0)` printed 0 when the caller did not count. `count()`
      // panics then (models.md gotcha 14), and no API tells whether the relation was counted. PHP callers that did not
      // count, and printed 0: PromisesAdminController::storeSpeaker and updateSpeaker, CreatePromiseSpeakerTool,
      // UpdatePromiseSpeakerTool. Each must count first (a new speaker counts 0, as PHP printed) or pass the count.
      // `count()` also differs when `promises` is loaded and not counted: it returns the number of loaded rows
      // (db/model/loaded.rs:651 to 657), where PHP read only the `withCount` attribute and printed 0. So every caller
      // counts (`with_count` or `load_count` of `PromiseSpeaker::promises`) before `to_admin_payload`, also one that
      // loaded the promises.
      promises_count: self.promises.count(),
      rejection_reason: self.rejection_reason.clone(),
    }
  }
}

/// PHP `$a ?: $b` on text: `""` and `"0"` are false and fall through to the next value.
fn truthy(value: Option<&str>) -> Option<&str> {
  value.filter(|value| php::truthy_str(value))
}

// ***** database/factories/PromiseSpeakerFactory.php *****

#[factory(PromiseSpeaker)]
pub struct PromiseSpeakerFactory;

impl PromiseSpeakerFactory {
  fn definition(fake: &mut Faker) -> impl IntoCreate<PromiseSpeaker> {
    create!(PromiseSpeaker {
      name: fake.name(),
      title: format!("وزير {}", fake.word()),
      status: "approved",
    })
  }

  pub fn pending(self) -> Self {
    self.state(|speaker, _| speaker.status("pending"))
  }
}

// PORT STATUS
//   source:     app/Models/PromiseSpeaker.php (149 lines), database/factories/PromiseSpeakerFactory.php (25 lines)
//   confidence: medium
//   todos:      1
//   notes:      HasUuids key hook (eloquent::uuid_key); promises has filter = Promise::not_trashed(); resolved_image, resolved_x_handle and the payloads read loaded relations (Needs: lines; an unloaded relation panics, PHP lazy-loaded); the `?:` chains go through truthy() (php::truthy_str); to_admin_payload reads self.promises.count(), which panics when the caller neither counted nor loaded, and gives the loaded length when it loaded and did not count, where PHP printed 0 (the TODO: every caller counts); institution reads as &Option<OfficialEntity> through Deref, the form of verified.md 11.6; the payload structs flatten the public keys first; r#ref is a raw function name (models.md gotcha 10); X_HANDLE is php::preg of the PHP literal with ~ delimiters; the saved and deleted cache closures of AppServiceProvider are app.rs listeners, not in this file.
//   review:     1 fixed, 2 rejected
