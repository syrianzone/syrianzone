import ComposableArchitecture
import SwiftUI

extension SharedKey where Self == FileStorageKey<Trix.Table?>.Default {
  /// The trix session in progress.
  static var trixTable: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "games-trix.json")), default: nil]
  }
}

/// تركس (the web's /games/trix): a session of twenty deals against three
/// computer seats, alone (يهودية) or with the opposite seat as partner
/// (فريقين). The rules are `Trix`. This runs the computer's turns, and keeps
/// the session in progress and the record on the device.
@Reducer
struct TrixFeature: Sendable {
  /// The game's slug in `resources/data/games.json`: its key in the records.
  static let slug = "trix"
  /// How long a computer seat thinks before it acts: the website's 700 ms.
  static let thinking = Duration.milliseconds(700)

  // MARK: - Dependencies

  @Dependency(\.continuousClock) private var clock
  @Dependency(\.withRandomNumberGenerator) private var withRandomNumberGenerator

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    /// Nil until the screen appears: then the saved session, or a new one.
    var table: Trix.Table?
    /// The card that a first tap picked. A second tap plays it.
    var picked: String?
    /// Whether the player won the session that a move on this screen just
    /// ended: the win or loss haptic. A finished session that the screen
    /// opens on leaves it nil, so opening the screen is silent.
    var won: Bool?

    @Shared(.trixTable) var saved
    @Shared(.gameScores) var scores
  }

  // MARK: - Action

  enum Action {
    case task
    case computerTurn
    case contractTapped(Trix.Contract)
    case cardTapped(PlayingCard)
    case cardPlayed(PlayingCard)
    case passTapped
    case continueTapped
    case nextDealTapped
    case newGameTapped
    /// A new session, in partners or alone.
    case modeChosen(teams: Bool)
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

      case .contractTapped(let contract):
        change(&state) { table in
          guard table.game.king == Trix.human else { throw IllegalMove() }
          try table.game.choose(contract)
        }

      case .cardTapped(let card):
        if state.picked == card.id {
          change(&state) { try $0.play(card, by: Trix.human) }
        } else if state.table?.playable.contains(where: { $0.id == card.id }) == true {
          state.picked = card.id
        }

      case .cardPlayed(let card):
        change(&state) { try $0.play(card, by: Trix.human) }

      case .passTapped:
        change(&state) { try $0.pass(by: Trix.human) }

      case .continueTapped:
        change(&state) { table in
          guard table.isHeld else { throw IllegalMove() }
          table.isHeld = false
        }

      case .nextDealTapped:
        let hands = withRandomNumberGenerator { Trick.deal(using: &$0) }
        change(&state) { try $0.nextDeal(hands: hands) }

      case .newGameTapped:
        deal(&state, options: state.table?.game.options ?? Trix.Options())

      case .modeChosen(let teams):
        deal(&state, options: Trix.Options(teams: teams))
      }
      // Only a move starts the computer's wait again. A tap that changes
      // nothing leaves the wait running, so taps cannot hold it back.
      return state.table == before ? .none : computerTurn(state)
    }
  }

  /// Runs while the screen shows, as solitaire's clock does. SwiftUI ends it
  /// when the screen hides or closes, and the computer's turns stop with it,
  /// so a hidden copy of the screen never plays the saved session.
  private var whileShown: Effect<Action> {
    .run { _ in
      for await _ in AsyncStream<Never>.never {}
      Task.cancel(id: CancelID.computer)
    }
  }

  /// Goes on with the saved session when it is not the one in memory: the
  /// first time the screen shows, and after another open copy of the screen
  /// played on. A save that cannot be played is damaged: a new session starts.
  private func takeSaved(_ state: inout State) {
    if let saved = state.saved, saved.isWhole {
      if saved != state.table {
        state.table = saved
        state.picked = nil
      }
    } else if state.table == nil || state.saved != nil {
      deal(&state, options: Trix.Options())
    }
  }

  private func deal(_ state: inout State, options: Trix.Options) {
    commit(withRandomNumberGenerator { Trix.Table(options: options, using: &$0) }, &state)
  }

  /// Makes a move, saves it, and counts a session that it ends. A move that
  /// the rules refuse changes nothing: a tap on a table that another copy
  /// of the screen has moved on.
  private func change(_ state: inout State, _ move: (inout Trix.Table) throws -> Void) {
    guard var table = state.table else { return }
    do {
      try move(&table)
    } catch {
      return
    }
    let ends = table.game.isComplete && state.table?.game.isComplete == false
    commit(table, &state)
    if ends {
      // The player's unit is always the first. A tie counts as a loss, as
      // on the website.
      let won = table.game.standings.winner == 0
      state.$scores.withLock { _ = $0.recordMatch(Self.slug, won ? .win : .loss) }
      state.won = won
    }
  }

  private func commit(_ table: Trix.Table, _ state: inout State) {
    state.table = table
    state.picked = nil
    state.won = nil
    state.$saved.withLock { $0 = table }
  }

  /// Lets the computer's seat act after a beat. A newer move cancels the
  /// wait, and the next turn starts its own.
  private func computerTurn(_ state: State) -> Effect<Action> {
    guard state.table?.computerSeat != nil else { return .none }
    return .run { [clock] send in
      try await clock.sleep(for: Self.thinking)
      await send(.computerTurn)
    }
    .cancellable(id: CancelID.computer, cancelInFlight: true)
  }
}
