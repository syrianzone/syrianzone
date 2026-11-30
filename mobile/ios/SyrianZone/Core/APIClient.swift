import ComposableArchitecture
import Foundation
import OpenAPIRuntime
import OpenAPIURLSession

// MARK: - Client

/// The Syrian Zone public API (`https://syrian.zone/api/v1`).
///
/// The request/response types come from `docs/reference/openapi.json` via
/// swift-openapi-generator (`scripts/generate.sh` → `SyrianZone/Generated`).
/// This dependency is the seam features talk to: one closure per endpoint, so
/// tests override exactly the calls a feature makes.
@DependencyClient
struct APIClient: Sendable {
  var promises: @Sendable () async throws -> PromisesIndex
  var promise: @Sendable (_ number: Int) async throws -> PromiseDetail
  var phonebook: @Sendable () async throws -> Phonebook
  var crossings: @Sendable () async throws -> [Crossing]
  var govApps: @Sendable () async throws -> [GovApp]
  var govApp: @Sendable (_ id: String) async throws -> GovAppDetail
  var wildlife: @Sendable () async throws -> WildlifeIndex
  var species: @Sendable (_ slug: String) async throws -> SpeciesDetail
  var ministries: @Sendable () async throws -> MinistriesIndex
  var ministry: @Sendable (_ slug: String) async throws -> MinistryDetail
  var governorates: @Sendable () async throws -> GovernoratesIndex
  var governorate: @Sendable (_ id: String) async throws -> GovernorateDetail
  var houseMembers: @Sendable () async throws -> [HouseMember]
  var transitCities: @Sendable () async throws -> [TransitCity]
  var transitRoutes: @Sendable (_ cityID: String) async throws -> [TransitRoute]
  var navigation: @Sendable () async throws -> SiteNavigation
  var search: @Sendable (_ query: String) async throws -> SearchResults
  var poll: @Sendable (_ slug: String) async throws -> PollBoard
  var leaderboard: @Sendable (_ slug: String, _ status: LeaderboardStatus) async throws -> Leaderboard
  /// Throws `ServerMessageError` with the server's reason when a ballot is refused.
  var submitBallot: @Sendable (_ slug: String, _ ballot: Ballot) async throws -> Void
  var compassConfig: @Sendable () async throws -> CompassConfig
  /// Returns the token that withdraws this run from the statistics.
  var submitCompassStats: @Sendable (_ run: CompassRunSubmission) async throws -> String
  var removeCompassStats: @Sendable (_ token: String) async throws -> Void
  /// Returns the share id (`https://syrian.zone/compass/s/<id>`).
  var shareCompass: @Sendable (_ version: QuizVersion, _ answers: AnswerMap) async throws -> String
  var compassShare: @Sendable (_ id: String) async throws -> SharedCompassRun
  var officials: @Sendable () async throws -> CVDirectory
  var official: @Sendable (_ slug: String) async throws -> CVDetail
  var officialAccounts: @Sendable () async throws -> OfficialAccounts
  var places: @Sendable (_ query: PlacesQuery) async throws -> PlacesPage
  var place: @Sendable (_ id: Int) async throws -> PlaceDetail
  var prayerTimes: @Sendable (_ governorate: SyrianGovernorate, _ method: Int) async throws -> PrayerTimes
  var weather: @Sendable (_ governorate: SyrianGovernorate) async throws -> Weather
  /// Today's and upcoming events in a governorate, or in all of them for nil.
  var events: @Sendable (_ governorate: SyrianGovernorate?) async throws -> TodayEvents
}

extension DependencyValues {
  var apiClient: APIClient {
    get { self[APIClient.self] }
    set { self[APIClient.self] = newValue }
  }
}

// MARK: - Live

