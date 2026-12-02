import ComposableArchitecture
import Foundation
import OpenAPIRuntime

typealias PromiseReportKind = Operations.V1_promises_reports_store.Input.Body.JsonPayload.KindPayload

/// The server refused a report: its reason, and its errors by the field they
/// are about (`body`, `source_url`).
struct PromiseReportRefusal: Error, Equatable {
  var message: String
  var fields: [String: String] = [:]
}

/// The tracker's calls beyond its two reads (`APIClient.promises` and `promise`).
@DependencyClient
struct PromisesClient: Sendable {
  /// Answers "will it be kept?" and returns the new tally. The vote is the
  /// account's when one is signed in, as on the website, and this device's
  /// otherwise.
  /// A second answer replaces the first. Throws `ServerMessageError` with the
  /// server's reason when it refuses (voting closed, too many votes).
  /// A debug build sends nothing and returns nil, so testing never writes to
  /// production's counters.
  var vote: @Sendable (_ number: Int, _ believes: Bool, _ deviceID: String) async throws -> PromiseTally?
  /// Sends an update (`progress`) or a correction (`error`) about a promise
  /// to the review queue, as the signed-in account, and returns the server's
  /// thanks. Throws `PromiseReportRefusal` when the server refuses it.
  var report: @Sendable (_ number: Int, _ kind: PromiseReportKind, _ text: String, _ sourceURL: String?) async throws -> String
}

extension DependencyValues {
  var promisesClient: PromisesClient {
    get { self[PromisesClient.self] }
    set { self[PromisesClient.self] = newValue }
  }
}

extension PromisesClient: DependencyKey {
  static let liveValue = PromisesClient(
    vote: { number, believes, deviceID in
      guard sendsVotes else { return nil }
      // Through the account's client: a signed-in vote carries the token, so
      // the server counts the account and the website's vote is the same
      // vote. Signed out it carries none and the server counts the device.
      // A renewal the server refuses throws `AccountError.signedOut`: the
      // vote stops there, because sent without the token it would count as
      // a guest's beside the account's.
      let account = AccountSession.shared
      try await account.renewIfNeeded()
      let output = try await account.client.v1_promises_vote(
        path: .init(number: number),
        body: .json(.init(believes: believes, deviceId: deviceID))
      )
      switch output {
      case .ok(let ok):
        let tally = try ok.body.json.data
        return PromiseTally(yes: tally.yes, no: tally.no)
      case .conflict(let response): throw try ServerMessageError(PromiseText.arabic(response.body.json.message, or: voteRefused))
      case .unprocessableContent(let response): throw try ServerMessageError(PromiseText.arabic(response.body.json.message, or: voteRefused))
      case .tooManyRequests(let response): throw try ServerMessageError(PromiseText.arabic(response.body.json.message, or: tooMany))
      case .undocumented(let status, _): throw ServerMessageError("حدث خطأ في الخادم (\(status)).")
      }
    },
    report: { number, kind, text, sourceURL in
      let account = AccountSession.shared
      try await account.renewIfNeeded()
      let output = try await account.client.v1_promises_reports_store(
        path: .init(number: number),
        body: .json(.init(kind: kind, body: text, sourceUrl: sourceURL))
      )
      switch output {
      case .created(let created):
        return try created.body.json.meta?.message ?? "شكراً لك"
      case .unauthorized:
        throw account.refused()
      case .unprocessableContent(let response):
        let refusal = try response.body.json
        // A 422 from `abort(422, ...)` names no fields (`errors` is optional).
        throw PromiseReportRefusal(message: refusal.message, fields: refusal.errors?.additionalProperties.compactMapValues(\.first) ?? [:])
      case .forbidden(let response):
        throw try PromiseReportRefusal(message: PromiseText.arabic(response.body.json.message, or: "لا يمكن الإرسال من حسابك الآن."))
      case .notFound(let response):
        throw try PromiseReportRefusal(message: PromiseText.arabic(response.body.json.message, or: "هذا الوعد لم يعد منشوراً."))
      case .tooManyRequests(let response):
        throw try PromiseReportRefusal(message: PromiseText.arabic(response.body.json.message, or: tooMany))
      case .undocumented(let status, _): throw PromiseReportRefusal(message: "حدث خطأ في الخادم (\(status)).")
      }
    }
  )

  private static let voteRefused = "تعذّر تسجيل رأيك."
  private static let tooMany = "محاولات كثيرة. حاول لاحقاً."

  /// A flag read when the app runs, not an `#if` around the request: a debug
  /// build (the only kind CI makes) still compiles the request it never sends.
  private static let sendsVotes: Bool = {
    #if DEBUG
    false
    #else
    true
    #endif
  }()
}

extension PromiseSummary: PromiseRecord {
  var sectorOption: PromiseOption? {
    sector.map { PromiseOption(id: $0.id, label: $0.label) }
  }

  var institutionOption: PromiseOption? {
    institution.map { PromiseOption(id: $0.id, label: $0.name) }
  }

  var speakerOptions: [PromiseOption] {
    [PromiseOption(id: speaker.id, label: speaker.name)] + coSpeakers.map { PromiseOption(id: $0.id, label: $0.name) }
  }
}
