import ComposableArchitecture
import Foundation
import OpenAPIRuntime

/// The list with its `meta`, which says whose data it is and its date.
typealias CrossingsIndex = Operations.V1_crossings_index.Output.Ok.Body.JsonPayload
typealias CrossingsSource = Operations.V1_crossings_show.Output.Ok.Body.JsonPayload.MetaPayload

extension CrossingsIndex {
  /// Its `meta` without the count: the shape one crossing's answer carries.
  var source: CrossingsSource {
    CrossingsSource(source: meta.source, sourceUrl: meta.sourceUrl, asOf: meta.asOf)
  }
}

/// One crossing as its own page loads it.
struct CrossingPage: Codable, Equatable, Sendable {
  var crossing: Crossing
  var source: CrossingsSource
}

@DependencyClient
struct CrossingsClient: Sendable {
  var index: @Sendable () async throws -> CrossingsIndex
  var show: @Sendable (_ slug: String) async throws -> CrossingPage
}

extension DependencyValues {
  var crossingsClient: CrossingsClient {
    get { self[CrossingsClient.self] }
    set { self[CrossingsClient.self] = newValue }
  }
}

extension CrossingsClient: DependencyKey {
  static let liveValue = CrossingsClient(
    index: {
      try await Client.site.v1_crossings_index().ok.body.json
    },
    show: { slug in
      let page = try await Client.site.v1_crossings_show(path: .init(slug: slug)).ok.body.json
      return try CrossingPage(crossing: page.data.converted(), source: page.meta)
    }
  )
}
