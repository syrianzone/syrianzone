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

  /// A prayer page on an API where only the `reachable` governorates answer.
  func page(
    reachable: Set<SyrianGovernorate> = Set(SyrianGovernorate.allCases),
    locate: @escaping @Sendable (CLLocationAccuracy) async throws -> CLLocationCoordinate2D = { _ in throw LocationError.unavailable }
  ) -> TestStoreOf<PrayerFeature> {
    Self.reset()
    let store = TestStore(initialState: PrayerFeature.State()) {
      PrayerFeature()
    } withDependencies: {
      $0.date.now = Self.now
      $0.apiClient.prayerTimes = { governorate, method in
        guard reachable.contains(governorate) else { throw URLError(.timedOut) }
        return Self.times(governorate, method)
      }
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
    let store = page { _ in
      for await _ in gate {
        return CLLocationCoordinate2D(latitude: 52.52, longitude: 13.4)
      }
      throw CancellationError()
    }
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
}
