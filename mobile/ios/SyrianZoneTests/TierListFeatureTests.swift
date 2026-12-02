@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

/// The tier list's reducers: a load the screen cancelled, the board's moves,
/// and what a ballot sends.
@MainActor
@Suite(.serialized)
struct TierListFeatureTests {
  static let now = Date(timeIntervalSince1970: 1_796_000_000)

  /// Four ministers and three governors, the ministers' category the
  /// default. `archived` candidates and `closed` categories are turned off.
  nonisolated static func board(archived: Set<String> = [], closed: Set<String> = []) throws -> PollBoard {
    let roster = [("c1", "g-min"), ("c5", "g-gov"), ("c2", "g-min"), ("c9", "g-gov"), ("c3", "g-min"), ("c6", "g-gov"), ("c4", "g-min")]
    let candidates = roster.enumerated().map { index, entry in
      let category = entry.1 == "g-min" ? "minister" : "governor"
      let status = archived.contains(entry.0) ? "archived" : "active"
      return #"{"id": "\#(entry.0)", "poll_id": "p", "name": "مرشح \#(entry.0)", "category": "\#(category)", "sort": \#(index), "status": "\#(status)", "candidate_group_id": "\#(entry.1)"}"#
    }
    let json = """
    {
      "poll": {"id": "p", "slug": "best-ministers", "title": "Best Ministers", "timezone": "Europe/Amsterdam", "is_active": true},
      "groups": [
        {"id": "g-gov", "poll_id": "p", "name": "المحافظون", "key": "governor", "sort_order": 0, "is_default": false, "is_active": \(!closed.contains("g-gov"))},
        {"id": "g-min", "poll_id": "p", "name": "الحكومة", "key": "minister", "sort_order": 1, "is_default": true, "is_active": \(!closed.contains("g-min"))}
      ],
      "candidates": [\(candidates.joined(separator: ",\n"))]
    }
    """
    return try JSONDecoder().decode(PollBoard.self, from: Data(json.utf8))
  }

  /// Six current ministers, or three former ones.
  nonisolated static func leaderboard(_ status: LeaderboardStatus) throws -> Leaderboard {
    let ids = status == .former ? ["f1", "f2", "f3"] : ["m1", "m2", "m3", "m4", "m5", "m6"]
    let state = status == .former ? "archived" : "active"
    let rows = ids.enumerated().map { index, id in
      #"{"candidateId": "\#(id)", "name": "\#(id)", "status": "\#(state)", "votes": 10, "score": 100, "avg": 10, "rank": \#(index + 1)}"#
    }
    let json = """
    {
      "poll": {"id": "p", "slug": "best-ministers", "title": "Best Ministers", "timezone": "Europe/Amsterdam", "is_active": true},
      "status": "\(status.rawValue)",
      "generated_at": "2026-11-30T00:00:00+00:00",
      "groups": [{"id": "g-min", "name": "الحكومة", "key": "minister", "rankingKey": "ministers", "sortOrder": 1, "isDefault": true}],
      "rankings": {"ministers": [\(rows.joined(separator: ","))]},
      "history": {}
    }
    """
    return try JSONDecoder().decode(Leaderboard.self, from: Data(json.utf8))
  }

  /// A board screen whose ballot goes to `submit` and whose reloads read `poll`.
  func screen(
    submit: @escaping @Sendable (String, Ballot) async throws -> Void = { _, _ in },
    poll: @escaping @Sendable (String) async throws -> PollBoard = { _ in try TierListFeatureTests.board() }
  )
    async throws -> TestStoreOf<TierListFeature> {
    Shared(.tierListVotedDay).withLock { $0 = "" }
    let store = TestStore(initialState: TierListFeature.State()) {
      TierListFeature()
    } withDependencies: {
      $0.date.now = Self.now
      $0.uuid = .incrementing
      $0.apiClient.submitBallot = submit
      $0.apiClient.poll = poll
    }
    store.exhaustivity = .off
    try await store.send(.loaded(Self.board()))
    return store
  }

  @Test
  func aBoardLoadCancelledWhenTheScreenLeavesStartsAgainOnReturn() async {
    let left = LockIsolated(false)
    let store = TestStore(initialState: TierListFeature.State()) {
      TierListFeature()
    } withDependencies: {
      $0.date.now = Self.now
      $0.apiClient.poll = { _ in
        // The first request is still on its way when the screen goes away.
        if !left.value {
          try await Task.sleep(for: .seconds(60))
        }
        throw URLError(.timedOut)
      }
    }
    store.exhaustivity = .off
    let shown = await store.send(.task)
    await shown.cancel()
    left.setValue(true)
    await store.send(.task)
    await store.receive(\.failed)
    #expect(store.state.loading == .failed)
  }

