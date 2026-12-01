import ComposableArchitecture
import Foundation
import OpenAPIRuntime

/// The tracker's calls beyond its two reads (`APIClient.promises` and `promise`).
@DependencyClient
struct PromisesClient: Sendable {
  /// Answers "will it be kept?" for this device and returns the new tally.
  /// A second answer replaces the first. Throws `ServerMessageError` with the
  /// server's reason when it refuses (voting closed, too many votes).
  /// A debug build sends nothing and returns nil, so testing never writes to
  /// production's counters.
  var vote: @Sendable (_ number: Int, _ believes: Bool, _ deviceID: String) async throws -> PromiseTally?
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
      let output = try await Client.site.v1_promises_vote(
        path: .init(number: number),
        body: .json(.init(believes: believes, deviceId: deviceID))
      )
      switch output {
      case .ok(let ok):
        let tally = try ok.body.json.data
        return PromiseTally(yes: tally.yes, no: tally.no)
      case .conflict(let response): throw try ServerMessageError(response.body.json.message)
      case .unprocessableContent(let response): throw try ServerMessageError(response.body.json.message)
      case .tooManyRequests(let response): throw try ServerMessageError(response.body.json.message)
      case .undocumented(let status, _): throw ServerMessageError("حدث خطأ في الخادم (\(status)).")
      }
    }
  )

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
