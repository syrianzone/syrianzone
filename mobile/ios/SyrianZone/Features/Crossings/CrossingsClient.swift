import ComposableArchitecture
import Foundation
import OpenAPIRuntime

/// Whose data the crossings are and its date: the `meta` of both answers.
typealias CrossingsSource = Operations.V1_crossings_show.Output.Ok.Body.JsonPayload.MetaPayload

/// The list with its source. It is also what the "crossings" cache holds.
struct CrossingsIndex: Codable, Equatable, Sendable {
  var data: [Crossing]
  var source: CrossingsSource?

  init(data: [Crossing], source: CrossingsSource?) {
    self.data = data
    self.source = source
  }

  /// The build before the crossing pages saved the bare list under the same
  /// key. That copy still reads, with no source, so the list and the Siri
  /// question work offline after an update.
  init(from decoder: any Decoder) throws {
    if let list = try? decoder.singleValueContainer().decode([Crossing].self) {
      self.init(data: list, source: nil)
      return
    }
    let container = try decoder.container(keyedBy: CodingKeys.self)
    try self.init(
      data: container.decode([Crossing].self, forKey: .data),
      source: container.decodeIfPresent(CrossingsSource.self, forKey: .source)
    )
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
      let list = try await Client.site.v1_crossings_index().ok.body.json
      // Its `meta` without the count: the shape one crossing's answer carries.
      let source = CrossingsSource(source: list.meta.source, sourceUrl: list.meta.sourceUrl, asOf: list.meta.asOf)
      return CrossingsIndex(data: list.data, source: source)
    },
    show: { slug in
      let page = try await Client.site.v1_crossings_show(path: .init(slug: slug)).ok.body.json
      return try CrossingPage(crossing: page.data.converted(), source: page.meta)
    }
  )
}
