import Foundation
import OpenAPIRuntime

// MARK: - Models

// Short names for the generated payloads. The shapes are owned by the spec;
// presentation helpers live in extensions next to the features that use them.

typealias PromisesIndex = Operations.V1_promises_index.Output.Ok.Body.JsonPayload.DataPayload
typealias PromiseSummary = PromisesIndex.PromisesPayloadPayload
typealias PromiseStats = PromisesIndex.StatsPayload
typealias PromiseDetail = Operations.V1_promises_show.Output.Ok.Body.JsonPayload.DataPayload
typealias Phonebook = Operations.V1_phonebook_index.Output.Ok.Body.JsonPayload.DataPayload
typealias PhonebookCategory = Phonebook.CategoriesPayloadPayload
typealias PhonebookEntry = Phonebook.EntriesPayloadPayload
typealias Crossing = Operations.V1_crossings_index.Output.Ok.Body.JsonPayload.DataPayloadPayload
typealias GovApp = Operations.V1_govapps_index.Output.Ok.Body.JsonPayload.DataPayloadPayload
typealias GovAppDetail = Operations.V1_govapps_show.Output.Ok.Body.JsonPayload.DataPayload
typealias WildlifeIndex = Operations.V1_wildlife_index.Output.Ok.Body.JsonPayload.DataPayload
typealias Species = WildlifeIndex.SpeciesPayloadPayload
typealias SpeciesDetail = Operations.V1_wildlife_show.Output.Ok.Body.JsonPayload.DataPayload
typealias MinistriesIndex = Operations.V1_ministries_index.Output.Ok.Body.JsonPayload.DataPayload
typealias Ministry = MinistriesIndex.AllMinistriesPayloadPayload
typealias MinistryDetail = Operations.V1_ministries_show.Output.Ok.Body.JsonPayload.DataPayload
typealias GovernoratesIndex = Operations.V1_governorates_index.Output.Ok.Body.JsonPayload.DataPayload
typealias GovernorateSummary = GovernoratesIndex.GovernoratesPayloadPayload
typealias GovernorateDetail = Operations.V1_governorates_show.Output.Ok.Body.JsonPayload.DataPayload
typealias HouseMember = Operations.V1_house_members_index.Output.Ok.Body.JsonPayload.DataPayloadPayload
typealias TransitCity = Operations.V1_transit_cities_index.Output.Ok.Body.JsonPayload.DataPayloadPayload
typealias TransitRoute = Operations.V1_transit_cities_routes_index.Output.Ok.Body.JsonPayload.DataPayloadPayload
typealias SiteNavigation = Operations.V1_bootstrap_show.Output.Ok.Body.JsonPayload.DataPayload.NavigationPayload
typealias SiteNavigationItem = SiteNavigation.ItemsPayloadPayload
typealias SearchResults = Operations.V1_search_global.Output.Ok.Body.JsonPayload.DataPayload
typealias PollCandidate = Components.Schemas.Candidate
typealias PollGroup = Components.Schemas.CandidateGroup
typealias Leaderboard = Operations.V1_polls_leaderboard.Output.Ok.Body.JsonPayload.DataPayload
typealias LeaderboardEntry = Leaderboard.RankingsPayload.AdditionalPropertiesPayloadPayload
typealias CompassConfig = Operations.V1_compass_config.Output.Ok.Body.JsonPayload.DataPayload
typealias CVDetail = Operations.V1_govtcvs_show.Output.Ok.Body.JsonPayload.DataPayload
typealias OfficialAccounts = Operations.V1_syofficial_index.Output.Ok.Body.JsonPayload.DataPayload
typealias OfficialAccount = OfficialAccounts.EntitiesPayloadPayload
typealias PlacesPage = Operations.V1_places_index.Output.Ok.Body.JsonPayload
typealias PlaceSummary = PlacesPage.DataPayloadPayload
typealias PlaceDetail = Operations.V1_places_show.Output.Ok.Body.JsonPayload.DataPayload
typealias PlaceCategory = Operations.V1_places_index.Input.Query.CategoryPayload
typealias PlaceSort = Operations.V1_places_index.Input.Query.SortPayload
typealias PrayerTimes = Operations.V1_prayerTimes_show.Output.Ok.Body.JsonPayload.DataPayload
typealias Weather = Operations.V1_weather_show.Output.Ok.Body.JsonPayload.DataPayload
typealias TodayEvents = Operations.V1_events_today.Output.Ok.Body.JsonPayload.DataPayload
typealias TodayEvent = TodayEvents.EventsPayloadPayload
typealias AbroadCountry = Operations.V1_abroad_countries_index.Output.Ok.Body.JsonPayload.DataPayloadPayload
typealias AbroadCountryDetail = Operations.V1_abroad_countries_show.Output.Ok.Body.JsonPayload.DataPayload
typealias AbroadResource = AbroadCountryDetail.ResourcesPayloadPayload
typealias SiteEntry = Operations.V1_sites_index.Output.Ok.Body.JsonPayload.DataPayloadPayload
typealias ContributorsPage = Operations.V1_contributors_index.Output.Ok.Body.JsonPayload
typealias Contributor = ContributorsPage.DataPayloadPayload
typealias ContributorDetail = Operations.V1_contributors_show.Output.Ok.Body.JsonPayload.DataPayload
typealias MovementPayload = Operations.V1_govtcvs_movements.Output.Ok.Body.JsonPayload.DataPayloadPayload

