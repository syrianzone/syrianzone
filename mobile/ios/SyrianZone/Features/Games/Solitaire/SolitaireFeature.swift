import ComposableArchitecture
import SwiftUI

extension SharedKey where Self == FileStorageKey<Solitaire.Game?>.Default {
  /// The solitaire game in progress, with its undo history.
  static var solitaireGame: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "games-solitaire.json")), default: nil]
  }
}

/// سوليتير (the web's /games/solitare): Klondike, one card drawn at a time.
/// The rules are `Solitaire`. This runs the clock and keeps the game in
/// progress and the best time on the device.
@Reducer
struct SolitaireFeature: Sendable {
  /// The game's slug in `resources/data/games.json`, in the website's
  /// spelling: its key in the records.
  static let slug = "solitare"

  // MARK: - Dependencies

  @Dependency(\.continuousClock) private var clock
  @Dependency(\.withRandomNumberGenerator) private var withRandomNumberGenerator

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    /// Nil until the screen appears: then the saved game, or a new deal.
    var game: Solitaire.Game?
    /// Whether the win on screen set the best time.
    var isNewBest = false

    @Shared(.solitaireGame) var saved
    @Shared(.gameScores) var scores

    /// The shortest win in seconds, 0 before the first one.
    var best: Int {
      scores.record(SolitaireFeature.slug)
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case tick
    case stockTapped
    case cardTapped(Solitaire.Source)
    case pileTapped(Solitaire.Destination)
    case dropped(Solitaire.Source, Solitaire.Destination)
    case undoTapped
    case hintTapped
    case finishTapped
    case newGameTapped
  }

  private enum CancelID { case clock }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      // Another open copy of this screen (a second tab or window) may have
      // played on since this one last looked. A tick takes its cards but not
      // its clock: each copy runs a clock, and adding a second to the other
      // copy's time would run the clock twice as fast.
      let cardsChanged = takeSaved(&state, withClock: !action.is(\.tick))
      switch action {
      case .stockTapped, .cardTapped, .pileTapped, .dropped, .undoTapped, .hintTapped, .finishTapped:
        // The person acted on the cards as they were. When another copy has
        // just moved them, the card they touched may be another one: show
        // the new cards and do nothing else.
        if cardsChanged {
          return .none
        }
      case .task, .tick, .newGameTapped:
        break
      }
      switch action {
      case .task:
        // The clock runs while the screen shows: leaving the screen ends this.
        return .run { [clock] send in
          while true {
            try await clock.sleep(for: .seconds(1))
            await send(.tick)
          }
        }
        .cancellable(id: CancelID.clock, cancelInFlight: true)

      case .tick:
        guard var game = state.game, !game.isWon else { return .none }
        game.tick()
        // The later of the two clocks when another copy runs one too.
        if let saved = state.saved, saved.deal == game.deal {
          game.elapsed = max(game.elapsed, saved.elapsed)
        }
        state.game = game
        // Saved as it runs. A clock saved only with a move would go back each
        // time the screen is left or the app is stopped between two moves.
        state.$saved.withLock { $0?.elapsed = game.elapsed }

      case .stockTapped:
        play(&state) { $0.drawStock() }

      case .cardTapped(let source):
        play(&state) { $0.tap(source) }

      case .pileTapped(let pile):
        play(&state) { $0.tap(empty: pile) }

      case .dropped(let source, let pile):
        play(&state) { $0.move(source, to: pile) }

      case .undoTapped:
        play(&state) { $0.undo() }

      case .hintTapped:
        play(&state) { $0.showHint() }

      case .finishTapped:
        play(&state) { $0.finish() }

      case .newGameTapped:
        deal(&state)
      }
      return .none
    }
  }

  /// Goes on with the saved game when it is not the one in memory: the first
  /// time the screen shows, and after another open copy of the screen played
  /// on. With `withClock`, the same deal with a later clock counts too, so the
  /// clock never goes back. Returns whether the cards on screen changed.
  private func takeSaved(_ state: inout State, withClock: Bool) -> Bool {
    guard let saved = state.saved else {
      if state.game == nil {
        deal(&state)
      }
      return false
    }
    if let game = state.game, saved.deal == game.deal, !withClock || saved.elapsed <= game.elapsed {
      return false
    }
    // A save that is not one whole deck is damaged: deal again.
    if saved.isWhole {
      let cardsChanged = state.game.map { $0.deal != saved.deal } ?? false
      state.game = saved
      state.isNewBest = false
      return cardsChanged
    } else if state.game == nil {
      deal(&state)
    }
    return false
  }

  /// Deals a new game and saves it, so the same deal is there on the next visit.
  private func deal(_ state: inout State) {
    let game = withRandomNumberGenerator { Solitaire.Game(using: &$0) }
    state.game = game
    state.$saved.withLock { $0 = game }
    state.isNewBest = false
  }

  /// Changes the game, saves it when the cards moved, and records the time
  /// of a win. The pick and the hint are not saved, so a tap that only picks
  /// a card writes nothing.
  private func play(_ state: inout State, _ change: (inout Solitaire.Game) -> Void) {
    guard var game = state.game else { return }
    let before = game.deal
    change(&game)
    state.game = game
    guard game.deal != before else { return }
    state.$saved.withLock { $0 = game }
    if !game.isWon {
      state.isNewBest = false
    } else if !before.isWon {
      state.isNewBest = state.$scores.withLock { $0.record(Self.slug, game.elapsed, .lower) }.improved
    }
  }
}

// MARK: - View

