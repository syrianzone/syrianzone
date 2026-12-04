import ComposableArchitecture
import Foundation
import OpenAPIRuntime

/// A government app's page: its guide and up to four other apps, those of the
/// same publisher first (`meta.related`). It is also what the cache holds.
struct GovAppPage: Codable, Equatable, Sendable {
  var app: GovAppDetail
  var related: [GovApp]
}

@DependencyClient
struct GovAppsClient: Sendable {
  /// Nil when the app is withdrawn (404). The cache then keeps nil in place
  /// of the old guide, so its download links do not stay on screen.
  var page: @Sendable (_ id: String) async throws -> GovAppPage?
}

extension DependencyValues {
  var govAppsClient: GovAppsClient {
    get { self[GovAppsClient.self] }
    set { self[GovAppsClient.self] = newValue }
  }
}

extension GovAppsClient: DependencyKey {
  static let liveValue = GovAppsClient(
    page: { id in
      let output = try await Client.site.v1_govapps_show(path: .init(id: id))
      if case .notFound = output {
        return nil
      }
      let page = try output.ok.body.json
      return try GovAppPage(app: page.data, related: page.meta.related.converted())
    }
  )
}
