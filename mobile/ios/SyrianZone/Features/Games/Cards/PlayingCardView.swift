import SwiftUI

/// One playing card, face or back, drawn with no image assets (the web's
/// PlayingCard.tsx). It knows no game's rules: the caller decides how wide it
/// is, whether it is up, and what a tap does. Everything is sized from the
/// width, so a card reads the same at any size of board. A card never
/// mirrors: its index is at the top left in Arabic too.
struct PlayingCardView: View {
  /// A ring around the card.
  enum Mark: Equatable {
    /// Picked up, or the card a hint says to move.
    case picked
    /// Where a hint says to move it.
    case target
  }

  /// A card's height over its width: the 7:10 of a real card.
  static let ratio: CGFloat = 10.0 / 7

  let card: PlayingCard
  let width: CGFloat
  /// Draws the back whatever `card.faceUp` says: an opponent's hand.
  var faceDown = false
  /// One big rank and suit instead of the pip pattern, which is too fine to
  /// read on a card the width of a phone column.
  var large = false
  var mark: Mark?
  /// Lies exactly under another card. It draws no edge and no shadow: a pile
  /// of them would add up to a black border.
  var isFlat = false

  private var height: CGFloat {
    width * Self.ratio
  }

  private var isUp: Bool {
    card.faceUp && !faceDown
  }

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: width * 0.1, style: .continuous)
    ZStack {
      if isUp {
        shape.fill(.white)
        face.foregroundStyle(card.isRed ? Color.red : Color.black)
      } else {
        // The back follows the app's accent colour, as the web's follows its theme.
        shape.fill(Color.accentColor.gradient)
        shape.inset(by: width * 0.08).strokeBorder(.white.opacity(0.4), lineWidth: 1)
      }
      // Two cards on top of each other read as one unless the edge is drawn.
      if !isFlat {
        shape.strokeBorder(.black.opacity(0.2), lineWidth: 0.5)
      }
      if let mark {
        shape.strokeBorder(Color.accentColor, style: StrokeStyle(lineWidth: 3, dash: mark == .target ? [5, 3] : []))
      }
    }
    .frame(width: width, height: height)
    .shadow(color: .black.opacity(isFlat ? 0 : 0.25), radius: 1, y: 1)
    .environment(\.layoutDirection, .leftToRight)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(isUp ? card.name : "ورقة مقلوبة")
  }

  // MARK: - Face

  @ViewBuilder
  private var face: some View {
    if large {
      HStack(spacing: width * 0.03) {
        rank(0.3)
        suit(0.2)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      .padding(.leading, width * 0.08)
      .padding(.top, height * 0.03)
      suit(0.42)
        .frame(maxHeight: .infinity, alignment: .bottom)
        .padding(.bottom, height * 0.14)
    } else {
      // The corner index is the strip a fanned pile leaves showing.
      VStack(spacing: 0) {
        rank(0.155)
        suit(0.13)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      .padding(.leading, width * 0.06)
      .padding(.top, height * 0.035)
      art
    }
  }

  /// The body of a card: the traditional pips for a number, one large pip for
  /// an ace, and the letter with its suit for a jack, queen or king.
  @ViewBuilder
  private var art: some View {
    if card.rank == 1 {
      suit(0.34)
    } else if card.isCourt {
      VStack(spacing: width * 0.02) {
        rank(0.28)
        suit(0.18)
      }
    } else {
      ForEach(Array((PlayingCard.pips[card.rank] ?? []).enumerated()), id: \.offset) { _, pip in
        suit(0.145)
          .rotationEffect(.degrees(pip.flip ? 180 : 0))
          .position(x: width * pip.x / 100, y: height * pip.y / 100)
      }
    }
  }

  private func rank(_ scale: CGFloat) -> some View {
    Text(card.rankLabel)
      .font(.system(size: width * scale, weight: .heavy, design: .rounded))
      .fixedSize()
  }

  private func suit(_ scale: CGFloat) -> some View {
    Image(systemName: card.suit.symbol)
      .font(.system(size: width * scale))
  }
}
