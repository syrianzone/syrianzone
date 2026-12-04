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

    let screen = await store.send(.task)
    #expect(store.state.table == dealt)
    for seat in 1...3 {
      #expect(store.state.table?.round.turn == seat)
      await clock.advance(by: TarneebFeature.thinking)
      await store.receive(\.computerTurn)
    }
    #expect(store.state.table?.round.auction.calls.count == 3)
    #expect(store.state.table?.round.turn == Tarneeb.human)
    #expect(store.state.saved == store.state.table)
    await screen.cancel()
  }

  @Test
  func aHiddenTarneebScreenPlaysNoComputerTurn() async {
    let dealt = Self.tarneebTable(seed: 7)
    Shared(.tarneebTable).withLock { $0 = dealt }
    let clock = TestClock()
    let store = tarneeb(clock)
    let screen = await store.send(.task)

    // A move starts the next seat's wait outside the screen's task. The
    // screen then hides (another tab shows): the wait ends with it.
    await store.send(.computerTurn)
    await screen.cancel()
    await clock.advance(by: TarneebFeature.thinking)
    await store.skipReceivedActions(strict: false)
    #expect(store.state.saved?.round.auction.calls.count == 1)

    // Shown again, the screen goes on with the computer's turns.
    let again = await store.send(.task)
    await clock.advance(by: TarneebFeature.thinking)
    await store.receive(\.computerTurn)
    #expect(store.state.saved?.round.auction.calls.count == 2)
    await again.cancel()
  }

  @Test
  func aTarneebTapThatChangesNothingLeavesTheComputersWaitRunning() async throws {
    let dealt = Self.tarneebTable(seed: 7)
    let card = try #require(dealt.round.hands[Tarneeb.human].first)
    Shared(.tarneebTable).withLock { $0 = dealt }
    let clock = TestClock()
    let store = tarneeb(clock)
    let screen = await store.send(.task)

    // The seat on the left bids 750 ms after the screen showed, not 750 ms
    // after the player's last tap on a card that cannot go.
    await clock.advance(by: .milliseconds(500))
    await store.send(.cardTapped(card))
    await clock.advance(by: .milliseconds(250))
    await store.receive(\.computerTurn)
    #expect(store.state.table?.round.auction.calls.count == 1)
    await screen.cancel()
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

  /// A played round that ends the match when it is scored: only one team
  /// scores, and both stand at 40 of 41.
  static func lastRound() throws -> Tarneeb.Table {
    var seed: UInt32 = 1
    var table = try playedOut(seed: seed)
    while table.round.isRedeal {
      seed += 1
      table = try playedOut(seed: seed)
    }
    table.match.scores = [40, 40]
    return table
  }

  @Test
  func aFinishedTarneebMatchCountsOnce() async throws {
    let table = try Self.lastRound()
    let weScored = (table.round.score?[0] ?? 0) > 0
    Shared(.tarneebTable).withLock { $0 = table }
    let store = tarneeb()
    let before = store.state.scores.stats(TarneebFeature.slug)

    await store.send(.nextRoundTapped)
    #expect(store.state.table?.match.isOver == true)
    #expect(store.state.won == weScored)
    let counted = store.state.scores.stats(TarneebFeature.slug)
    #expect(counted.played == before.played + 1)
    #expect(counted.wins == before.wins + (weScored ? 1 : 0))
    #expect(counted.losses == before.losses + (weScored ? 0 : 1))

    // A second tap on the finished match counts nothing more.
    await store.send(.nextRoundTapped)
    #expect(store.state.scores.stats(TarneebFeature.slug).played == before.played + 1)
  }

  @Test
  func aFinishedTarneebMatchOpensWithoutAWinOrLossHaptic() async throws {
    var finished = try Self.lastRound()
    var random = WebRandom(seed: 2)
    try finished.nextRound(hands: Trick.deal(using: &random))
    #expect(finished.match.isOver)
    Shared(.tarneebTable).withLock { $0 = finished }
    let store = tarneeb()

    await store.send(.task).cancel()
    #expect(store.state.table == finished)
    #expect(store.state.won == nil)
  }

  // MARK: - Trix

  /// A trix screen over what the device holds.
  func trix(_ clock: TestClock<Duration> = TestClock()) -> TestStoreOf<TrixFeature> {
    let store = TestStore(initialState: TrixFeature.State()) {
      TrixFeature()
    } withDependencies: {
      $0.continuousClock = clock
      $0.withRandomNumberGenerator = WithRandomNumberGenerator(WebRandom(seed: 1))
    }
    store.exhaustivity = .off
    return store
  }

  @Test
  func theTrixComputerKingNamesItsContractAndPlaysOnTheClock() async {
    // The seven of hearts goes to the opposite seat, so it is the first king.
    var random = WebRandom(seed: 1)
    let dealt = Trix.Table(using: &random)
    #expect(dealt.game.king == 2)
    Shared(.trixTable).withLock { $0 = dealt }
    let clock = TestClock()
    let store = trix(clock)

    let screen = await store.send(.task)
    await clock.advance(by: TrixFeature.thinking)
    await store.receive(\.computerTurn)
    #expect(store.state.table?.game.deal != nil)
    #expect(store.state.table?.game.hands == nil)
    // The king leads, then the seat on its left, then it is the player's turn.
    for _ in 1...2 {
      await clock.advance(by: TrixFeature.thinking)
      await store.receive(\.computerTurn)
    }
    #expect(store.state.table?.game.deal?.turn == Trix.human)
    #expect(store.state.saved == store.state.table)
    await screen.cancel()
  }

  @Test
  func aTrixTapThatChangesNothingLeavesTheComputersWaitRunning() async throws {
    // The opposite seat is the first king, and the player sees the dealt hand.
    var random = WebRandom(seed: 1)
    let dealt = Trix.Table(using: &random)
    let card = try #require(dealt.hand.first)
    Shared(.trixTable).withLock { $0 = dealt }
    let clock = TestClock()
    let store = trix(clock)
    let screen = await store.send(.task)

    // The king names its contract 700 ms after the screen showed, not
    // 700 ms after the player's last tap on a card that cannot go.
    await clock.advance(by: .milliseconds(500))
    await store.send(.cardTapped(card))
    await clock.advance(by: .milliseconds(200))
    await store.receive(\.computerTurn)
    #expect(store.state.table?.game.deal != nil)
    await screen.cancel()
  }

  @Test
  func aHiddenTrixScreenPlaysNoComputerTurn() async {
    var random = WebRandom(seed: 1)
    let dealt = Trix.Table(using: &random)
    Shared(.trixTable).withLock { $0 = dealt }
    let clock = TestClock()
    let store = trix(clock)
    let screen = await store.send(.task)

    // The king's move starts the next seat's wait outside the screen's
    // task. The screen then hides (another tab shows): the wait ends with it.
    await store.send(.computerTurn)
    let named = store.state.table
    #expect(named?.game.deal != nil)
    await screen.cancel()
    await clock.advance(by: TrixFeature.thinking)
    await store.skipReceivedActions(strict: false)
    #expect(store.state.saved == named)

    // Shown again, the screen goes on with the computer's turns.
    let again = await store.send(.task)
    await clock.advance(by: TrixFeature.thinking)
    await store.receive(\.computerTurn)
    #expect(store.state.saved != named)
    await again.cancel()
  }

  @Test
  func aTrixTrickIsHeldUntilThePlayerGoesOn() async throws {
    var random = WebRandom(seed: 3)
    var table = Trix.Table(game: Trix.Game(firstKing: 1, hands: Trick.deal(using: &random)))
    try table.game.choose(.queens)
    for _ in 1...3 {
      try table.playComputer()
    }
    let last = try #require(table.playable.first)
    Shared(.trixTable).withLock { $0 = table }
    let store = trix()

    // The player's card ends the trick: it stays on the table, and no
    // computer seat plays on it.
    await store.send(.cardPlayed(last))
    #expect(store.state.table?.isHeld == true)
    #expect(store.state.table?.game.deal?.round.history.count == 1)
    #expect(store.state.table?.computerSeat == nil)

    await store.send(.continueTapped).cancel()
    #expect(store.state.table?.isHeld == false)
    #expect(store.state.saved?.isHeld == false)
  }

  @Test
  func aTrixSessionThatAMoveEndsCountsAndPlaysItsResult() async throws {
    let game = try TrixTests.session(seed: 1, scoringTheLastDeal: false)
    #expect(game.deal?.isComplete == true)
    Shared(.trixTable).withLock { $0 = Trix.Table(game: game) }
    let store = trix()
    let before = store.state.scores.stats(TrixFeature.slug)

    await store.send(.nextDealTapped)
    #expect(store.state.table?.game.isComplete == true)
    // The website's session of seed 1 ends with the seat on the right ahead.
    #expect(store.state.won == false)
    #expect(store.state.scores.stats(TrixFeature.slug).losses == before.losses + 1)
  }

  @Test
  func aFinishedTrixSessionOpensWithoutAWinOrLossHaptic() async throws {
    let finished = try Trix.Table(game: TrixTests.session(seed: 1))
    Shared(.trixTable).withLock { $0 = finished }
    let store = trix()

    await store.send(.task).cancel()
    #expect(store.state.table == finished)
    #expect(store.state.won == nil)
  }

  @Test
  func aDamagedTrixSaveDealsANewSession() async {
    var random = WebRandom(seed: 1)
    var damaged = Trix.Table(using: &random)
    damaged.game.hands?[0].removeAll()
    Shared(.trixTable).withLock { $0 = damaged }
    let store = trix()

    await store.send(.task).cancel()
    #expect(store.state.table != damaged)
    #expect(store.state.table?.isWhole == true)
    #expect(store.state.saved == store.state.table)
  }
}
