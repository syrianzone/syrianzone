import ComposableArchitecture
import Foundation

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
  static let liveValue = PrayerClient(
    timings: { latitude, longitude, method in
      try await Client.site.v1_prayerTimes_show(query: .init(
        latitude: latitude,
        longitude: longitude,
        method: .init(rawValue: method)
      )).ok.body.json.data
    }
  )
}
