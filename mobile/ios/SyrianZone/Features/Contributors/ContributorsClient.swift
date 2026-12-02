import ComposableArchitecture
import Foundation

@DependencyClient
struct ContributorsClient: Sendable {
  var leaderboard: @Sendable () async throws -> [ContributorStanding]
}

extension DependencyValues {
  var contributorsClient: ContributorsClient {
    get { self[ContributorsClient.self] }
    set { self[ContributorsClient.self] = newValue }
  }
}

extension ContributorsClient: DependencyKey {
  /// NOTE: This file is not an API operation. The website ranks it, and the
  /// API's contributors table has totals only, from an import of December 2025.
  static let liveValue = ContributorsClient(
    leaderboard: {
      let (data, response) = try await URLSession.shared.data(from: Site.baseURL.appending(path: "contributors.json"))
      guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
      return try ContributorStanding.decodeBoard(data)
    }
  )
}
