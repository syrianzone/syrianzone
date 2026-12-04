@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

/// The game screens' reducers where they meet the saved game: what is kept
/// when a screen is left, and which game goes on when two copies of a screen
/// are open (the Home stack and the Sections stack can each hold one).
@MainActor
@Suite(.serialized)
struct GamesFeatureTests {
  static func dealt() -> Solitaire.Game {
    var generator = SeededGenerator(state: 3)
    return Solitaire.Game(using: &generator)
  }

  /// A solitaire screen over what the device holds.
  func solitaire(_ clock: TestClock<Duration> = TestClock()) -> TestStoreOf<SolitaireFeature> {
    let store = TestStore(initialState: SolitaireFeature.State()) {
      SolitaireFeature()
    } withDependencies: {
      $0.continuousClock = clock
      $0.withRandomNumberGenerator = WithRandomNumberGenerator(SeededGenerator(state: 1))
    }
    store.exhaustivity = .off
    return store
  }

  // MARK: - The solitaire clock

  @Test
  func theSolitaireClockIsSavedAsItRuns() async {
    let dealt = Self.dealt()
    Shared(.solitaireGame).withLock { $0 = dealt }
    let clock = TestClock()
    let store = solitaire(clock)

    let shown = await store.send(.task)
    await clock.advance(by: .seconds(3))
    for _ in 0..<3 {
      await store.receive(\.tick)
    }
    #expect(store.state.game?.elapsed == 3)
    #expect(store.state.saved?.elapsed == 3)
    // The screen is left between two moves.
    await shown.cancel()

    // A new screen, as the hub opens one, goes on from the saved clock.
    let again = solitaire(clock)
    let reopened = await again.send(.task)
    #expect(again.state.game?.elapsed == 3)
    #expect(again.state.game?.deal == dealt.deal)
    await reopened.cancel()
  }

  // MARK: - Two copies of a screen

  @Test
  func aSolitaireGamePlayedOnInAnotherCopyReplacesTheOneInMemory() async {
    let dealt = Self.dealt()
    Shared(.solitaireGame).withLock { $0 = dealt }
    let store = solitaire()
    await store.send(.task).cancel()

    // The other copy of the screen draws a card and thinks for a minute.
    var newer = dealt
    newer.drawStock()
    newer.elapsed = 60
    Shared(.solitaireGame).withLock { $0 = newer }

    // Back on this copy: it shows that game, and its next move is played on
    // it, not over it.
    await store.send(.task).cancel()
    #expect(store.state.game == newer)
    await store.send(.stockTapped)
    #expect(store.state.saved?.moves == 2)
    #expect(store.state.saved?.history.count == 2)
    #expect(store.state.saved?.elapsed == 60)

    // The same deal with a later clock: the clock does not go back.
    var later = store.state.game
    later?.elapsed = 90
    Shared(.solitaireGame).withLock { $0 = later }
    await store.send(.task).cancel()
    #expect(store.state.game?.elapsed == 90)
  }

  @Test
  func twoCopiesOfSolitaireRunTheClockAtOneSecondASecond() async {
    let dealt = Self.dealt()
    Shared(.solitaireGame).withLock { $0 = dealt }
    let store = solitaire()
    await store.send(.task).cancel()

    // Both copies were at 0, and the other one ticked first.
    var ahead = dealt
    ahead.elapsed = 1
    Shared(.solitaireGame).withLock { $0 = ahead }

    // This copy's tick for the same second keeps 1, not 2.
    await store.send(.tick)
    #expect(store.state.game?.elapsed == 1)
    #expect(store.state.saved?.elapsed == 1)
  }

  @Test
  func aTouchOnCardsAnotherCopyJustMovedDoesNothing() async {
    let dealt = Self.dealt()
    Shared(.solitaireGame).withLock { $0 = dealt }
    let store = solitaire()
    await store.send(.task).cancel()

    // The other copy draws a card just before this one taps the stock: the
    // tap was meant for the cards this copy showed.
    var newer = dealt
    newer.drawStock()
    Shared(.solitaireGame).withLock { $0 = newer }

    await store.send(.stockTapped)
    #expect(store.state.game == newer)
    #expect(store.state.saved == newer)
  }

  /// A 2048 screen over what the device holds.
  func game2048() -> TestStoreOf<Game2048Feature> {
    let store = TestStore(initialState: Game2048Feature.State()) {
      Game2048Feature()
    } withDependencies: {
      $0.withRandomNumberGenerator = WithRandomNumberGenerator(SeededGenerator(state: 1))
    }
    store.exhaustivity = .off
    return store
  }

  @Test
  func a2048GamePlayedOnInAnotherCopyReplacesTheOneInMemory() async {
    let older = Game2048.Save(tiles: [[2, 0, 0], [2, 0, 1]], score: 0, keepPlaying: false)
    let newer = Game2048.Save(tiles: [[4, 0, 0], [8, 3, 3]], score: 20, keepPlaying: false)
    Shared(.game2048Save).withLock { $0 = older }
    let store = game2048()
    await store.send(.task)
    #expect(store.state.run?.save == older)

    // The other copy of the screen plays on.
    Shared(.game2048Save).withLock { $0 = newer }

    // Back on this copy: it shows that game, and its next move is played on
    // it. The 4 slides, nothing merges, one tile appears.
    await store.send(.task)
    #expect(store.state.run?.save == newer)
    await store.send(.moved(.right))
    #expect(store.state.saved?.score == 20)
    #expect(store.state.saved?.tiles.count == 3)

    // A copy that is still on screen (a second window) plays on the save too.
    Shared(.game2048Save).withLock { $0 = older }
    await store.send(.moved(.left))
    #expect(store.state.saved?.score == 4)
  }

  @Test
  func aLost2048GameStaysOnScreenUntilANewOneStarts() async {
    // One slide away from a full board with no move left.
    let rows = [[0, 8, 16, 32], [64, 128, 256, 512], [8, 16, 32, 64], [128, 256, 512, 1024]]
    Shared(.game2048Save).withLock {
      $0 = Game2048.Save(tiles: Game2048.snapshot(Engine2048Tests.board(rows)), score: 0, keepPlaying: false)
    }
    let store = game2048()
    await store.send(.task)
    await store.send(.moved(.left))
    #expect(store.state.run?.phase == .lost)
    #expect(store.state.saved == nil)

    await store.send(.task)
    #expect(store.state.run?.phase == .lost)
    await store.send(.newGameTapped)
    #expect(store.state.run?.phase == .playing)
    #expect(store.state.saved != nil)
  }
}
