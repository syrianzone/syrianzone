import SwiftUI

/// The 2048 board: sixteen slots, the tiles on them, and the card that ends a
/// game. It is a square that takes the width it is given, and it never
/// mirrors: a swipe to the left moves the tiles to the left in Arabic too.
struct Game2048Board: View {
  let run: Game2048.Run
  let isRecord: Bool
  let send: (Game2048Feature.Action) -> Void
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  /// A tile on screen: live, or eaten by the last move and sliding under the
  /// tile that ate it.
  private struct Piece: Identifiable {
    let id: Int
    let value: Int
    let row: Int
    let col: Int
    /// How often the tile has merged, which replays its pop. Nil for an eaten tile.
    let merges: Int?
  }

  /// Eaten tiles keep their ids, so each slides from its cell to its
  /// survivor's, and they come first so the survivor draws over them.
  private var pieces: [Piece] {
    run.ghosts.map { Piece(id: $0.id, value: $0.value, row: $0.targetRow, col: $0.targetCol, merges: nil) }
      + run.tiles.map { Piece(id: $0.id, value: $0.value, row: $0.row, col: $0.col, merges: $0.merges) }
  }

  var body: some View {
    GeometryReader { proxy in
      let side = proxy.size.width
      let gap = side * 0.03
      let cell = (side - gap * 5) / 4
      let centre = { (row: Int, col: Int) in
        CGPoint(x: gap + cell / 2 + CGFloat(col) * (cell + gap), y: gap + cell / 2 + CGFloat(row) * (cell + gap))
      }
      ZStack {
        RoundedRectangle(cornerRadius: gap * 2, style: .continuous)
          .fill(Color(.systemGray5))

        // The slots are what VoiceOver reads, row by row: the tiles are in
        // the order they were made, not the board's.
        ForEach(0..<Game2048.size * Game2048.size, id: \.self) { index in
          RoundedRectangle(cornerRadius: cell * 0.12, style: .continuous)
            .fill(Color(.systemGray6))
            .frame(width: cell, height: cell)
            .position(centre(index / Game2048.size, index % Game2048.size))
            .accessibilityElement()
            .accessibilityLabel("الصف \(index / Game2048.size + 1)، العمود \(index % Game2048.size + 1)")
            .accessibilityValue(run.tiles.first { $0.cell == index }.map { "\($0.value)" } ?? "فارغ")
        }

        ForEach(pieces) { piece in
          Tile2048(value: piece.value, side: cell)
            .phaseAnimator([false, true], trigger: piece.merges) { tile, popped in
              tile.scaleEffect(popped && !reduceMotion ? 1.12 : 1)
            } animation: { _ in
              .easeOut(duration: 0.08)
            }
            .position(centre(piece.row, piece.col))
            .zIndex(piece.merges == nil ? 0 : 1)
            .transition(piece.merges == nil ? AnyTransition.identity : AnyTransition.scale(scale: 0.4).combined(with: .opacity))
            .accessibilityHidden(true)
        }

        if run.phase != .playing {
          endCard
            .clipShape(RoundedRectangle(cornerRadius: gap * 2, style: .continuous))
            .zIndex(2)
            .transition(.opacity)
        }
      }
      .contentShape(Rectangle())
      .gesture(swipe)
    }
    .aspectRatio(1, contentMode: .fit)
    .environment(\.layoutDirection, .leftToRight)
    .accessibilityElement(children: .contain)
    .accessibilityLabel("لوحة 2048")
  }

  /// One swipe is one move, towards wherever the finger went furthest.
  private var swipe: some Gesture {
    DragGesture(minimumDistance: 16)
      .onEnded { value in
        let (across, down) = (value.translation.width, value.translation.height)
        if abs(across) > abs(down) {
          send(.moved(across > 0 ? .right : .left))
        } else {
          send(.moved(down > 0 ? .down : .up))
        }
      }
  }

  private var endCard: some View {
    VStack(spacing: 12) {
      if run.phase == .won {
        Image(systemName: "trophy.fill")
          .font(.largeTitle)
          .foregroundStyle(.orange)
          .accessibilityHidden(true)
        Text("وصلت إلى \(Game2048.target)!").font(.title2.bold())
      } else {
        Text("لا توجد حركات").font(.title2.bold())
      }
      VStack(spacing: 4) {
        Text("نقاطك: \(run.score)").foregroundStyle(.secondary)
        if isRecord {
          Text("رقم قياسي جديد").font(.subheadline.bold()).foregroundStyle(.tint)
        }
      }
      HStack(spacing: 8) {
        if run.phase == .won {
          Button("متابعة اللعب") { send(.continueTapped) }
            .buttonStyle(.borderedProminent)
          Button("لعبة جديدة") { send(.newGameTapped) }
            .buttonStyle(.bordered)
        } else {
          Button("حاول مجدداً") { send(.newGameTapped) }
            .buttonStyle(.borderedProminent)
          if run.previous != nil {
            Button("تراجع") { send(.undoTapped) }
              .buttonStyle(.bordered)
          }
        }
      }
    }
    .multilineTextAlignment(.center)
    .minimumScaleFactor(0.7)
    .padding(16)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(.regularMaterial)
    // The board is laid out left to right. Its words are still Arabic.
    .environment(\.layoutDirection, .rightToLeft)
  }
}

/// One tile. Its colours are the web's ramp (palette2048.ts) in system
/// colours: the low tiles warm up from the neutral surface towards orange,
/// the middle ones each have a colour of their own, and from 128 on every
/// tile is solid orange with a glow that grows until 2048. Past 2048 the tile
/// turns to the text colour, so a 4096 reads as a trophy and not as a repeat.
private struct Tile2048: View {
  let value: Int
  let side: CGFloat

  private var tone: (fill: Color, amount: Double, ink: Color, glow: Double) {
    switch value {
    case 2: (.orange, 0, .primary, 0)
    case 4: (.orange, 0.22, .primary, 0)
    case 8: (.orange, 0.45, .primary, 0)
    case 16: (.brown, 1, .white, 0)
    case 32: (.indigo, 1, .white, 0)
    case 64: (.red, 1, .white, 0)
    case 128: (.orange, 1, .black, 0.25)
    case 256: (.orange, 1, .black, 0.4)
    case 512: (.orange, 1, .black, 0.55)
    case 1024: (.orange, 1, .black, 0.75)
    case 2048: (.orange, 1, .black, 1)
    default: (.primary, 1, Color(.systemBackground), 0.6)
    }
  }

  /// The digits fill the tile at any board size. Longer numbers step down.
  private var digitScale: CGFloat {
    switch "\(value)".count {
    case ...2: 0.5
    case 3: 0.4
    case 4: 0.32
    default: 0.25
    }
  }

  var body: some View {
    let colours = tone
    let shape = RoundedRectangle(cornerRadius: side * 0.12, style: .continuous)
    ZStack {
      shape.fill(Color(.tertiarySystemBackground))
      shape.fill(colours.fill.opacity(colours.amount))
      Text("\(value)")
        .font(.system(size: side * digitScale, weight: .bold, design: .rounded).monospacedDigit())
        .foregroundStyle(colours.ink)
        .lineLimit(1)
        .minimumScaleFactor(0.5)
        .padding(.horizontal, side * 0.06)
    }
    .frame(width: side, height: side)
    .shadow(color: .orange.opacity(colours.glow * 0.7), radius: side * 0.1)
    .shadow(color: .black.opacity(0.12), radius: 1, y: 1)
  }
}
