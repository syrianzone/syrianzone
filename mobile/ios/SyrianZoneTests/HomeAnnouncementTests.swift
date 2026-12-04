@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

/// The announcement on Home follows the admin's changes while Home stays on
/// screen, not only when it first appears.
@MainActor
struct HomeAnnouncementTests {
  nonisolated static func announcement(version: Int) -> SiteAnnouncement {
    SiteAnnouncement(
      enabled: true,
      title: "عنوان \(version)",
      description: "نص",
      buttonText: "افتح",
      dismissText: "لاحقاً",
      link: "https://syrian.zone",
      version: version
    )
  }

  /// Home's other requests, failing, so a test sees only what it checks.
  nonisolated static func failWidgets(_ dependencies: inout DependencyValues) {
    dependencies.apiClient.prayerTimes = { _, _ in throw URLError(.notConnectedToInternet) }
    dependencies.apiClient.weather = { _ in throw URLError(.notConnectedToInternet) }
    dependencies.homeClient.upcomingEvent = { _ in throw URLError(.notConnectedToInternet) }
    dependencies.homeClient.accountSettings = { throw URLError(.notConnectedToInternet) }
  }

  @Test
  func homeAsksAgainEveryTenMinutesWhileItStaysOnScreen() async {
    let clock = TestClock()
    let asked = LockIsolated(0)
    let store = TestStore(initialState: HomeFeature.State()) {
      HomeFeature()
    } withDependencies: {
      $0.continuousClock = clock
      $0.date = .constant(Date(timeIntervalSince1970: 1_796_000_000))
      Self.failWidgets(&$0)
      $0.announcementClient.current = {
        asked.withValue { $0 += 1 }
        return Self.announcement(version: asked.value)
      }
    }
    store.exhaustivity = .off

    let home = await store.send(.task)
    await store.receive(\.announcementLoaded)
    #expect(store.state.announcement?.version == 1)

    // An admin saves a new version. Home is still on screen ten minutes later.
    await clock.advance(by: .seconds(10 * 60))
    await store.receive(\.announcementLoaded)
    #expect(store.state.announcement?.version == 2)

    await home.cancel()
  }

  @Test
  func homeAsksAgainWhenTheAppComesBack() async {
    let asked = LockIsolated(0)
    let store = TestStore(initialState: HomeFeature.State()) {
      HomeFeature()
    } withDependencies: {
      $0.date = .constant(Date(timeIntervalSince1970: 1_796_000_000))
      Self.failWidgets(&$0)
      $0.announcementClient.current = {
        asked.withValue { $0 += 1 }
        return Self.announcement(version: asked.value)
      }
    }
    store.exhaustivity = .off

    await store.send(.becameActive)
    await store.receive(\.announcementLoaded)
    #expect(store.state.announcement?.version == 1)
    #expect(asked.value == 1)
  }
}
