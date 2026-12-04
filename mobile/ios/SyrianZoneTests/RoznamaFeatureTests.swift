@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

/// The Roznama's loads, and its mirror of a choice to the account, as the
/// web's `saveAccountSettings` sends it.
@MainActor
@Suite(.serialized)
struct RoznamaFeatureTests {
  /// The account's settings as UserSettingsController keeps them: a PATCH
  /// reads them, spends a moment on the line, then writes them back with
  /// its keys merged in. A cancelled request never lands, as with URLSession.
  actor Server {
    private(set) var settings: [String: String] = [:]
    private(set) var mostAtOnce = 0
    private var atOnce = 0

    func patch(_ governorate: SyrianGovernorate, _ method: Int) async throws {
      atOnce += 1
      mostAtOnce = max(mostAtOnce, atOnce)
      defer { atOnce -= 1 }
      let read = settings
      try await Task.sleep(for: .milliseconds(50))
      settings = read.merging(["governorate": governorate.rawValue, "muslimMethod": String(method)]) { $1 }
    }

    /// The settings once a save has landed, or after a second without one.
    func landed() async -> [String: String] {
      for _ in 0..<20 where settings.isEmpty {
        try? await Task.sleep(for: .milliseconds(50))
      }
      return settings
    }
  }

  /// A Roznama for a guest or a signed-in person. Its saves go through the
  /// live client's queue to `save`. The weather and the events fail.
  func roznama(
    signedIn: Bool,
    save: @escaping @Sendable (SyrianGovernorate, Int) async throws -> Void = { _, _ in }
  ) -> TestStoreOf<RoznamaFeature> {
    PrayerFeatureTests.reset()
    let state = RoznamaFeature.State()
    state.$account.withLock { $0 = signedIn ? AccountUser(id: 1, name: "سارة", email: "sara@example.com") : nil }
    let store = TestStore(initialState: state) {
      RoznamaFeature()
    } withDependencies: {
      $0.date.now = PrayerFeatureTests.now
      $0.apiClient.prayerTimes = { governorate, method in PrayerFeatureTests.times(governorate, method) }
      $0.roznamaClient = .oneAtATime(save)
      $0.apiClient.weather = { _ in throw URLError(.notConnectedToInternet) }
      $0.apiClient.events = { _ in throw URLError(.notConnectedToInternet) }
    }
    store.exhaustivity = .off
    return store
  }

  @Test
  func aGuestsMethodStaysOnTheDevice() async {
    let server = Server()
    let store = roznama(signedIn: false, save: { try await server.patch($0, $1) })
    await store.send(.prayerMethodSelected(5))
    await store.receive(\.prayerLoaded)
    await store.finish()
    #expect(store.state.prayerMethod == 5)
    let settings = await server.settings
    #expect(settings.isEmpty)
  }

  /// Each save carries both choices, as the account shows them on the web.
  @Test
  func aSignedInMethodGoesToTheAccount() async {
    let server = Server()
    let store = roznama(signedIn: true, save: { try await server.patch($0, $1) })
    await store.send(.prayerMethodSelected(5))
    await store.receive(\.prayerLoaded)
    await store.finish()
    await store.skipReceivedActions(strict: false)
    let settings = await server.settings
    #expect(settings == ["governorate": "damascus", "muslimMethod": "5"])
    #expect(store.state.accountSaveError == nil)
    // Other suites start signed out.
    Shared(.account).withLock { $0 = nil }
  }

  /// Leaving the Roznama cancels its effects. A save on its way must still
  /// land, or the account keeps the old city and no error says so.
  @Test
  func aSaveLandsAfterThePersonLeaves() async {
    let server = Server()
    let store = roznama(signedIn: true, save: { try await server.patch($0, $1) })
    let screen = await store.send(.governorateSelected(.aleppo))
    // This cancels the effects and returns: it does not wait for them.
    await screen.cancel()
    let settings = await server.landed()
    #expect(settings == ["governorate": "aleppo", "muslimMethod": "3"])
    Shared(.account).withLock { $0 = nil }
  }

  /// A city, then a method while the city's save is on its way. Two saves
  /// at once would each write back what they read, and one choice would be
  /// lost.
  @Test
  func twoQuickChoicesBothReachTheAccount() async {
    let server = Server()
    let store = roznama(signedIn: true, save: { try await server.patch($0, $1) })
    await store.send(.governorateSelected(.aleppo))
    await store.send(.prayerMethodSelected(5))
    await store.finish()
    await store.skipReceivedActions(strict: false)
    let settings = await server.settings
    let mostAtOnce = await server.mostAtOnce
    #expect(settings == ["governorate": "aleppo", "muslimMethod": "5"])
    #expect(mostAtOnce == 1)
    #expect(store.state.accountSaveError == nil)
    Shared(.account).withLock { $0 = nil }
  }

  /// An older save that fails is not the last word when a newer one, which
  /// carries both choices, lands after it.
  @Test
  func aNewerSaveThatLandsClearsAnOlderOnesError() async {
    let store = roznama(signedIn: true, save: { _, method in
      try await Task.sleep(for: .milliseconds(50))
      if method == 3 {
        throw URLError(.timedOut)
      }
    })
    await store.send(.governorateSelected(.aleppo))
    await store.send(.prayerMethodSelected(5))
    await store.finish()
    await store.skipReceivedActions(strict: false)
    #expect(store.state.accountSaveError == nil)
    Shared(.account).withLock { $0 = nil }
  }

  @Test
  func aRefusedSaveSignsOutAndKeepsTheChoice() async {
    let store = roznama(signedIn: true, save: { _, _ in throw AccountError.signedOut })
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
