@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

private let now = Date(timeIntervalSince1970: 1_796_000_000)
private let user = AccountUser(id: 7, name: "سامي", email: "sami@example.com")
private let accountRun = CompassAccountRun(id: 3, version: .full, answers: ["auth_lib#0": 1], spectrum: nil, topScore: nil, createdAt: nil)

/// The compass keeps a finished run, shares it in the anonymous statistics
/// as the website does, and keeps it on the account when asked. The tests
/// share the runs on disk, so they run one at a time.
@MainActor
@Suite(.serialized)
struct CompassFeatureTests {
  /// The last statement of the short quiz, with nothing answered yet.
  static func lastStatement() -> CompassFeature.State {
    var state = CompassFeature.State()
    state.version = .short
    state.phase = .quiz
    state.index = state.items.count - 1
    return state
  }

  @Test
  func finishingTheQuizKeepsTheRunAndSharesItAnonymously() async {
    let store = TestStore(initialState: Self.lastStatement()) {
      CompassFeature()
    } withDependencies: {
      $0.date = .constant(now)
      $0.uuid = .incrementing
      $0.apiClient.submitCompassStats = { _ in "token" }
    }
    store.exhaustivity = .off

    await store.send(.answered(2))
    #expect(store.state.phase == .quiz)
    await store.send(.nextTapped)
    #expect(store.state.progress == nil)
    #expect(store.state.runs.first?.id == UUID(0))
    await store.receive(\.statsShared)
    #expect(store.state.runs.first?.statsToken == "token")
    #expect(store.state.statsBusy == false)
  }

  @Test
  func aRefusedSubmissionSaysWhyAndKeepsTheRunUnshared() async {
    let store = TestStore(initialState: Self.lastStatement()) {
      CompassFeature()
    } withDependencies: {
      $0.date = .constant(now)
      $0.uuid = .incrementing
      $0.apiClient.submitCompassStats = { _ in throw CompassClient.notSent }
    }
    store.exhaustivity = .off

    await store.send(.answered(-1))
    await store.send(.nextTapped)
    await store.receive(\.statsFailed)
    #expect(store.state.message == CompassClient.notSent.message)
    #expect(store.state.runs.first?.statsToken == nil)
  }

  @Test
  func aStatementNeedsAnAnswerBeforeTheNextOne() async {
    var state = CompassFeature.State()
    state.phase = .quiz
    let store = TestStore(initialState: state) {
      CompassFeature()
    }

    await store.send(.nextTapped)
  }

  @Test
  func savingOnTheAccountRemembersItsID() async {
    let run = CompassRun(id: UUID(1), version: .short, answers: ["auth_lib#0": 2], createdAt: now)
    var state = CompassFeature.State()
    state.$account.withLock { $0 = user }
    state.$runs.withLock { $0 = [run] }
    state.phase = .result(run)
    let saved = CompassAccountRun(id: 42, version: .short, answers: run.answers, spectrum: nil, topScore: nil, createdAt: now)
    let store = TestStore(initialState: state) {
      CompassFeature()
    } withDependencies: {
      $0.compassClient.saveRun = { _, consent in
        #expect(consent == false)
        return 42
      }
      $0.compassClient.accountRuns = { [saved] }
    }
    store.exhaustivity = .off

    await store.send(.saveToAccountTapped)
    await store.receive(\.savedToAccount)
    #expect(store.state.runs.first?.accountID == 42)
    #expect(store.state.runs.first?.accountOwner == user.id)
    #expect(store.state.runs[0].isSaved(on: user))
    #expect(!store.state.runs[0].isSaved(on: AccountUser(id: 8, name: "ريم", email: "reem@example.com")))
    #expect(store.state.phase == .result(store.state.runs[0]))
    await store.receive(\.accountRunsLoaded)
    #expect(store.state.accountRuns == [saved])
  }

  @Test
  func aRefusedTokenSignsTheCompassOut() async {
    var state = CompassFeature.State()
    state.$account.withLock { $0 = user }
    state.accountRuns = [CompassAccountRun(id: 3, version: .full, answers: [:], spectrum: nil, topScore: nil, createdAt: nil)]
    let store = TestStore(initialState: state) {
      CompassFeature()
    }
    store.exhaustivity = .off

    await store.send(.accountFailed(.signedOut))
    #expect(store.state.account == nil)
    #expect(store.state.accountRuns.isEmpty)
    #expect(store.state.message == AccountError.signedOut.errorDescription)
  }

