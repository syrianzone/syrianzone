@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

/// The compass keeps a finished run, shares it in the anonymous statistics
/// as the website does, and keeps it on the account when asked. The tests
/// share the runs on disk, so they run one at a time.
@MainActor
@Suite(.serialized)
struct CompassFeatureTests {
  nonisolated static let now = Date(timeIntervalSince1970: 1_796_000_000)
  nonisolated static let user = AccountUser(id: 7, name: "سامي", email: "sami@example.com")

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
      $0.date = .constant(Self.now)
      $0.uuid = .incrementing
      $0.apiClient.submitCompassStats = { _ in "token" }
    }
    store.exhaustivity = .off

    await store.send(.answered(2))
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
      $0.date = .constant(Self.now)
      $0.uuid = .incrementing
      $0.apiClient.submitCompassStats = { _ in throw CompassClient.notSent }
    }
    store.exhaustivity = .off

    await store.send(.answered(-1))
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
    let run = CompassRun(id: UUID(1), version: .short, answers: ["auth_lib#0": 2], createdAt: Self.now)
    var state = CompassFeature.State()
    state.$account.withLock { $0 = Self.user }
    state.$runs.withLock { $0 = [run] }
    state.phase = .result(run)
    let saved = CompassAccountRun(id: 42, version: .short, answers: run.answers, spectrum: nil, topScore: nil, createdAt: Self.now)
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
    #expect(store.state.phase == .result(store.state.runs[0]))
    await store.receive(\.accountRunsLoaded)
    #expect(store.state.accountRuns == [saved])
  }

  @Test
  func aRefusedTokenSignsTheCompassOut() async {
    var state = CompassFeature.State()
    state.$account.withLock { $0 = Self.user }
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
}
