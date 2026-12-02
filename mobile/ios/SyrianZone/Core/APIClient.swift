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
  var abroadCountries: @Sendable () async throws -> [AbroadCountry]
  var abroadCountry: @Sendable (_ slug: String) async throws -> AbroadCountryDetail
  /// Resources that apply in every host country (`country=global`).
  var abroadGlobalResources: @Sendable () async throws -> [AbroadResource]
  var sites: @Sendable () async throws -> [SiteEntry]
  var site: @Sendable (_ slug: String) async throws -> SiteEntry
  var contributors: @Sendable (_ page: Int) async throws -> ContributorsPage
  var contributor: @Sendable (_ id: Int) async throws -> ContributorDetail
  var movements: @Sendable () async throws -> [Movement]
  var transitMap: @Sendable (_ cityID: String) async throws -> TransitMapData
  var hotel: @Sendable (_ id: Int) async throws -> HotelDetail
  var hotelPins: @Sendable () async throws -> [HotelPin]
  var placePins: @Sendable () async throws -> [PlacePin]
  var nearbyPlaces: @Sendable (_ latitude: Double, _ longitude: Double) async throws -> [NearbyPlace]
  var placePhotos: @Sendable (_ page: Int) async throws -> PlacePhotosPage
  var guides: @Sendable () async throws -> [Guide]
  var atlas: @Sendable () async throws -> Atlas
  var atlasEnvironment: @Sendable () async throws -> AtlasEnvironment
  var priorities: @Sendable () async throws -> Priorities
  var justice: @Sendable () async throws -> Justice
  /// How everyone answered each claim of هل تميّزها؟, and the scores.
  var fakeNewsStats: @Sendable () async throws -> FakeNewsStats
  /// Counts one answer in the public statistics. Debug builds don't send it,
  /// so testing never writes to production's counters.
  var recordFakeNewsAnswer: @Sendable (_ claimID: String, _ answer: Bool) async throws -> Void
  /// Counts one finished round (debug builds don't send it either).
  var recordFakeNewsResult: @Sendable (_ score: Int) async throws -> Void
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
    let client = Client.site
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
        guard CompassClient.sendsWrites else { throw CompassClient.notSent }
        return try await client.v1_compass_stats_store(body: .json(.init(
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
        guard CompassClient.sendsWrites else { throw CompassClient.notSent }
        return try await client.v1_compass_shares_store(body: .json(.init(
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
          governorate: query.governorate.flatMap { .init(rawValue: $0.rawValue) },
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
      },
      abroadCountries: {
        try await client.v1_abroad_countries_index().ok.body.json.data
      },
      abroadCountry: { slug in
        try await client.v1_abroad_countries_show(path: .init(slug: slug)).ok.body.json.data.orThrow()
      },
      abroadGlobalResources: {
        // The same record as a country page's resources, under another name.
        try await client.v1_abroad_resources_index(query: .init(country: "global")).ok.body.json.data.converted()
      },
      sites: {
        try await client.v1_sites_index().ok.body.json.data
      },
      site: { slug in
        try await client.v1_sites_show(path: .init(slug: slug)).ok.body.json.data.converted()
      },
      contributors: { page in
        try await client.v1_contributors_index(query: .init(page: page)).ok.body.json
      },
      contributor: { id in
        try await client.v1_contributors_show(path: .init(contributor: String(id))).ok.body.json.data
      },
      movements: {
        try await client.v1_govtcvs_movements().ok.body.json.data.compactMap(Movement.init)
      },
      transitMap: { cityID in
        try await client.v1_transit_cities_mapData(path: .init(id: cityID)).ok.body.json.data
      },
      hotel: { id in
        try await client.v1_hotels_show(path: .init(id: id)).ok.body.json.data
      },
      hotelPins: {
        try await client.v1_hotels_map().ok.body.json.features
      },
      placePins: {
        try await client.v1_places_map().ok.body.json.features
      },
      nearbyPlaces: { latitude, longitude in
        try await client.v1_places_nearby(query: .init(lat: latitude, lng: longitude)).ok.body.json.data
      },
      placePhotos: { page in
        try await client.v1_places_photos(query: .init(page: page)).ok.body.json
      },
      guides: {
        try await client.v1_guides_index().ok.body.json.data
      },
      atlas: {
        try await client.v1_atlas_index().ok.body.json.data
      },
      atlasEnvironment: {
        try await client.v1_atlas_environment().ok.body.json.data
      },
      priorities: {
        try await client.v1_priorities_index().ok.body.json.data
      },
      justice: {
        try await client.v1_justice_index().ok.body.json.data
      },
      fakeNewsStats: {
        try await client.v1_fakenews_stats().ok.body.json.data
      },
      recordFakeNewsAnswer: { claimID, answer in
        #if DEBUG
        _ = (claimID, answer)
        #else
        guard let id = Operations.V1_fakenews_answer.Input.Body.JsonPayload.ClaimIdPayload(rawValue: claimID) else { return }
        _ = try await client.v1_fakenews_answer(body: .json(.init(claimId: id, answer: answer))).ok
        #endif
      },
      recordFakeNewsResult: { score in
        #if DEBUG
        _ = score
        #else
        _ = try await client.v1_fakenews_result(body: .json(.init(score: score))).ok
        #endif
      }
    )
  }()
}

extension Client {
  /// The public API with no token. `APIClient` goes through it, and so does a
  /// feature with public endpoints of its own.
  static let site = Client(
    serverURL: URL(string: "https://syrian.zone/api")!,
    configuration: Configuration(dateTranscoder: LenientDateTranscoder()),
    transport: URLSessionTransport(configuration: .init(session: session))
  )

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
