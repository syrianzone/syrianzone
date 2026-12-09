import ComposableArchitecture
import SwiftUI

// What the game screens share: the records file and the controls around a board.

extension SharedKey where Self == FileStorageKey<GameScores>.Default {
  /// Every game's record, kept on the device.
  static var gameScores: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "games-scores.json")), default: GameScores()]
  }
}

/// A labelled number above a board: the score, the best, the clock.
struct GameStat: View {
  let label: String
  let value: String
  var highlighted = false

  var body: some View {
    VStack(spacing: 2) {
      Text(label)
        .font(.caption)
        .foregroundStyle(.secondary)
      Text(value)
        .font(.system(.title3, design: .rounded, weight: .bold).monospacedDigit())
        .foregroundStyle(highlighted ? AnyShapeStyle(.tint) : AnyShapeStyle(.primary))
    }
    .lineLimit(1)
    .minimumScaleFactor(0.6)
    .frame(maxWidth: .infinity)
    .padding(.vertical, 8)
    .padding(.horizontal, 4)
    .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    .accessibilityElement(children: .combine)
  }
}

extension View {
  /// What every game screen has in its toolbar (the web's GameShell):
  /// «القوانين», which opens the rules, and «لعبة جديدة», which asks first
  /// when a game in progress would be lost.
  func gameToolbar(title: String, rules: [String], asksBeforeNewGame: Bool, newGame: @escaping () -> Void) -> some View {
    modifier(GameToolbar(title: title, rules: rules, asksBeforeNewGame: asksBeforeNewGame, newGame: newGame))
  }
}

private struct GameToolbar: ViewModifier {
  let title: String
  let rules: [String]
  let asksBeforeNewGame: Bool
  let newGame: () -> Void
  @State private var showsRules = false
  @State private var asksNewGame = false

  func body(content: Content) -> some View {
    content
      .toolbar {
        ToolbarItemGroup(placement: .primaryAction) {
          Button("القوانين", systemImage: "book") { showsRules = true }
          Button("لعبة جديدة", systemImage: "arrow.counterclockwise") {
            if asksBeforeNewGame {
              asksNewGame = true
            } else {
              newGame()
            }
          }
        }
      }
      .confirmationDialog("بدء لعبة جديدة؟", isPresented: $asksNewGame, titleVisibility: .visible) {
        Button("لعبة جديدة", role: .destructive, action: newGame)
      } message: {
        Text("ستُفقد الجولة الحالية.")
      }
      .sheet(isPresented: $showsRules) {
        NavigationStack {
          List(rules, id: \.self) { Text($0) }
            .navigationTitle("قوانين \(title)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
              ToolbarItem(placement: .cancellationAction) {
                Button("إغلاق", systemImage: "xmark") { showsRules = false }
              }
            }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
      }
  }
}
