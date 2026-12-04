@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

/// The Roznama's loads, and its mirror of a choice to the account, as the
/// web's `saveAccountSettings` sends it.
@MainActor
@Suite(.serialized)
struct RoznamaFeatureTests {
  /// A Roznama whose saves land in `saved`, for a guest or a signed-in
  /// person. The weather and the events fail.
  func roznama(
    signedIn: Bool,
    saved: LockIsolated<[String]> = LockIsolated([]),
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
      $0.apiClient.weather = { _ in throw URLError(.notConnectedToInternet) }
      $0.apiClient.events = { _ in throw URLError(.notConnectedToInternet) }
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

  /// The Ramadan link pushes over the Roznama, and that cancels the loads on
  /// their way. Coming back must ask again, or the spinners stay.
  @Test
  func aLoadCancelledByLeavingRunsAgainOnReturn() async {
    // Nothing answers before the person leaves. A request that the leaving
    // cancelled can still begin late, so the switch is a flag, not a count.
    let answering = LockIsolated(false)
    let store = roznama(signedIn: false)
    store.dependencies.apiClient.prayerTimes = { governorate, method in
      if !answering.value {
        try await Task.sleep(for: .seconds(3600))
      }
      return PrayerFeatureTests.times(governorate, method)
    }
    store.dependencies.apiClient.events = { _ in
      if !answering.value {
        try await Task.sleep(for: .seconds(3600))
      }
      throw URLError(.timedOut)
    }
    let screen = await store.send(.task)
    await screen.cancel()
    // `state` holds what effects sent only once they are received or skipped.
    await store.skipReceivedActions(strict: false)
    #expect(store.state.prayerLoading == .loading)
    #expect(store.state.eventsLoading == .loading)

    answering.setValue(true)
    await store.send(.task)
    await store.finish()
    await store.skipReceivedActions(strict: false)
    #expect(store.state.prayer != nil)
    #expect(store.state.prayerLoading == .idle)
    // A failure offers a retry. It is not a spinner.
    #expect(store.state.eventsLoading == .failed)
  }
}
