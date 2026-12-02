import ComposableArchitecture
import Foundation

typealias CompassStatistics = Operations.V1_compass_stats_index.Output.Ok.Body.JsonPayload.DataPayload

/// A result kept on the signed-in account (`/compass/results`).
struct CompassAccountRun: Equatable, Identifiable, Sendable {
  var id: Int
  var version: QuizVersion
  var answers: AnswerMap
  var spectrum: String?
  var topScore: Double?
  var createdAt: Date?
}

/// The compass's calls beyond the ones in `APIClient`: the public
/// statistics, and the results a signed-in person keeps on the account.
@DependencyClient
struct CompassClient: Sendable {
  var statistics: @Sendable () async throws -> CompassStatistics
  var accountRuns: @Sendable () async throws -> [CompassAccountRun]
  /// Saves a run on the account and returns its id there.
  var saveRun: @Sendable (_ run: CompassRunSubmission, _ statsConsent: Bool) async throws -> Int
  var deleteAccountRun: @Sendable (_ id: Int) async throws -> Void
  var deleteAccountRuns: @Sendable () async throws -> Void
}

extension DependencyValues {
  var compassClient: CompassClient {
    get { self[CompassClient.self] }
    set { self[CompassClient.self] = newValue }
  }
}

extension CompassClient {
  /// Saving a run, sharing it in the statistics and making a share link
  /// write to production, and the last two change what the public sees. A
  /// debug build stops before each request and throws `notSent`. A flag read
  /// when the app runs, not an `#if` around the request: a debug build (the
  /// only kind CI makes) still compiles the request it never sends.
  static let sendsWrites: Bool = {
    #if DEBUG
    false
    #else
    true
    #endif
  }()

  static let notSent = ServerMessageError("نسخة التطوير لا ترسل النتائج إلى الخادم.")
}

extension CompassClient: DependencyKey {
  static let liveValue = CompassClient(
    statistics: {
      try await Client.site.v1_compass_stats_index().ok.body.json.data
    },
    accountRuns: {
      let account = AccountSession.shared
      try await account.renewIfNeeded()
      switch try await account.client.v1_compass_results_index() {
      case .ok(let ok):
        return try ok.body.json.data.compactMap { row in
          QuizVersion(rawValue: row.version.rawValue).map {
            CompassAccountRun(
              id: row.id,
              version: $0,
              answers: row.answers.additionalProperties.mapValues { Int($0) },
              spectrum: row.spectrum,
              topScore: row.topScore,
              createdAt: row.createdAt.flatMap(LenientDateTranscoder.parse)
            )
          }
        }
      case .unauthorized: throw account.refused()
      default: throw AccountError.failed("تعذّر جلب نتائجك المحفوظة.")
      }
    },
    saveRun: { run, statsConsent in
      guard sendsWrites else { throw notSent }
      let account = AccountSession.shared
      try await account.renewIfNeeded()
      let output = try await account.client.v1_compass_results_store(body: .json(.init(
        version: .init(rawValue: run.version.rawValue)!,
        topFigure: run.topFigure,
        topScore: run.topScore,
        spectrum: run.spectrum,
        consistency: run.consistency,
        answered: run.answered,
        statsConsent: statsConsent,
        answers: .init(additionalProperties: run.answers),
        scores: .init(additionalProperties: run.scores),
        align: .init(additionalProperties: run.align)
      )))
      switch output {
      case .created(let created): return try created.body.json.data.id
      case .unauthorized: throw account.refused()
      default: throw AccountError.failed("تعذّر الحفظ في الحساب، بقيت نتيجتك على هذا الجهاز.")
      }
    },
    deleteAccountRun: { id in
      let account = AccountSession.shared
      try await account.renewIfNeeded()
      switch try await account.client.v1_compass_results_destroy(path: .init(id: String(id))) {
      case .ok: return
      case .unauthorized: throw account.refused()
      default: throw AccountError.failed("تعذّر حذف النتيجة من حسابك.")
      }
    },
    deleteAccountRuns: {
      let account = AccountSession.shared
      try await account.renewIfNeeded()
      switch try await account.client.v1_compass_results_destroyAll() {
      case .ok: return
      case .unauthorized: throw account.refused()
      default: throw AccountError.failed("تعذّر حذف نتائجك المحفوظة.")
      }
    }
  )
}
