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

/// «لعبة جديدة» in a game's toolbar. It asks first when a game in progress
/// would be lost.
struct NewGameButton: View {
  let asks: Bool
  let action: () -> Void
  @State private var isAsking = false

  var body: some View {
    Button("لعبة جديدة", systemImage: "arrow.counterclockwise") {
      if asks {
        isAsking = true
      } else {
        action()
      }
    }
    .confirmationDialog("بدء لعبة جديدة؟", isPresented: $isAsking, titleVisibility: .visible) {
      Button("لعبة جديدة", role: .destructive, action: action)
    } message: {
      Text("ستُفقد الجولة الحالية.")
    }
  }
}
