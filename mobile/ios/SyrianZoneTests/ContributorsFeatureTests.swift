@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

struct ContributorsFeatureTests {
  @Test
  @MainActor
  func theBoardLoadsAndEachTabShowsItsOwnOrder() async {
    let store = TestStore(initialState: ContributorsFeature.State()) {
      ContributorsFeature()
    } withDependencies: {
      $0.date.now = Date(timeIntervalSince1970: 1_796_000_000)
      $0.contributorsClient.leaderboard = { ContributorsBoardTests.fixture }
    }
    store.exhaustivity = .off

    await store.send(.task)
    await store.receive(\.loaded)
    #expect(store.state.loading == .idle)
    #expect(store.state.period == .total)
    #expect(store.state.board.ranked(by: store.state.period).first?.username == "firasuke")

    await store.send(.binding(.set(\.period, .monthly)))
    #expect(store.state.board.ranked(by: store.state.period).first?.username == "Rami-Sabbagh")
  }

  @Test
  @MainActor
  func aFailedFirstLoadShowsTheRetryAndTheNextAppearanceAsksAgain() async {
    let store = TestStore(initialState: ContributorsFeature.State()) {
      ContributorsFeature()
    } withDependencies: {
      $0.date.now = Date(timeIntervalSince1970: 1_796_000_000)
      $0.contributorsClient.leaderboard = { throw URLError(.badServerResponse) }
    }
    store.exhaustivity = .off

    await store.send(.task)
    await store.receive(\.failed)
    #expect(store.state.loading == .failed)

    store.dependencies.contributorsClient.leaderboard = { ContributorsBoardTests.fixture }
    await store.send(.task)
    await store.receive(\.loaded)
    #expect(!store.state.board.isEmpty)
  }

  @Test
  @MainActor
  func aContributorPageFollowsTheRefreshedList() async {
    let store = TestStore(initialState: ContributorsFeature.State()) {
      ContributorsFeature()
    } withDependencies: {
      $0.date.now = Date(timeIntervalSince1970: 1_796_000_000)
      $0.contributorsClient.leaderboard = { ContributorsBoardTests.fixture }
    }
    store.exhaustivity = .off

    await store.send(.task)
    await store.receive(\.loaded)
    let leader = ContributorDetailFeature.State(username: "firasuke")
    let next = ContributorDetailFeature.State(username: "Rami-Sabbagh")
    #expect(leader.standing?.totalContributions == 13475)
    #expect(next.places[.total] == 2)

    // The next file drops the leader, so the second one moves up.
    store.dependencies.contributorsClient.leaderboard = {
      ContributorsBoardTests.fixture.filter { $0.username != "firasuke" }
    }
    await store.send(.refresh).finish()
    #expect(leader.standing == nil)
    #expect(next.places[.total] == 1)
  }

  @Test
  func aLoadCutShortByAWidthChangeLeavesNoSpinner() {
    var state = ContributorsFeature.State()
    state.loading = .loading
    guard case .contributors(let moved) = Route.State.contributors(state).abandoningInFlightWork() else {
      Issue.record("the list stays the list")
      return
    }
    #expect(moved.loading == .idle)
  }
}