struct SolitaireView: View {
  /// The website's rules, with its last line said for a touch screen. The
  /// game in progress is kept too, which the website does not do.
  static let rules = [
    "الهدف: رتّب الأوراق على الأساسات الأربعة من الآس حتى الملك، كل لون على حدة.",
    "يُوزَّع السبعة أعمدة بأوراق متتالية 1 إلى 7، وآخر ورقة في كل عمود مكشوفة والباقي مقلوب.",
    "اضغط المخزون لسحب ورقة واحدة إلى البساط، وعند نفاد المخزون يُعاد البساط إليه.",
    "في الأعمدة تُبنى الأوراق تنازليًا 13 إلى 1 بالألوان المتناوبة، والملك وحده يبدأ عمودًا فارغًا.",
    "يمكنك تحريك سلسلة كاملة مرتّبة مكشوفة، وتُقلب الورقة المقلوبة التي تنكشف تحتها.",
    "في الأساسات تُبنى الأوراق تصاعديًا 1 إلى 13 في اللون نفسه.",
    "تفوز عندما تكتمل الأساسات الأربعة، وتُحفظ الجولة الجارية وأفضل وقتك على جهازك.",
    "التحكّم: المس ورقة لتحديدها ثم المس وجهتها، أو اسحبها إليها. لمسة ثانية على الورقة المحددة ترفعها إلى الأساس إن أمكن."
  ]

  let store: StoreOf<SolitaireFeature>
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  var body: some View {
    GeometryReader { proxy in
      Group {
        // A wide, short window (an unfolded iPhone Duo) puts the numbers and
        // the buttons beside the table, so the cards keep the whole height.
        if proxy.size.width > proxy.size.height {
          HStack(alignment: .top, spacing: 16) {
            table
            VStack(spacing: 12) {
              stats
              Spacer(minLength: 0)
              footer
            }
            .frame(width: min(280, proxy.size.width * 0.3))
          }
        } else {
          VStack(spacing: 12) {
            stats
            table
            footer
          }
          // As wide as seven cards at their largest.
          .frame(maxWidth: 720)
        }
      }
      .padding(.horizontal, 8)
      .padding(.vertical, 12)
      .frame(maxWidth: .infinity)
    }
    .navigationTitle("سوليتير")
    .navigationBarTitleDisplayMode(.inline)
    .gameToolbar(
      title: "سوليتير",
      rules: Self.rules,
      asksBeforeNewGame: store.game.map { !$0.isWon && !$0.isStuck && $0.moves > 0 } ?? false
    ) {
      send(.newGameTapped)
    }
    .sensoryFeedback(trigger: store.game?.isWon) { _, isWon in
      isWon == true ? .success : nil
    }
    .task { await store.send(.task).finish() }
  }

  private var stats: some View {
    HStack(spacing: 8) {
      GameStat(label: "الوقت", value: Self.clock(store.game?.elapsed ?? 0))
      GameStat(label: "الحركات", value: "\(store.game?.moves ?? 0)")
      GameStat(label: "أفضل وقت", value: store.best > 0 ? Self.clock(store.best) : "لا يوجد", highlighted: true)
    }
  }

  @ViewBuilder
  private var table: some View {
    if let game = store.game {
      SolitaireBoard(game: game) { send($0) }
    } else {
      Color.clear
    }
  }

  /// Under the table: the buttons while the game is on, the result once it
  /// is won.
  @ViewBuilder
  private var footer: some View {
    if let game = store.game, game.isWon {
      VStack(spacing: 8) {
        Text("أكملت اللعبة!").font(.headline).foregroundStyle(.tint)
        Text(summary(game))
          .font(.subheadline)
          .foregroundStyle(.secondary)
          .multilineTextAlignment(.center)
        Button("لعبة جديدة") { send(.newGameTapped) }
          .buttonStyle(.borderedProminent)
      }
      .frame(maxWidth: .infinity)
      .padding(12)
      .background(Color.accentColor.opacity(0.1), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    } else if let game = store.game {
      VStack(spacing: 8) {
        if game.isStuck {
          Label("لا توجد حركات ممكنة. ابدأ لعبة جديدة.", systemImage: "exclamationmark.triangle")
            .font(.footnote.weight(.semibold))
            .foregroundStyle(.red)
        }
        // Side by side when there is room, stacked in a narrow column.
        ViewThatFits(in: .horizontal) {
          HStack(spacing: 8) { buttons(game) }
          VStack(spacing: 8) { buttons(game) }
        }
        .buttonStyle(.bordered)
        .labelStyle(.titleAndIcon)
      }
    }
  }

  @ViewBuilder
  private func buttons(_ game: Solitaire.Game) -> some View {
    Button("تراجع", systemImage: "arrow.uturn.backward") { send(.undoTapped) }
      .disabled(game.history.isEmpty)
    // With no move to point at, the stock is what is left to try.
    Button("تلميح", systemImage: "lightbulb") { send(.hintTapped) }
      .disabled(game.deal.availableMoves.isEmpty)
    if game.canFinish {
      Button("اصعد ما يمكن صعوده") { send(.finishTapped) }
    }
  }

  private func summary(_ game: Solitaire.Game) -> String {
    var parts = ["الوقت \(Self.clock(game.elapsed))", "\(game.moves) حركة"]
    if store.isNewBest {
      parts.append("أفضل وقت جديد!")
    } else if store.best > 0 {
      parts.append("أفضل وقت \(Self.clock(store.best))")
    }
    return parts.joined(separator: " · ")
  }

  /// 75 seconds as "1:15".
  private static func clock(_ seconds: Int) -> String {
    "\(seconds / 60):" + String(format: "%02d", seconds % 60)
  }

  private func send(_ action: SolitaireFeature.Action) {
    store.send(action, animation: reduceMotion ? nil : .snappy(duration: 0.2))
  }
}
