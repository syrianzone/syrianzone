import ComposableArchitecture
import SwiftUI

extension SharedKey where Self == FileStorageKey<Tarneeb.Table?>.Default {
  /// The tarneeb match in progress.
  static var tarneebTable: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "games-tarneeb.json")), default: nil]
  }
}

/// طرنيب (the web's /games/tarneeb): the player and a computer partner
/// against two computer seats. The rules are `Tarneeb`. This runs the
/// computer's turns, and keeps the match in progress and the record on the
/// device.
@Reducer
struct TarneebFeature: Sendable {
  /// The game's slug in `resources/data/games.json`: its key in the records.
  static let slug = "tarneeb"
  /// How long a computer seat thinks before it acts, so that the table can
  /// be followed: the website's 750 ms.
  static let thinking = Duration.milliseconds(750)

  // MARK: - Dependencies

  @Dependency(\.continuousClock) private var clock
  @Dependency(\.withRandomNumberGenerator) private var withRandomNumberGenerator

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    /// Nil until the screen appears: then the saved match, or a new one.
    var table: Tarneeb.Table?
    /// The card that a first tap picked. A second tap plays it.
    var picked: String?
    /// Whether the player's team won the match that a move on this screen
    /// just ended: the win or loss haptic. A finished match that the screen
    /// opens on leaves it nil, so opening the screen is silent.
    var won: Bool?

    @Shared(.tarneebTable) var saved
    @Shared(.gameScores) var scores
  }

  // MARK: - Action

  enum Action {
    case task
    case computerTurn
    case bidTapped(Int)
    case passTapped
    case trumpTapped(PlayingCard.Suit)
    case cardTapped(PlayingCard)
    case cardPlayed(PlayingCard)
    case continueTapped
    case nextRoundTapped
    case newGameTapped
  }

  private enum CancelID { case computer }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      let before = state.table
      // Another open copy of this screen (the Home stack and the Sections
      // stack can each hold one) may have played on since this one looked.
      takeSaved(&state)
      switch action {
      case .task:
        return .merge(computerTurn(state), whileShown)

      case .computerTurn:
        change(&state) { try $0.playComputer() }

      case .bidTapped(let value):
        change(&state) { try $0.round.bid(value, by: Tarneeb.human) }

      case .passTapped:
        change(&state) { try $0.round.pass(by: Tarneeb.human) }

      case .trumpTapped(let suit):
        change(&state) { try $0.round.chooseTrump(suit, by: Tarneeb.human) }

      case .cardTapped(let card):
        if state.picked == card.id {
          change(&state) { try $0.play(card, by: Tarneeb.human) }
        } else if state.table?.playable.contains(where: { $0.id == card.id }) == true {
          state.picked = card.id
        }

      case .cardPlayed(let card):
        change(&state) { try $0.play(card, by: Tarneeb.human) }

      case .continueTapped:
        change(&state) { table in
          guard table.isHeld else { throw IllegalMove() }
          table.isHeld = false
        }

      case .nextRoundTapped:
        let hands = withRandomNumberGenerator { Trick.deal(using: &$0) }
        change(&state) { try $0.nextRound(hands: hands) }

      case .newGameTapped:
        deal(&state)
      }
      // Only a move starts the computer's wait again. A tap that changes
      // nothing leaves the wait running, so taps cannot hold it back.
      return state.table == before ? .none : computerTurn(state)
    }
  }

  /// Runs while the screen shows, as solitaire's clock does. SwiftUI ends it
  /// when the screen hides or closes, and the computer's turns stop with it,
  /// so a hidden copy of the screen never plays the saved match.
  private var whileShown: Effect<Action> {
    .run { _ in
      for await _ in AsyncStream<Never>.never {}
      Task.cancel(id: CancelID.computer)
    }
  }

  /// Goes on with the saved match when it is not the one in memory: the
  /// first time the screen shows, and after another open copy of the screen
  /// played on. A save that cannot be played is damaged: a new match starts.
  private func takeSaved(_ state: inout State) {
    if let saved = state.saved, saved.isWhole {
      if saved != state.table {
        state.table = saved
        state.picked = nil
      }
    } else if state.table == nil || state.saved != nil {
      deal(&state)
    }
  }

  private func deal(_ state: inout State) {
    commit(withRandomNumberGenerator { Tarneeb.Table(using: &$0) }, &state)
  }

  /// Makes a move, saves it, and counts a match that it ends. A move that
  /// the rules refuse changes nothing: a tap on a table that another copy
  /// of the screen has moved on.
  private func change(_ state: inout State, _ move: (inout Tarneeb.Table) throws -> Void) {
    guard var table = state.table else { return }
    do {
      try move(&table)
    } catch {
      return
    }
    let ends = table.match.isOver && state.table?.match.isOver == false
    commit(table, &state)
    if ends {
      let won = table.match.winner == Tarneeb.team(of: Tarneeb.human)
      state.$scores.withLock { _ = $0.recordMatch(Self.slug, won ? .win : .loss) }
      state.won = won
    }
  }

  private func commit(_ table: Tarneeb.Table, _ state: inout State) {
    state.table = table
    state.picked = nil
    state.won = nil
    state.$saved.withLock { $0 = table }
  }

  /// Lets the computer's seat on turn act after a beat. A newer move cancels
  /// the wait, and the next turn starts its own.
  private func computerTurn(_ state: State) -> Effect<Action> {
    guard state.table?.computerSeat != nil else { return .none }
    return .run { [clock] send in
      try await clock.sleep(for: Self.thinking)
      await send(.computerTurn)
    }
    .cancellable(id: CancelID.computer, cancelInFlight: true)
  }
}
