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
}
