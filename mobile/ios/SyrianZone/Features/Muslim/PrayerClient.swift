import ComposableArchitecture
import Foundation
import OpenAPIRuntime
import OpenAPIURLSession

/// Today's prayer times at a point, for someone who asks for the times where
/// they stand. `APIClient.prayerTimes` answers for a governorate's centre.
@DependencyClient
struct PrayerClient: Sendable {
  var timings: @Sendable (_ latitude: Double, _ longitude: Double, _ method: Int) async throws -> PrayerTimes
}

extension DependencyValues {
  var prayerClient: PrayerClient {
    get { self[PrayerClient.self] }
    set { self[PrayerClient.self] = newValue }
  }
}

extension PrayerClient: DependencyKey {
  static let liveValue: PrayerClient = {
    // A transport of its own that writes nothing to disk: `Client.site` keeps
    // answers in a disk cache by URL, and this URL carries the position.
    let client = Client(
      serverURL: URL(string: "https://syrian.zone/api")!,
      configuration: Configuration(dateTranscoder: LenientDateTranscoder()),
      transport: URLSessionTransport(configuration: .init(session: URLSession(configuration: .ephemeral)))
    )
    return PrayerClient(
      timings: { latitude, longitude, method in
        try await client.v1_prayerTimes_show(query: .init(
          latitude: latitude,
          longitude: longitude,
          method: .init(rawValue: method)
        )).ok.body.json.data
      }
    )
  }()
}
