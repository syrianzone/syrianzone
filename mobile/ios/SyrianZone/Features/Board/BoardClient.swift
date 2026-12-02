import ComposableArchitecture
import Foundation
import OpenAPIRuntime

typealias BoardAnswer = Operations.V1_answers_index.Output.Ok.Body.JsonPayload.DataPayloadPayload
typealias BoardFeed = Operations.V1_feed_show.Output.Ok.Body.JsonPayload.DataPayload
typealias BoardRecipe = Operations.V1_recipes_today.Output.Ok.Body.JsonPayload.DataPayload

// MARK: - Client

/// The reads only the board makes, and the two it makes with a setting the
/// shared client's call does not take (the guides' order, the nearby radius).
@DependencyClient
struct BoardClient: Sendable {
  var answers: @Sendable (_ limit: Int) async throws -> [BoardAnswer]
  var feed: @Sendable (_ source: String) async throws -> BoardFeed
  var recipe: @Sendable () async throws -> BoardRecipe
  var guides: @Sendable (_ sort: String) async throws -> [Guide]
  var nearby: @Sendable (_ latitude: Double, _ longitude: Double, _ radiusKm: Int) async throws -> [NearbyPlace]
  /// The board in the signed-in account; nil when it has none yet.
  var accountBoard: @Sendable () async throws -> BoardDocument?
  /// Sends the document to `account` once `delay` has passed, unless a newer
  /// one takes its place first (that call throws `CancellationError`). The
  /// send goes on when the caller stops waiting: the person left the board.
  var saveAccountBoard: @Sendable (_ document: BoardDocument, _ account: Int, _ delay: Duration) async throws -> Void
  /// Takes back a document still waiting to be sent, and returns when one on
  /// its way has landed: after it nothing waits and nothing is in flight.
  var settleSaves: @Sendable () async -> Void
}

extension DependencyValues {
  var boardClient: BoardClient {
    get { self[BoardClient.self] }
    set { self[BoardClient.self] = newValue }
  }
}

extension BoardClient: DependencyKey {
  static let liveValue = BoardClient(
    answers: { limit in
      try await Client.site.v1_answers_index(query: .init(limit: limit)).ok.body.json.data
    },
    feed: { source in
      // The server reads a fixed list of sources, never an address.
      guard let source = Operations.V1_feed_show.Input.Query.SourcePayload(rawValue: source) else { throw MissingDataError() }
      return try await Client.site.v1_feed_show(query: .init(source: source)).ok.body.json.data
    },
    recipe: {
      try await Client.site.v1_recipes_today().ok.body.json.data
    },
    guides: { sort in
      try await Client.site.v1_guides_index(query: .init(sort: .init(rawValue: sort))).ok.body.json.data
    },
    nearby: { latitude, longitude, radiusKm in
      try await Client.site.v1_places_nearby(query: .init(lat: latitude, lng: longitude, radiusKm: Double(radiusKm))).ok.body.json.data
    },
    // Both go through JSON into and out of the app's own document model, so
    // a widget's settings travel whole, the keys this build does not know
    // included (`BoardAccountTests`). The generated types name the
    // document's own fields, so a field the API spec lacks is not carried.
    accountBoard: {
      let session = AccountSession.shared
      try await session.renewIfNeeded()
      switch try await session.client.v1_board_show() {
      case .ok(let ok):
        // A document this build cannot read (a newer format) throws here,
        // and is then left alone: never adopted, never replaced.
        return try ok.body.json.data.document.map { try $0.converted(to: BoardDocument.self) }
      case .unauthorized: throw session.refused()
      default: throw AccountError.failed("تعذّر تحميل اللوحة.")
      }
    },
    saveAccountBoard: { document, account, delay in
      try await BoardClient.saver.run(after: delay) {
        // The document may have waited through a sign-out: it goes to its own account only.
        guard Shared(.account).wrappedValue?.id == account else { throw CancellationError() }
        let session = AccountSession.shared
        try await session.renewIfNeeded()
        switch try await session.client.v1_board_update(body: .json(.init(document: document.converted()))) {
        case .ok: return
        case .unauthorized: throw session.refused()
        case .unprocessableContent(let refusal): throw try AccountError.failed(refusal.body.json.message)
        default: throw AccountError.failed("تعذّر حفظ لوحتك على الخادم، محفوظة على هذا الجهاز")
        }
      }
    },
    settleSaves: {
      await BoardClient.saver.settle()
    }
  )

  private static let saver = BoardSaver()
}

// MARK: - Answers

/// A widget's answer from the server, as the offline cache keeps it.
enum BoardData: Codable, Equatable, Sendable {
  case weather(Weather)
  case prayer(PrayerTimes)
  case events(TodayEvents)
  case guides([Guide])
  case nearby([NearbyPlace])
  case transit([TransitCity])
  case answers([BoardAnswer])
  case feed(BoardFeed)
  case recipe(BoardRecipe)
}

extension BoardQuery {
  /// Where the answer is kept on the device. A day's answer is kept per day,
  /// so yesterday's never stands in for today's.
  var cacheKey: String {
    switch self {
    case .weather(let governorate): "board/weather/\(governorate.rawValue)"
    case .prayer(let governorate, let method, let day): "board/prayer/\(governorate.rawValue)/\(method)/\(day)"
    case .events(let governorate, let day): "board/events/\(governorate?.rawValue ?? "all")/\(day)"
    case .guides(let sort): "board/guides/\(sort)"
    case .nearby(let latitude, let longitude, let radiusKm): "board/nearby/\(latitude)/\(longitude)/\(radiusKm)"
    case .transit: "board/transit"
    case .answers(let limit): "board/answers/\(limit)"
    case .feed(let source): "board/feed/\(source)"
    case .recipe(let day): "board/recipe/\(day)"
    }
  }

  var policy: CachePolicy {
    switch self {
    case .answers, .feed: .live
    // The server's day changes three hours after Damascus's: a recipe read in
    // between is yesterday's, and must not be kept for the whole day.
    case .weather, .events, .guides, .nearby, .recipe: .hourly
    case .transit: .daily
    case .prayer: .weekly
    }
  }

  func fetch(_ api: APIClient, _ board: BoardClient) async throws -> BoardData {
    switch self {
    case .weather(let governorate): try await .weather(api.weather(governorate))
    case .prayer(let governorate, let method, _): try await .prayer(api.prayerTimes(governorate, method))
    case .events(let governorate, _): try await .events(api.events(governorate))
    case .guides(let sort): try await .guides(board.guides(sort))
    case .nearby(let latitude, let longitude, let radiusKm): try await .nearby(board.nearby(latitude, longitude, radiusKm))
    case .transit: try await .transit(api.transitCities())
    case .answers(let limit): try await .answers(board.answers(limit))
    case .feed(let source): try await .feed(board.feed(source))
    case .recipe: try await .recipe(board.recipe())
    }
  }
}
