//! The registry of preview resolvers for database-backed pages.
//!
//! PORT NOTE: PHP listed class names and built each with `app($resolver)`. Most resolvers are modules here, and a
//! module is not a value, so the registry is the enum `Resolver` with one variant for each class, and each of its
//! methods dispatches with a `match` (inertia.md section 6). An arm calls a module's free function, or takes a
//! `#[singleton]` resolver from the container as `app()` did.

use crate::support::seo::og::record_card::RecordCard;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::preview::resolvers::abroad_country_preview::AbroadCountryPreview;
use crate::support::seo::preview::resolvers::ministry_preview::MinistryPreview;
use crate::support::seo::preview::resolvers::place_hub_preview::PlaceHubPreview;
use crate::support::seo::preview::resolvers::place_preview::PlacePreview;
use crate::support::seo::preview::resolvers::promise_preview::PromisePreview;
use crate::support::seo::preview::resolvers::sy_official_preview::SyOfficialPreview;
use crate::support::seo::preview::resolvers::wild_species_preview::WildSpeciesPreview;
use crate::support::seo::preview::resolvers::{
  compass_share_preview, crossing_preview, currency_preview, gov_app_preview, governorate_preview, govt_official_preview, guess_who_room_preview,
  house_member_preview, phonebook_preview, poll_preview, prayer_city_preview, priorities_share_preview, ramadan_city_preview, roznama_preview,
  sy_id_preview, transit_city_preview, transit_route_preview,
};
use crate::support::seo::seo_meta::SeoRequest;

/// One resolver class of `RESOLVERS`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Resolver {
  PromisePreview,
  GovtOfficialPreview,
  MinistryPreview,
  GovAppPreview,
  HouseMemberPreview,
  PlaceHubPreview,
  PlacePreview,
  PollPreview,
  TransitRoutePreview,
  TransitCityPreview,
  CrossingPreview,
  WildSpeciesPreview,
  GovernoratePreview,
  PrayerCityPreview,
  RamadanCityPreview,
  RoznamaPreview,
  GuessWhoRoomPreview,
  CompassSharePreview,
  PrioritiesSharePreview,
  SyIdPreview,
  SyOfficialPreview,
  CurrencyPreview,
  PhonebookPreview,
  AbroadCountryPreview,
}

/// Every resolver, tried in order; the first one that recognises a request
/// wins. Register a new record type here.
pub const RESOLVERS: [Resolver; 24] = [
  Resolver::PromisePreview,
  Resolver::GovtOfficialPreview,
  Resolver::MinistryPreview,
  Resolver::GovAppPreview,
  Resolver::HouseMemberPreview,
  Resolver::PlaceHubPreview,
  Resolver::PlacePreview,
  Resolver::PollPreview,
  Resolver::TransitRoutePreview, // before the city: same path, with ?route=
  Resolver::TransitCityPreview,
  Resolver::CrossingPreview,
  Resolver::WildSpeciesPreview,
  Resolver::GovernoratePreview,
  Resolver::PrayerCityPreview,
  Resolver::RamadanCityPreview,
  Resolver::RoznamaPreview,
  Resolver::GuessWhoRoomPreview,
  Resolver::CompassSharePreview,
  Resolver::PrioritiesSharePreview,
  Resolver::SyIdPreview,
  Resolver::SyOfficialPreview,
  Resolver::CurrencyPreview,
  Resolver::PhonebookPreview,
  Resolver::AbroadCountryPreview,
];

/// The preview for a request, or null when no resolver claims it. A lookup
/// that throws (a missing table, a bad identifier) must never break the page
/// it decorates, so it counts as "no preview".
///
/// PORT NOTE: PHP caught every `\Throwable`. A panic in a resolver is not an `Err`, so it is not caught here and the
/// page answers 500 (php-to-rust.md, `catch (\Throwable)`). Catching it needs `futures::FutureExt::catch_unwind`, a
/// crate that Cargo.toml does not have.
pub async fn resolve(request: &SeoRequest, path: &str) -> Option<Preview> {
  for resolver in RESOLVERS {
    let preview = match resolver.resolve(request, path).await {
      Ok(preview) => preview,
      Err(error) => {
        laravel::report(error);

        continue;
      }
    };

    if preview.is_some() {
      return preview;
    }
  }

  None
}

