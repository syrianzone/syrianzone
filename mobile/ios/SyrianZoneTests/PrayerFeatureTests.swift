@testable import SyrianZone
import ComposableArchitecture
import CoreLocation
import Foundation
import Testing

/// The prayer page's reducer where it meets what other screens and requests
/// share with it: the governorate, the method, and a position fix on its way.
@MainActor
@Suite(.serialized)
struct PrayerFeatureTests {
  static let now = Date(timeIntervalSince1970: 1_796_000_000)

  nonisolated static func times(_ governorate: SyrianGovernorate, _ method: Int) -> PrayerTimes {
    PrayerTimes(
      governorate: governorate.rawValue,
      latitude: 33.5,
      longitude: 36.3,
      method: method,
      timings: .init(additionalProperties: PrayerScheduleTests.timings)
    )
  }

  /// The keys are shared by every test: each one starts from Damascus and
  /// the Muslim World League.
  static func reset() {
    Shared(.roznamaGovernorate).withLock { $0 = .damascus }
    Shared(.prayerMethod).withLock { $0 = 3 }
  }

  /// New York's times as the server answers them: for the date in Damascus,
  /// on New York's clock.
  nonisolated static func newYork() -> PrayerTimes {
    PrayerTimes(
      governorate: "custom",
      latitude: 40.7,
      longitude: -74,
      method: 3,
      timings: .init(additionalProperties: ["Fajr": "05:40", "Sunrise": "07:05", "Dhuhr": "11:50", "Asr": "14:15", "Maghrib": "16:30", "Isha": "18:00"]),
      timezone: "America/New_York"
    )
  }

  static func instant(_ text: String) throws -> Date {
    try #require(ISO8601DateFormatter().date(from: text))
  }

  /// A prayer page at `now`, on an API where only the `reachable`
  /// governorates answer and a point's request is answered by `point`.
  func page(
    reachable: Set<SyrianGovernorate> = Set(SyrianGovernorate.allCases),
    now: Date? = nil,
    point: @escaping @Sendable () async throws -> PrayerTimes = { throw URLError(.badURL) },
    locate: @escaping @Sendable (CLLocationAccuracy) async throws -> CLLocationCoordinate2D = { _ in throw LocationError.unavailable }
  ) -> TestStoreOf<PrayerFeature> {
    Self.reset()
    let store = TestStore(initialState: PrayerFeature.State()) {
      PrayerFeature()
    } withDependencies: {
      $0.date.now = now ?? Self.now
      $0.apiClient.prayerTimes = { governorate, method in
        guard reachable.contains(governorate) else { throw URLError(.timedOut) }
        return Self.times(governorate, method)
      }
      $0.prayerClient.timings = { _, _, _ in try await point() }
      $0.location.current = locate
    }
    store.exhaustivity = .off
    return store
  }

  @Test
  func goingBackAfterAFailedLoadLoadsTheFirstPlaceAgain() async {
    let store = page(reachable: [.damascus])
    await store.send(.tick)
    await store.receive(\.loaded)
    await store.send(.governorateSelected(.aleppo))
    await store.receive(\.failed)
    #expect(store.state.prayer == nil)

    await store.send(.governorateSelected(.damascus))
    await store.receive(\.loaded)
    #expect(store.state.prayer?.governorate == "damascus")
    #expect(store.state.loading == .idle)
  }

  @Test
  func aFixThatArrivesAfterAGovernorateWasPickedIsDropped() async {
    let (gate, open) = AsyncStream<Void>.makeStream()
    let store = page(locate: { _ in
      for await _ in gate {
        return CLLocationCoordinate2D(latitude: 52.52, longitude: 13.4)
      }
      throw CancellationError()
    })
    await store.send(.locateTapped)
    #expect(store.state.locating)
    await store.send(.governorateSelected(.homs))
    await store.receive(\.loaded)
    // The fix comes now, too late.
    open.yield()
    await store.finish()

    #expect(store.state.point == nil)
    #expect(!store.state.locating)
    #expect(store.state.governorate == .homs)
    #expect(store.state.prayer?.governorate == "homs")
  }