/// One appointment, move or departure. The spec offers two shapes (`anyOf`):
/// the full record and a slimmer one; this keeps what both carry, plus the
/// full record's labels when it has them.
struct Movement: Codable, Equatable, Sendable {
  var id: String
  var movementKind: String
  var eventDate: String?
  var eventPrecision: String?
  var decreeRef: String?
  var endReasonLabel: String?
  var roleTitleAr: String
  var tier: String
  var tierLabel: String?
  var isActing: Bool
  var institutionNameAr: String?
  var officialSlug: String
  var officialNameAr: String
  var officialPortraitUrl: String?

  init?(_ payload: MovementPayload) {
    if let full = payload.value1 {
      id = full.id
      movementKind = full.movementKind.rawValue
      eventDate = full.eventDate ?? full.date
      eventPrecision = full.eventPrecision ?? full.datePrecision
      decreeRef = full.decreeRef
      endReasonLabel = full.endReasonLabel
      roleTitleAr = full.roleTitleAr
      tier = full.tier
      tierLabel = full.tierLabel
      isActing = full.isActing
      institutionNameAr = full.institutionNameAr
      officialSlug = full.officialSlug
      officialNameAr = full.officialNameAr
      officialPortraitUrl = full.officialPortraitUrl
    } else if let slim = payload.value2 {
      id = slim.id
      movementKind = slim.movementKind.rawValue
      eventDate = slim.date
      eventPrecision = slim.datePrecision
      decreeRef = slim.decreeRef
      endReasonLabel = nil
      roleTitleAr = slim.roleTitleAr
      tier = slim.tier
      tierLabel = nil
      isActing = false
      institutionNameAr = slim.institutionNameAr
      officialSlug = slim.officialSlug
      officialNameAr = slim.officialNameAr
      officialPortraitUrl = slim.officialPortraitUrl
    } else {
      return nil
    }
  }
}

typealias TransitMapData = Operations.V1_transit_cities_mapData.Output.Ok.Body.JsonPayload.DataPayload
typealias HotelDetail = Operations.V1_hotels_show.Output.Ok.Body.JsonPayload.DataPayload
typealias HotelPin = Operations.V1_hotels_map.Output.Ok.Body.JsonPayload.FeaturesPayloadPayload
typealias PlacePin = Operations.V1_places_map.Output.Ok.Body.JsonPayload.FeaturesPayloadPayload
typealias NearbyPlace = Operations.V1_places_nearby.Output.Ok.Body.JsonPayload.DataPayloadPayload
typealias PlacePhotosPage = Operations.V1_places_photos.Output.Ok.Body.JsonPayload
typealias PlacePhoto = PlacePhotosPage.DataPayloadPayload
typealias Guide = Operations.V1_guides_index.Output.Ok.Body.JsonPayload.DataPayloadPayload
typealias Atlas = Operations.V1_atlas_index.Output.Ok.Body.JsonPayload.DataPayload
typealias AtlasEnvironment = Operations.V1_atlas_environment.Output.Ok.Body.JsonPayload.DataPayload
typealias Priorities = Operations.V1_priorities_index.Output.Ok.Body.JsonPayload.DataPayload
typealias Justice = Operations.V1_justice_index.Output.Ok.Body.JsonPayload.DataPayload
typealias FakeNewsStats = Operations.V1_fakenews_stats.Output.Ok.Body.JsonPayload.DataPayload

/// One page of the places list, filtered and sorted the way the web does.
struct PlacesQuery: Equatable, Sendable {
  var category: PlaceCategory?
  /// A governorate hub (`/mishwar/hama`): places whose pin falls in it.
  var governorate: SyrianGovernorate?
  /// One guide's places (`/mishwar?guide=7`), by user id.
  var guide: Int?
  var search = ""
  var sort: PlaceSort = .newest
  var page = 1
}

/// A poll with the categories and candidates people rank.
struct PollBoard: Codable, Equatable, Sendable {
  var poll: Components.Schemas.Poll
  var groups: [PollGroup]
  var candidates: [PollCandidate]
}

enum LeaderboardStatus: String, CaseIterable, Identifiable, Sendable {
  case active, former, all
  var id: String {
    rawValue
  }
}

/// A day's ranking: candidate ids per tier, best first within each tier.
struct Ballot: Equatable, Sendable {
  var tiers: [TierKey: [String]]
  var deviceID: String
}

/// A finished compass run, sent only when the person opts in to the statistics.
struct CompassRunSubmission: Equatable, Sendable {
  var version: QuizVersion
  var answers: AnswerMap
  var scores: [String: Double?]
  var align: [String: Double]
  var topFigure: String?
  var topScore: Double?
  var spectrum: String?
  var consistency: Double
  var answered: Int
}

struct SharedCompassRun: Equatable, Sendable {
  var version: QuizVersion
  var answers: AnswerMap
}

/// A refusal the server explained (already voted today, too many votes…).
struct ServerMessageError: LocalizedError, Equatable {
  let message: String
  init(_ message: String) {
    self.message = message
  }

  var errorDescription: String? {
    message
  }
}

/// Some `show` endpoints document `data` as nullable; a 200 without it is a bad response.
struct MissingDataError: Error {}

extension Encodable {
  /// The same JSON as another generated type: the spec declares one record
  /// inline in two endpoints (a list item and its detail), which the
  /// generator turns into two Swift types with the same fields.
  func converted<Other: Decodable>(to type: Other.Type = Other.self) throws -> Other {
    try JSONDecoder().decode(Other.self, from: JSONEncoder().encode(self))
  }
}

extension Optional {
  func orThrow() throws -> Wrapped {
    guard let self else { throw MissingDataError() }
    return self
  }
}
