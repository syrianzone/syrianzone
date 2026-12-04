@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

/// The Roznama's mirror of a choice to the account, as the web's
/// `saveAccountSettings` sends it.
@MainActor
@Suite(.serialized)
struct RoznamaFeatureTests {
  /// A Roznama whose saves land in `saved`, for a guest or a signed-in person.
  func roznama(
    signedIn: Bool,
    saved: LockIsolated<[String]>,
    save: @escaping @Sendable () async throws -> Void = {}
  ) -> TestStoreOf<RoznamaFeature> {
    PrayerFeatureTests.reset()
    let state = RoznamaFeature.State()
    state.$account.withLock { $0 = signedIn ? AccountUser(id: 1, name: "سارة", email: "sara@example.com") : nil }
    let store = TestStore(initialState: state) {
      RoznamaFeature()
    } withDependencies: {
      $0.date.now = PrayerFeatureTests.now
      $0.apiClient.prayerTimes = { governorate, method in PrayerFeatureTests.times(governorate, method) }
      $0.roznamaClient.saveSettings = { governorate, method in
        saved.withValue { $0.append("\(governorate?.rawValue ?? "-") \(method.map(String.init) ?? "-")") }
        try await save()
      }
    }
    store.exhaustivity = .off
    return store
  }

  @Test
  func aGuestsMethodStaysOnTheDevice() async {
    let saved = LockIsolated<[String]>([])
    let store = roznama(signedIn: false, saved: saved)
    await store.send(.prayerMethodSelected(5))
    await store.receive(\.prayerLoaded)
    #expect(store.state.prayerMethod == 5)
    #expect(saved.value.isEmpty)
  }

  @Test
  func aSignedInMethodGoesToTheAccount() async {
    let saved = LockIsolated<[String]>([])
    let store = roznama(signedIn: true, saved: saved)
    await store.send(.prayerMethodSelected(5))
    await store.receive(\.prayerLoaded)
    await store.finish()
    #expect(saved.value == ["- 5"])
    #expect(store.state.accountSaveError == nil)
    // Other suites start signed out.
    Shared(.account).withLock { $0 = nil }
  }

  @Test
  func aRefusedSaveSignsOutAndKeepsTheChoice() async {
    let saved = LockIsolated<[String]>([])
    let store = roznama(signedIn: true, saved: saved) { throw AccountError.signedOut }
    await store.send(.prayerMethodSelected(5))
    await store.receive(\.accountSaveFailed)
    #expect(store.state.account == nil)
    #expect(store.state.prayerMethod == 5)
    #expect(store.state.accountSaveError == AccountError.signedOut.errorDescription)
  }
}