  @Test
  func theRoznamaLoadsAgainWhenAnotherScreenChangesTheGovernorateOrTheMethod() async {
    Self.reset()
    let asked = LockIsolated<[String]>([])
    let store = TestStore(initialState: RoznamaFeature.State()) {
      RoznamaFeature()
    } withDependencies: {
      $0.date.now = Self.now
      $0.apiClient.prayerTimes = { governorate, method in
        asked.withValue { $0.append("\(governorate.rawValue) \(method)") }
        return Self.times(governorate, method)
      }
      $0.apiClient.weather = { _ in throw URLError(.timedOut) }
      $0.apiClient.events = { _ in throw URLError(.timedOut) }
    }
    store.exhaustivity = .off

    await store.send(.task)
    await store.receive(\.prayerLoaded)
    // The prayer page, on another stack, picks Hasakah.
    Shared(.roznamaGovernorate).withLock { $0 = .hasakah }
    await store.send(.dayCheck)
    await store.receive(\.prayerLoaded)
    #expect(store.state.prayer?.governorate == "hasakah")
    // Then another method.
    Shared(.prayerMethod).withLock { $0 = 5 }
    await store.send(.dayCheck)
    await store.receive(\.prayerLoaded)
    #expect(store.state.prayer?.method == 5)
    // Nothing changed since: nothing is asked again.
    await store.send(.dayCheck)
    await store.finish()
    #expect(asked.value == ["damascus 3", "hasakah 3", "hasakah 5"])
  }

  @Test
  func aPointBehindDamascusKeepsItsTimesOnTheDateTheServerAnsweredFor() async throws {
    // 01:30 on 3 December in Damascus is 17:30 on the 2nd in New York.
    let store = try page(now: Self.instant("2026-12-02T22:30:00Z"), point: { Self.newYork() })
    let fajr = try Self.instant("2026-12-03T10:40:00Z")
    let isha = try Self.instant("2026-12-02T23:00:00Z")
    await store.send(.located(latitude: 40.71, longitude: -74.01))
    await store.receive(\.loaded)
    await store.send(.tick)

    // The server answered for the 3rd, so that is where its times go.
    #expect(store.state.loaded?.day == "2026-12-03")
    #expect(store.state.moments.first?.date == fajr)
    // This evening's prayers are the same times a day earlier.
    #expect(store.state.active?.key == "Maghrib")
    #expect(store.state.next?.key == "Isha")
    #expect(store.state.next?.date == isha)
  }

  @Test
  func aFailedRefreshDoesNotHoldUpTheNextDaysTimes() async throws {
    let online = LockIsolated(true)
    let asks = LockIsolated(0)
    // 13:00 on 2 December in Damascus.
    let store = try page(now: Self.instant("2026-12-02T10:00:00Z"), point: {
      asks.withValue { $0 += 1 }
      guard online.value else { throw URLError(.notConnectedToInternet) }
      return Self.newYork()
    })
    await store.send(.located(latitude: 40.71, longitude: -74.01))
    await store.receive(\.loaded)

    online.setValue(false)
    await store.send(.retryTapped)
    await store.receive(\.failed)
    // The request that failed is not made again every second.
    await store.send(.tick)
    #expect(asks.value == 2)
    #expect(store.state.loading == .failed)

    // Midnight passes in Damascus, and the connection is back.
    online.setValue(true)
    store.dependencies.date.now = try Self.instant("2026-12-02T21:30:00Z")
    await store.send(.tick)
    await store.receive(\.loaded)
    #expect(asks.value == 3)
    #expect(store.state.loaded?.day == "2026-12-03")
    #expect(store.state.loading == .idle)
  }
}
