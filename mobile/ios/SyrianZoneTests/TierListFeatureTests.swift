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

  /// Four ministers and one governor, the ministers' category the default.
  static func board() throws -> PollBoard {
    let json = """
    {
      "poll": {"id": "p", "slug": "best-ministers", "title": "Best Ministers", "timezone": "Europe/Amsterdam", "is_active": true},
      "groups": [
        {"id": "g-gov", "poll_id": "p", "name": "المحافظون", "key": "governor", "sort_order": 0, "is_default": false, "is_active": true},
        {"id": "g-min", "poll_id": "p", "name": "الحكومة", "key": "minister", "sort_order": 1, "is_default": true, "is_active": true}
      ],
      "candidates": [
        {"id": "c1", "poll_id": "p", "name": "أ", "category": "minister", "sort": 0, "status": "active", "candidate_group_id": "g-min"},
        {"id": "c2", "poll_id": "p", "name": "ب", "category": "minister", "sort": 1, "status": "active", "candidate_group_id": "g-min"},
        {"id": "c3", "poll_id": "p", "name": "ت", "category": "minister", "sort": 2, "status": "active", "candidate_group_id": "g-min"},
        {"id": "c4", "poll_id": "p", "name": "ث", "category": "minister", "sort": 3, "status": "active", "candidate_group_id": "g-min"},
        {"id": "c9", "poll_id": "p", "name": "ي", "category": "governor", "sort": 0, "status": "active", "candidate_group_id": "g-gov"}
      ]
    }
    """
    return try JSONDecoder().decode(PollBoard.self, from: Data(json.utf8))
  }

  /// A board screen whose ballot goes to `submit`.
  func screen(submit: @escaping @Sendable (String, Ballot) async throws -> Void = { _, _ in }) async throws -> TestStoreOf<TierListFeature> {
    Shared(.tierListVotedDay).withLock { $0 = "" }
    let store = TestStore(initialState: TierListFeature.State()) {
      TierListFeature()
    } withDependencies: {
      $0.date.now = Self.now
      $0.uuid = .incrementing
      $0.apiClient.submitBallot = submit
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
    #expect(store.state.bank.map(\.id) == ["c9"])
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
    #expect(refused.state.status == .failed("لقد صوّتت اليوم بالفعل."))

    let broken = try await screen { _, _ in throw URLError(.cannotParseResponse) }
    await broken.send(.place(candidateIDs: ["c1", "c2", "c3"], tier: .c))
    await broken.send(.submitTapped)
    await broken.receive(\.submitFailed)
    #expect(broken.state.status == .failed("حدث خطأ أو تم التصويت اليوم."))
    #expect(broken.state.votedDay.isEmpty)
  }
}