extension APIClient: DependencyKey {
  static let liveValue: APIClient = {
    let client = Client(
      serverURL: URL(string: "https://syrian.zone/api")!,
      configuration: Configuration(dateTranscoder: LenientDateTranscoder()),
      transport: URLSessionTransport(configuration: .init(session: session))
    )
    return APIClient(
      promises: {
        try await client.v1_promises_index().ok.body.json.data
      },
      promise: { number in
        try await client.v1_promises_show(path: .init(number: number)).ok.body.json.data
      },
      phonebook: {
        try await client.v1_phonebook_index().ok.body.json.data
      },
      crossings: {
        try await client.v1_crossings_index().ok.body.json.data
      },
      govApps: {
        try await client.v1_govapps_index().ok.body.json.data
      },
      govApp: { id in
        try await client.v1_govapps_show(path: .init(id: id)).ok.body.json.data
      },
      wildlife: {
        try await client.v1_wildlife_index().ok.body.json.data
      },
      species: { slug in
        try await client.v1_wildlife_show(path: .init(slug: slug)).ok.body.json.data.orThrow()
      },
      ministries: {
        try await client.v1_ministries_index().ok.body.json.data
      },
      ministry: { slug in
        try await client.v1_ministries_show(path: .init(slug: slug)).ok.body.json.data.orThrow()
      },
      governorates: {
        try await client.v1_governorates_index().ok.body.json.data
      },
      governorate: { id in
        try await client.v1_governorates_show(path: .init(id: id)).ok.body.json.data.orThrow()
      },
      houseMembers: {
        try await client.v1_house_members_index().ok.body.json.data
      },
      transitCities: {
        try await client.v1_transit_cities_index().ok.body.json.data
      },
      transitRoutes: { cityID in
        try await client.v1_transit_cities_routes_index(path: .init(id: cityID)).ok.body.json.data
      },
      navigation: {
        try await client.v1_bootstrap_show().ok.body.json.data.navigation
      },
      search: { query in
        try await client.v1_search_global(query: .init(q: query)).ok.body.json.data
      },
      poll: { slug in
        let body = try await client.v1_polls_show(path: .init(idOrSlug: slug)).ok.body.json
        return PollBoard(
          poll: body.data,
          groups: body.included?.groups ?? [],
          candidates: body.included?.candidates ?? []
        )
      },
      leaderboard: { slug, status in
        try await client.v1_polls_leaderboard(path: .init(slug: slug), query: .init(status: .init(rawValue: status.rawValue))).ok.body.json.data
      },
      submitBallot: { slug, ballot in
        // Each tier is a ranked list; empty tiers are left out, as on the web.
        let ranked: (TierKey) -> [(id: String, pos: Int)]? = { tier in
          let ids = ballot.tiers[tier] ?? []
          return ids.isEmpty ? nil : ids.enumerated().map { ($0.element, $0.offset) }
        }
        let output = try await client.v1_polls_ballots_store(
          path: .init(idOrSlug: slug),
          body: .json(.init(
            deviceId: ballot.deviceID,
            tiers: .init(
              s: ranked(.s)?.map { .init(candidateId: $0.id, pos: $0.pos) },
              a: ranked(.a)?.map { .init(candidateId: $0.id, pos: $0.pos) },
              b: ranked(.b)?.map { .init(candidateId: $0.id, pos: $0.pos) },
              c: ranked(.c)?.map { .init(candidateId: $0.id, pos: $0.pos) },
              d: ranked(.d)?.map { .init(candidateId: $0.id, pos: $0.pos) },
              f: ranked(.f)?.map { .init(candidateId: $0.id, pos: $0.pos) }
            )
          ))
        )
        switch output {
        case .ok: return
        case .conflict(let response): throw try ServerMessageError(response.body.json.message)
        case .unprocessableContent(let response): throw try ServerMessageError(response.body.json.message)
        case .tooManyRequests(let response):
          // Two documented 429s: the request throttle and the per-address daily limit.
          let body = try response.body.json
          throw ServerMessageError(body.value1?.message ?? body.value2?.message ?? "محاولات كثيرة. حاول لاحقاً.")
        case .notFound: throw ServerMessageError("الاستبيان غير موجود.")
        case .undocumented(let status, _): throw ServerMessageError("حدث خطأ في الخادم (\(status)).")
        }
      },
      compassConfig: {
        try await client.v1_compass_config().ok.body.json.data
      },
      submitCompassStats: { run in
        try await client.v1_compass_stats_store(body: .json(.init(
          version: .init(rawValue: run.version.rawValue)!,
          topFigure: run.topFigure,
          topScore: run.topScore,
          spectrum: run.spectrum,
          consistency: run.consistency,
          answered: run.answered,
          answers: .init(additionalProperties: run.answers),
          scores: .init(additionalProperties: run.scores),
          align: .init(additionalProperties: run.align)
        ))).ok.body.json.data.token
      },
      removeCompassStats: { token in
        _ = try await client.v1_compass_stats_destroy(query: .init(token: token)).ok
      },
      shareCompass: { version, answers in
        try await client.v1_compass_shares_store(body: .json(.init(
          version: .init(rawValue: version.rawValue)!,
          answers: .init(additionalProperties: answers)
        ))).ok.body.json.data.shareId
      },
      compassShare: { id in
        let data = try await client.v1_compass_shares_show(path: .init(shareId: id)).ok.body.json.data
        guard let version = QuizVersion(rawValue: data.version.rawValue) else { throw MissingDataError() }
        return SharedCompassRun(version: version, answers: data.answers.additionalProperties.mapValues { Int($0) })
      },
      officials: {
        try await CVDirectory(client.v1_govtcvs_index().ok.body.json)
      },
      official: { slug in
        try await client.v1_govtcvs_show(path: .init(slug: slug)).ok.body.json.data
      },
      officialAccounts: {
        try await client.v1_syofficial_index().ok.body.json.data
      },
      places: { query in
        try await client.v1_places_index(query: .init(
          category: query.category,
          q: Optional(query.search).nonEmpty,
          sort: query.sort,
          page: query.page
        )).ok.body.json
      },
      place: { id in
        try await client.v1_places_show(path: .init(id: id)).ok.body.json.data
      },
      prayerTimes: { governorate, method in
        try await client.v1_prayerTimes_show(query: .init(
          governorate: .init(rawValue: governorate.rawValue),
          method: .init(rawValue: method)
        )).ok.body.json.data
      },
      weather: { governorate in
        try await client.v1_weather_show(query: .init(governorate: governorate.rawValue)).ok.body.json.data
      },
      events: { governorate in
        guard let scope = Operations.V1_events_today.Input.Query.GovernoratePayload(rawValue: governorate?.rawValue ?? "all") else {
          throw MissingDataError()
        }
        return try await client.v1_events_today(query: .init(governorate: scope)).ok.body.json.data
      }
    )
  }()

  /// Responses go through a disk-backed `URLCache`, so a screen opened twice on
  /// a slow connection can be served from disk when the cache headers allow it.
  private static let session: URLSession = {
    let configuration = URLSessionConfiguration.default
    configuration.urlCache = URLCache(memoryCapacity: 16 << 20, diskCapacity: 128 << 20)
    configuration.waitsForConnectivity = true
    configuration.timeoutIntervalForResource = 60
    return URLSession(configuration: configuration)
  }()
}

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

/// One page of the places list, filtered and sorted the way the web does.
struct PlacesQuery: Equatable, Sendable {
  var category: PlaceCategory?
  var search = ""
  var sort: PlaceSort = .newest
  var page = 1
}

/// A poll with the categories and candidates people rank.
struct PollBoard: Equatable, Sendable {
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

extension Optional {
  fileprivate func orThrow() throws -> Wrapped {
    guard let self else { throw MissingDataError() }
    return self
  }
}
