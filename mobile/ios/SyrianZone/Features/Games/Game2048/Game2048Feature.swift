import ComposableArchitecture
import SwiftUI

extension SharedKey where Self == FileStorageKey<Game2048.Save?>.Default {
  /// The 2048 game in progress.
  static var game2048Save: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "games-2048.json")), default: nil]
  }
}

/// 2048 (the web's /games/2048): slide the tiles, merge the pairs, reach 2048.
/// The rules are `Game2048`. This keeps the game in progress and the best
/// score on the device, so a game goes on where it stopped.
@Reducer
struct Game2048Feature: Sendable {
  /// The game's slug in `resources/data/games.json`: its key in the records.
  static let slug = "2048"

  // MARK: - Dependencies

  @Dependency(\.withRandomNumberGenerator) private var withRandomNumberGenerator

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    /// Nil until the screen appears: then the saved game, or a new one.
    var run: Game2048.Run?
    /// The best score before this game, so the end card can say it was beaten.
    var bestAtStart = 0

    @Shared(.game2048Save) var saved
    @Shared(.gameScores) var scores

    var best: Int {
      scores.record(Game2048Feature.slug)
    }

    var isRecord: Bool {
      (run?.score ?? 0) > bestAtStart
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case moved(Game2048.Direction)
    case undoTapped
    case continueTapped
    case newGameTapped
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      // Another open copy of this screen (a second tab or window) may have
      // played on since this one last looked. A lost game has no save, and
      // stays on screen until a new one starts.
      if state.run == nil || state.saved != state.run?.save {
        takeSaved(&state)
      }
      switch action {
      case .task:
        return .none

      case .moved(let direction):
        guard let current = state.run else { return .none }
        // The generator's closure is sendable, so the move is played on a
        // copy inside it. Nil is a move that changes nothing.
        let played: Game2048.Run? = withRandomNumberGenerator { generator in
          var run = current
          return run.play(direction, using: &generator) ? run : nil
        }
        guard let played else { return .none }
        commit(played, &state)
        return .none

      case .undoTapped:
        guard var run = state.run, run.previous != nil else { return .none }
        run.undo()
        commit(run, &state)
        return .none

      case .continueTapped:
        guard var run = state.run else { return .none }
        run.continuePlaying()
        commit(run, &state)
        return .none

      case .newGameTapped:
        state.bestAtStart = state.best
        commit(newRun(), &state)
        return .none
      }
    }
  }

  /// Goes on with the saved game, or starts a new one when no save can be
  /// played. A new game is saved too, so the same board is there on the next
  /// visit.
  private func takeSaved(_ state: inout State) {
    state.bestAtStart = state.best
    if let run = state.saved.flatMap({ Game2048.Run($0) }) {
      state.run = run
    } else {
      commit(newRun(), &state)
    }
  }

  private func newRun() -> Game2048.Run {
    withRandomNumberGenerator { Game2048.Run(using: &$0) }
  }

  /// Keeps the game and saves it, and records a new best score as soon as it
  /// is beaten, so closing the app in the middle of a game loses neither.
  private func commit(_ run: Game2048.Run, _ state: inout State) {
    state.run = run
    state.$saved.withLock { $0 = run.save }
    state.$scores.withLock { _ = $0.record(Self.slug, run.score, .higher) }
  }
}

// MARK: - View

struct Game2048View: View {
  /// The website's rules, with its keyboard and mouse line said for a phone.
  static let rules = [
    "حرّك المربعات بالسحب على اللوحة بإصبعك، أو بأزرار الأسهم تحتها.",
    "المربّعان المتشابهان يندمجان عند تحريكهما نحو بعضهما، وتُجمع قيمتهما في مربّع واحد.",
    "الهدف بلوغ المربّع 2048، ويمكنك متابعة اللعب بعده إن أردت.",
    "تنتهي الجولة عندما تمتلئ الشبكة دون أي اندماج ممكن، ويمكنك التراجع عن آخر حركة.",
    "تُحفظ الجولة الجارية وأفضل نتيجة على جهازك، فتكمل من حيث توقفت."
  ]

  let store: StoreOf<Game2048Feature>
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  var body: some View {
    GeometryReader { proxy in
      Group {
        // A wide, short window (an unfolded iPhone Duo) puts the numbers
        // beside the board, so the board keeps the whole height.
        if proxy.size.width > proxy.size.height {
          HStack(spacing: 16) {
            board.frame(maxWidth: 560)
            VStack(spacing: 12) {
              stats
              Spacer(minLength: 0)
              controls
            }
            .frame(maxWidth: 320)
          }
        } else {
          VStack(spacing: 12) {
            stats
            board
            controls
          }
          .frame(maxWidth: 560)
        }
      }
      .padding(16)
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }
    .navigationTitle("2048")
    .navigationBarTitleDisplayMode(.inline)
    .gameToolbar(
      title: "2048",
      rules: Self.rules,
      asksBeforeNewGame: store.run?.phase == .playing && store.run?.score != 0
    ) {
      send(.newGameTapped)
    }
    .sensoryFeedback(.selection, trigger: store.run?.score)
    .sensoryFeedback(trigger: store.run?.phase) { _, phase in
      switch phase {
      case .won: .success
      case .lost: .error
      default: nil
      }
    }
    .task { await store.send(.task).finish() }
  }

  private var stats: some View {
    HStack(spacing: 8) {
      GameStat(label: "النقاط", value: "\(store.run?.score ?? 0)", highlighted: true)
      GameStat(label: "أفضل نتيجة", value: "\(store.best)")
    }
  }

  @ViewBuilder
  private var board: some View {
    if let run = store.run {
      Game2048Board(run: run, isRecord: store.isRecord) { send($0) }
    } else {
      Color.clear.aspectRatio(1, contentMode: .fit)
    }
  }

  /// A swipe on the board is the main way to move, so every move also has a
  /// button: for VoiceOver, Switch Control, and anyone who would rather tap.
  private var controls: some View {
    HStack(spacing: 8) {
      Button("تراجع", systemImage: "arrow.uturn.backward") { send(.undoTapped) }
        .labelStyle(.titleAndIcon)
        .disabled(store.run?.previous == nil)
      Spacer(minLength: 8)
      HStack(spacing: 8) {
        ForEach([Game2048.Direction.left, .up, .down, .right], id: \.self) { direction in
          Button { send(.moved(direction)) } label: {
            Image(systemName: direction.symbol).frame(minWidth: 24, minHeight: 30)
          }
          .accessibilityLabel(direction.label)
        }
      }
      // Left is on the left in Arabic too.
      .environment(\.layoutDirection, .leftToRight)
      .disabled(store.run?.phase != .playing)
    }
    .buttonStyle(.bordered)
  }

  private func send(_ action: Game2048Feature.Action) {
    store.send(action, animation: reduceMotion ? nil : .easeOut(duration: 0.15))
  }
}

extension Game2048.Direction {
  fileprivate var symbol: String {
    switch self {
    case .up: "arrow.up"
    case .down: "arrow.down"
    case .left: "arrow.left"
    case .right: "arrow.right"
    }
  }

  fileprivate var label: String {
    switch self {
    case .up: "تحريك للأعلى"
    case .down: "تحريك للأسفل"
    case .left: "تحريك لليسار"
    case .right: "تحريك لليمين"
    }
  }
}