  @Test
  func aLeaderboardLoadCancelledWhenTheScreenLeavesStartsAgainOnReturn() async {
    let left = LockIsolated(false)
    let store = TestStore(initialState: LeaderboardFeature.State()) {
      LeaderboardFeature()
    } withDependencies: {
      $0.date.now = Self.now
      $0.apiClient.leaderboard = { _, _ in
        if !left.value {
          try await Task.sleep(for: .seconds(60))
        }
        throw URLError(.timedOut)
      }
    }
    store.exhaustivity = .off
    let shown = await store.send(.task)
    await shown.cancel()
    left.setValue(true)
    await store.send(.task)
    await store.receive(\.failed)
    #expect(store.state.loading == .failed)
  }

  @Test
  func theDefaultCategoryOpensAndSwitchingStartsOver() async throws {
    let store = try await screen()
    #expect(store.state.selectedGroupID == "g-min")
    #expect(Set(store.state.bank.map(\.id)) == ["c1", "c2", "c3", "c4"])
    await store.send(.candidateTapped("c1"))
    await store.send(.place(candidateIDs: ["c2"], tier: .s))
    await store.send(.groupSelected("g-gov"))
    #expect(store.state.placements.isEmpty)
    #expect(store.state.selection.isEmpty)
    #expect(store.state.bank.map(\.id) == ["c9", "c5", "c6"])
  }

  @Test
  func picksMoveTogetherInBoardOrderAndADropOfOtherTextMovesNothing() async throws {
    let store = try await screen()
    await store.send(.place(candidateIDs: ["c1"], tier: .a))
    await store.send(.place(candidateIDs: ["c2"], tier: .s))
    // Picked as c1 then c2. They move as the board lists them: S before A.
    await store.send(.candidateTapped("c1"))
    await store.send(.candidateTapped("c2"))
    await store.send(.place(candidateIDs: store.state.selection, tier: .b))
    #expect(store.state.placements == [.b: ["c2", "c1"]])
    #expect(store.state.selection.isEmpty)
    await store.send(.candidateTapped("c3"))
    await store.send(.candidateTapped("c3"))
    #expect(store.state.selection.isEmpty)
    await store.send(.place(candidateIDs: ["c9", "https://example.com"], tier: .s))
    #expect(store.state.placements == [.b: ["c2", "c1"]])
    await store.send(.move(candidateID: "c1", by: -1))
    #expect(store.state.placements == [.b: ["c1", "c2"]])
    await store.send(.place(candidateIDs: ["c1"], tier: nil))
    #expect(store.state.placements == [.b: ["c2"]])
  }

  @Test
  func aBallotSendsEachTiersRanksAndMarksTheDay() async throws {
    let sent = LockIsolated<Ballot?>(nil)
    let store = try await screen { _, ballot in sent.setValue(ballot) }
    await store.send(.place(candidateIDs: ["c1", "c2"], tier: .s))
    await store.send(.submitTapped)
    #expect(store.state.isSubmitting == false)
    await store.send(.place(candidateIDs: ["c3"], tier: .f))
    await store.send(.submitTapped)
    await store.receive(\.submitted)
    #expect(sent.value?.tiers == store.state.placements)
    #expect(sent.value?.deviceID.isEmpty == false)
    #expect(store.state.status == .submitted)
    #expect(store.state.votedDay == "2026-11-30T00:00:00+01:00")
    #expect(store.state.canSubmit == false)
  }

  @Test
  func aRefusedBallotShowsTheServersReasonOrAGeneralOne() async throws {
    let refused = try await screen { _, _ in throw ServerMessageError("لقد صوّتت اليوم بالفعل.") }
    await refused.send(.place(candidateIDs: ["c1", "c2", "c3"], tier: .c))
    await refused.send(.submitTapped)
    await refused.receive(\.submitFailed)
    await refused.receive(\.loaded)
    #expect(refused.state.status == .failed("لقد صوّتت اليوم بالفعل."))

    let broken = try await screen { _, _ in throw URLError(.cannotParseResponse) }
    await broken.send(.place(candidateIDs: ["c1", "c2", "c3"], tier: .c))
    await broken.send(.submitTapped)
    await broken.receive(\.submitFailed)
    await broken.receive(\.loaded)
    #expect(broken.state.status == .failed("حدث خطأ أو تم التصويت اليوم."))
    #expect(broken.state.votedDay.isEmpty)
  }

  @Test
  func theBoardListsACategoryInTheWebsitesOrder() async throws {
    let store = try await screen()
    // Printed by the website's TierBoard shuffle in Node: it shuffles the
    // whole roster with the day's seed, then keeps the category. A shuffle
    // of the ministers alone gives c2, c1, c3, c4.
    #expect(store.state.candidates.map(\.id) == ["c3", "c2", "c1", "c4"])
    await store.send(.groupSelected("g-gov"))
    #expect(store.state.candidates.map(\.id) == ["c9", "c5", "c6"])
  }