/// The resolver that draws cards of the given type, if any.
///
/// PORT NOTE: PHP returned the resolver instance. This returns its variant, and the caller calls `card` and
/// `fallback_card` on it.
pub fn card_source(card_type: &str) -> Option<Resolver> {
  for resolver in RESOLVERS {
    if resolver.card_type() == Some(card_type) {
      return Some(resolver);
    }
  }

  None
}

impl Resolver {
  /// `PreviewResolver::resolve` of the class.
  pub async fn resolve(&self, request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
    match self {
      Self::PromisePreview => laravel::resolve::<PromisePreview>().await?.resolve(request, path).await,
      Self::GovtOfficialPreview => govt_official_preview::resolve(request, path).await,
      Self::MinistryPreview => laravel::resolve::<MinistryPreview>().await?.resolve(request, path).await,
      Self::GovAppPreview => gov_app_preview::resolve(request, path).await,
      Self::HouseMemberPreview => house_member_preview::resolve(request, path).await,
      Self::PlaceHubPreview => laravel::resolve::<PlaceHubPreview>().await?.resolve(request, path).await,
      Self::PlacePreview => laravel::resolve::<PlacePreview>().await?.resolve(request, path).await,
      Self::PollPreview => poll_preview::resolve(request, path).await,
      Self::TransitRoutePreview => transit_route_preview::resolve(request, path).await,
      Self::TransitCityPreview => transit_city_preview::resolve(request, path).await,
      Self::CrossingPreview => crossing_preview::resolve(request, path).await,
      Self::WildSpeciesPreview => laravel::resolve::<WildSpeciesPreview>().await?.resolve(request, path).await,
      Self::GovernoratePreview => governorate_preview::resolve(request, path).await,
      Self::PrayerCityPreview => prayer_city_preview::resolve(request, path).await,
      Self::RamadanCityPreview => ramadan_city_preview::resolve(request, path).await,
      Self::RoznamaPreview => roznama_preview::resolve(request, path).await,
      Self::GuessWhoRoomPreview => guess_who_room_preview::resolve(request, path).await,
      Self::CompassSharePreview => compass_share_preview::resolve(request, path).await,
      Self::PrioritiesSharePreview => priorities_share_preview::resolve(request, path).await,
      Self::SyIdPreview => sy_id_preview::resolve(request, path).await,
      Self::SyOfficialPreview => laravel::resolve::<SyOfficialPreview>().await?.resolve(request, path).await,
      Self::CurrencyPreview => currency_preview::resolve(request, path).await,
      Self::PhonebookPreview => phonebook_preview::resolve(request, path).await,
      Self::AbroadCountryPreview => laravel::resolve::<AbroadCountryPreview>().await?.resolve(request, path).await,
    }
  }