  @Test
  func signingOutHidesTheAccountsResults() async {
    var state = CompassFeature.State()
    state.$account.withLock { $0 = nil }
    state.$pendingWithdrawals.withLock { $0 = [] }
    state.accountRuns = [accountRun]
    let store = TestStore(initialState: state) {
      CompassFeature()
    } withDependencies: {
      $0.apiClient.compassConfig = { throw URLError(.notConnectedToInternet) }
    }
    store.exhaustivity = .off

    await store.send(.accountRunSelected(accountRun.id))
    #expect(store.state.phase == .intro)
    await store.send(.task).finish()
    #expect(store.state.accountRuns.isEmpty)
    await store.send(.accountRunsLoaded([accountRun]))
    #expect(store.state.accountRuns.isEmpty)
  }

  @Test
  func anAccountResultMakesAShareLink() async {
    var state = CompassFeature.State()
    state.phase = .account(accountRun)
    let store = TestStore(initialState: state) {
      CompassFeature()
    } withDependencies: {
      $0.apiClient.shareCompass = { _, _ in "abc" }
    }
    store.exhaustivity = .off

    await store.send(.shareTapped)
    await store.receive(\.shareCreated)
    #expect(store.state.shareURL == Site.url("/compass/s/abc"))
  }

  @Test
  func anAnswerOnlyRecordsUntilNext() async {
    var state = CompassFeature.State()
    state.phase = .quiz
    let store = TestStore(initialState: state) {
      CompassFeature()
    }
    store.exhaustivity = .off
    let key = store.state.items[0].key

    await store.send(.answered(1))
    await store.send(.answered(-2))
    #expect(store.state.answers[key] == -2)
    #expect(store.state.index == 0)
    #expect(store.state.progress?.answers[key] == -2)
    await store.send(.nextTapped)
    #expect(store.state.index == 1)
  }

  @Test
  func outsideTheQuizAnswersDoNothing() async {
    var state = CompassFeature.State()
    state.answers = ["auth_lib#0": 2]
    let store = TestStore(initialState: state) {
      CompassFeature()
    }

    await store.send(.answered(2))
    await store.send(.nextTapped)
  }

  @Test
  func leavingDuringTheStatisticsSendKeepsTheToken() async {
    let store = TestStore(initialState: Self.lastStatement()) {
      CompassFeature()
    } withDependencies: {
      $0.date = .constant(now)
      $0.uuid = .incrementing
      $0.apiClient.submitCompassStats = { _ in
        try await Task.sleep(for: .milliseconds(100))
        return "late"
      }
    }
    store.exhaustivity = .off

    await store.send(.answered(2))
    let finishing = await store.send(.nextTapped)
    // The person leaves the screen before the server answers.
    await finishing.cancel()
    var waited = 0
    while store.state.runs.first?.statsToken == nil, waited < 100 {
      waited += 1
      try? await Task.sleep(for: .milliseconds(20))
    }
    #expect(store.state.runs.first?.statsToken == "late")
  }

  @Test
  func aSharedResultOpensOnlyOnce() async {
    let fetched = LockIsolated(0)
    let shared = SharedCompassRun(version: .short, answers: ["auth_lib#0": 2])
    let state = CompassFeature.State(sharedID: "abc")
    state.$account.withLock { $0 = nil }
    state.$pendingWithdrawals.withLock { $0 = [] }
    let store = TestStore(initialState: state) {
      CompassFeature()
    } withDependencies: {
      $0.apiClient.compassConfig = { throw URLError(.notConnectedToInternet) }
      $0.apiClient.compassShare = { _ in
        fetched.withValue { $0 += 1 }
        return shared
      }
    }
    store.exhaustivity = .off

    await store.send(.task)
    await store.receive(\.sharedLoaded)
    #expect(store.state.phase == .shared(shared))
    await store.send(.backToIntroTapped)
    // The screen comes back after the statistics or another tab.
    await store.send(.task).finish()
    #expect(store.state.phase == .intro)
    #expect(store.state.sharedID == nil)
    #expect(fetched.value == 1)
  }
}