  @Test
  func aNewBoardKeepsOnlyTheCardsTheScreenShows() async throws {
    let store = try await screen()
    await store.send(.place(candidateIDs: ["c1", "c2", "c3"], tier: .s))
    #expect(store.state.placements == [.s: ["c3", "c2", "c1"]])
    await store.send(.candidateTapped("c4"))
    try await store.send(.loaded(Self.board(archived: ["c1", "c4"])))
    #expect(store.state.placements == [.s: ["c3", "c2"]])
    #expect(store.state.selection.isEmpty)
    #expect(store.state.placedCount == 2)
    // The chosen category closed: the board opens another and keeps nothing.
    try await store.send(.loaded(Self.board(closed: ["g-min"])))
    #expect(store.state.selectedGroupID == "g-gov")
    #expect(store.state.placements.isEmpty)
  }

  @Test
  func aRefusedBallotBringsTheBoardUpToDate() async throws {
    let store = try await screen(
      submit: { _, _ in throw ServerMessageError("Ballot contains archived candidates.") },
      poll: { _ in try TierListFeatureTests.board(archived: ["c1"]) }
    )
    await store.send(.place(candidateIDs: ["c1", "c2", "c3"], tier: .s))
    await store.send(.submitTapped)
    await store.receive(\.submitFailed)
    await store.receive(\.loaded)
    #expect(store.state.placements == [.s: ["c3", "c2"]])
    #expect(store.state.status == .failed("Ballot contains archived candidates."))
    #expect(store.state.loading == .idle)
  }

  @Test
  func aSendCutShortByAWidthChangeFreesTheButton() async throws {
    let store = try await screen { _, _ in try await Task.sleep(for: .seconds(60)) }
    await store.send(.place(candidateIDs: ["c1", "c2", "c3"], tier: .s))
    let sending = await store.send(.submitTapped)
    #expect(store.state.isSubmitting)
    await sending.cancel()
    guard case .tierList(let moved) = Route.State.tierList(store.state).abandoningInFlightWork() else {
      Issue.record("The route changed its screen")
      return
    }
    #expect(moved.isSubmitting == false)
    #expect(moved.canSubmit)
  }

  @Test
  func aStatusLoadCutShortByAWidthChangeLoadsThatStatusOnReturn() async {
    let store = TestStore(initialState: LeaderboardFeature.State()) {
      LeaderboardFeature()
    } withDependencies: {
      $0.date.now = Self.now
      $0.apiClient.leaderboard = { _, status in
        if status == .former {
          try await Task.sleep(for: .seconds(60))
        }
        return try TierListFeatureTests.leaderboard(status)
      }
    }
    store.exhaustivity = .off
    await store.send(.task)
    await store.receive(\.loaded)
    let switching = await store.send(.statusChanged(.former))
    await switching.cancel()
    guard case .tierLeaderboard(let moved) = Route.State.tierLeaderboard(store.state).abandoningInFlightWork() else {
      Issue.record("The route changed its screen")
      return
    }
    #expect(moved.data == nil)
    #expect(moved.status == .former)
    let returned = TestStore(initialState: moved) {
      LeaderboardFeature()
    } withDependencies: {
      $0.date.now = Self.now
      $0.apiClient.leaderboard = { _, status in try TierListFeatureTests.leaderboard(status) }
    }
    returned.exhaustivity = .off
    await returned.send(.task)
    await returned.receive(\.loaded)
    #expect(returned.state.data?.status == "former")
  }

  @Test
  func aChartPickGoneAfterAStatusSwitchFallsBackToTheTopFive() async {
    let store = TestStore(initialState: LeaderboardFeature.State()) {
      LeaderboardFeature()
    } withDependencies: {
      $0.date.now = Self.now
      $0.apiClient.leaderboard = { _, status in try TierListFeatureTests.leaderboard(status) }
    }
    store.exhaustivity = .off
    await store.send(.task)
    await store.receive(\.loaded)
    #expect(store.state.chartRows.map(\.candidateId) == ["m1", "m2", "m3", "m4", "m5"])
    await store.send(.chartPickTapped("m6"))
    #expect(store.state.chartRows.map(\.candidateId) == ["m6"])
    #expect(store.state.chartShowsTopFive == false)
    await store.send(.statusChanged(.former))
    await store.receive(\.loaded)
    #expect(store.state.chartRows.map(\.candidateId) == ["f1", "f2", "f3"])
    #expect(store.state.chartShowsTopFive)
    // A new pick starts afresh: the old status's pick no longer counts.
    await store.send(.chartPickTapped("f2"))
    #expect(store.state.chartPicks == ["f2"])
  }
}
