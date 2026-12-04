@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

/// The card games' reducers: the computer's turns on the test clock, the
/// saved game, and two open copies of a screen (the Home stack and the
/// Sections stack can each hold one).
@MainActor
@Suite(.serialized)
struct CardGameFeatureTests {
  // MARK: - Tarneeb

  static func tarneebTable(seed: UInt32) -> Tarneeb.Table {
    var random = WebRandom(seed: seed)
    return Tarneeb.Table(using: &random)
  }

  /// A seeded table played to the end of its first round, every seat by the
  /// computer's habits.
  static func playedOut(seed: UInt32) throws -> Tarneeb.Table {
    var table = tarneebTable(seed: seed)
    while table.round.phase != .complete {
      let seat = try #require(table.round.turn)
      switch table.round.phase {
      case .bidding:
        if let value = Tarneeb.chooseBid(table.round, seat: seat) {
          try table.round.bid(value, by: seat)
        } else {
          try table.round.pass(by: seat)
        }
      case .trump:
        try table.round.chooseTrump(Tarneeb.bestTrump(table.round.hands[seat]).trump, by: seat)
      default:
        try table.round.play(#require(Tarneeb.choosePlay(table.round, seat: seat)), by: seat)
      }
    }
    return table
  }

  /// A tarneeb screen over what the device holds.
  func tarneeb(_ clock: TestClock<Duration> = TestClock()) -> TestStoreOf<TarneebFeature> {
    let store = TestStore(initialState: TarneebFeature.State()) {
      TarneebFeature()
    } withDependencies: {
      $0.continuousClock = clock
      $0.withRandomNumberGenerator = WithRandomNumberGenerator(WebRandom(seed: 1))
    }
    store.exhaustivity = .off
    return store
  }

  @Test
  func theTarneebComputerSeatsBidOnTheClockUntilThePlayersTurn() async {
    // The dealer is the player, so the seat on the left opens.
    let dealt = Self.tarneebTable(seed: 7)
    Shared(.tarneebTable).withLock { $0 = dealt }
    let clock = TestClock()
    let store = tarneeb(clock)

    await store.send(.task)
    #expect(store.state.table == dealt)
    for seat in 1...3 {
      #expect(store.state.table?.round.turn == seat)
      await clock.advance(by: TarneebFeature.thinking)
      await store.receive(\.computerTurn)
    }
    #expect(store.state.table?.round.auction.calls.count == 3)
    #expect(store.state.table?.round.turn == Tarneeb.human)
    #expect(store.state.saved == store.state.table)
  }

  @Test
  func aDamagedTarneebSaveDealsANewMatch() async {
    var damaged = Self.tarneebTable(seed: 7)
    damaged.round.hands[1].removeAll()
    Shared(.tarneebTable).withLock { $0 = damaged }
    let store = tarneeb()

    await store.send(.task).cancel()
    #expect(store.state.table != damaged)
    #expect(store.state.table?.isWhole == true)
    #expect(store.state.saved == store.state.table)
  }

  @Test
  func aTarneebMatchPlayedOnInAnotherCopyReplacesTheOneInMemory() async throws {
    let dealt = Self.tarneebTable(seed: 7)
    Shared(.tarneebTable).withLock { $0 = dealt }
    let store = tarneeb()
    await store.send(.task).cancel()

    // The other copy of the screen lets the first seat bid.
    let newer = try after(dealt) { try $0.playComputer() }
    Shared(.tarneebTable).withLock { $0 = newer }

    // Back on this copy: it shows that table, and its next computer turn is
    // played on it, not over it.
    await store.send(.task).cancel()
    #expect(store.state.table == newer)
    await store.send(.computerTurn).cancel()
    #expect(store.state.saved?.round.auction.calls.count == 2)
  }

  @Test
  func aFinishedTarneebMatchCountsOnce() async throws {
    var seed: UInt32 = 1
    var table = try Self.playedOut(seed: seed)
    while table.round.isRedeal {
      seed += 1
      table = try Self.playedOut(seed: seed)
    }
    // One more round ends the match: only one team scores.
    table.match.scores = [40, 40]
    let weScored = (table.round.score?[0] ?? 0) > 0
    Shared(.tarneebTable).withLock { $0 = table }
    let store = tarneeb()
    let before = store.state.scores.stats(TarneebFeature.slug)

    await store.send(.nextRoundTapped)
    #expect(store.state.table?.match.isOver == true)
    let counted = store.state.scores.stats(TarneebFeature.slug)
    #expect(counted.played == before.played + 1)
    #expect(counted.wins == before.wins + (weScored ? 1 : 0))
    #expect(counted.losses == before.losses + (weScored ? 0 : 1))

    // A second tap on the finished match counts nothing more.
    await store.send(.nextRoundTapped)
    #expect(store.state.scores.stats(TarneebFeature.slug).played == before.played + 1)
  }
}