  /// `CardSource::cardType()`, or `None` for a class that is not a `CardSource` (PHP `is_subclass_of`).
  pub fn card_type(&self) -> Option<&'static str> {
    match self {
      Self::PromisePreview => Some(PromisePreview::card_type()),
      Self::GovtOfficialPreview => Some(govt_official_preview::card_type()),
      Self::MinistryPreview => Some(MinistryPreview::card_type()),
      Self::GovAppPreview => Some(gov_app_preview::card_type()),
      Self::HouseMemberPreview => Some(house_member_preview::card_type()),
      Self::PlacePreview => Some(PlacePreview::card_type()),
      Self::PollPreview => Some(poll_preview::card_type()),
      Self::TransitRoutePreview => Some(transit_route_preview::card_type()),
      Self::TransitCityPreview => Some(transit_city_preview::card_type()),
      Self::CrossingPreview => Some(crossing_preview::card_type()),
      Self::WildSpeciesPreview => Some(WildSpeciesPreview::card_type()),
      Self::GovernoratePreview => Some(governorate_preview::card_type()),
      Self::PrayerCityPreview => Some(prayer_city_preview::card_type()),
      Self::RamadanCityPreview => Some(ramadan_city_preview::card_type()),
      Self::AbroadCountryPreview => Some(AbroadCountryPreview::card_type()),
      Self::PlaceHubPreview
      | Self::RoznamaPreview
      | Self::GuessWhoRoomPreview
      | Self::CompassSharePreview
      | Self::PrioritiesSharePreview
      | Self::SyIdPreview
      | Self::SyOfficialPreview
      | Self::CurrencyPreview
      | Self::PhonebookPreview => None,
    }
  }

  /// `CardSource::fallbackCard()`, or `None` for a class that is not a `CardSource`.
  pub fn fallback_card(&self) -> Option<&'static str> {
    match self {
      Self::PromisePreview => Some(PromisePreview::fallback_card()),
      Self::GovtOfficialPreview => Some(govt_official_preview::fallback_card()),
      Self::MinistryPreview => Some(MinistryPreview::fallback_card()),
      Self::GovAppPreview => Some(gov_app_preview::fallback_card()),
      Self::HouseMemberPreview => Some(house_member_preview::fallback_card()),
      Self::PlacePreview => Some(PlacePreview::fallback_card()),
      Self::PollPreview => Some(poll_preview::fallback_card()),
      Self::TransitRoutePreview => Some(transit_route_preview::fallback_card()),
      Self::TransitCityPreview => Some(transit_city_preview::fallback_card()),
      Self::CrossingPreview => Some(crossing_preview::fallback_card()),
      Self::WildSpeciesPreview => Some(WildSpeciesPreview::fallback_card()),
      Self::GovernoratePreview => Some(governorate_preview::fallback_card()),
      Self::PrayerCityPreview => Some(prayer_city_preview::fallback_card()),
      Self::RamadanCityPreview => Some(ramadan_city_preview::fallback_card()),
      Self::AbroadCountryPreview => Some(AbroadCountryPreview::fallback_card()),
      Self::PlaceHubPreview
      | Self::RoznamaPreview
      | Self::GuessWhoRoomPreview
      | Self::CompassSharePreview
      | Self::PrioritiesSharePreview
      | Self::SyIdPreview
      | Self::SyOfficialPreview
      | Self::CurrencyPreview
      | Self::PhonebookPreview => None,
    }
  }

  /// `CardSource::card($key)`. A class that is not a `CardSource` has no card: `card_source` never returns it.
  pub async fn card(&self, key: &str) -> laravel::Result<Option<RecordCard>> {
    match self {
      Self::PromisePreview => laravel::resolve::<PromisePreview>().await?.card(key).await,
      Self::GovtOfficialPreview => govt_official_preview::card(key).await,
      Self::MinistryPreview => laravel::resolve::<MinistryPreview>().await?.card(key).await,
      Self::GovAppPreview => gov_app_preview::card(key).await,
      Self::HouseMemberPreview => house_member_preview::card(key).await,
      Self::PlacePreview => laravel::resolve::<PlacePreview>().await?.card(key).await,
      Self::PollPreview => poll_preview::card(key).await,
      Self::TransitRoutePreview => transit_route_preview::card(key).await,
      Self::TransitCityPreview => transit_city_preview::card(key).await,
      Self::CrossingPreview => crossing_preview::card(key).await,
      Self::WildSpeciesPreview => laravel::resolve::<WildSpeciesPreview>().await?.card(key).await,
      Self::GovernoratePreview => governorate_preview::card(key).await,
      Self::PrayerCityPreview => prayer_city_preview::card(key).await,
      Self::RamadanCityPreview => ramadan_city_preview::card(key).await,
      Self::AbroadCountryPreview => laravel::resolve::<AbroadCountryPreview>().await?.card(key).await,
      Self::PlaceHubPreview
      | Self::RoznamaPreview
      | Self::GuessWhoRoomPreview
      | Self::CompassSharePreview
      | Self::PrioritiesSharePreview
      | Self::SyIdPreview
      | Self::SyOfficialPreview
      | Self::CurrencyPreview
      | Self::PhonebookPreview => Ok(None),
    }
  }
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Previews.php (103 lines)
//   confidence: high
//   todos:      0
//   notes:      enum Resolver and RESOLVERS: [Resolver; 24] in the PHP order (inertia.md section 6); resolve never fails on an Err and reports it with laravel::report, a panic is not caught (PORT NOTE); card_source returns the variant; the seven #[singleton] resolvers (Promise, Ministry, PlaceHub, Place, WildSpecies, SyOfficial, AbroadCountry) come from laravel::resolve::<T>().await? and take &self, the 17 others are modules; all 24 signatures were read from the resolver files on disk; not from verified.md, but in compiled code: laravel::resolve::<T>().await?.method() (services/places/place_directory.rs), laravel::report (services/abroad/abroad_rules.rs)
//   review:     3 fixed, 0 rejected
