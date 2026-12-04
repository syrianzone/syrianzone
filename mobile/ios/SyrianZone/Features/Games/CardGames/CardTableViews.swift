import SwiftUI

// The table that both card games draw (the web's table.css): the opposite
// seat at the top, the left and right seats beside the play area, and the
// player's hand along the bottom. It never mirrors: a trick goes round left
// to right in Arabic too, as on the website.

/// The table, laid out in the room it is given. `centre` draws the play
/// area in the size that is left for it.
struct CardTable<Centre: View>: View {
  /// The seats' names, by seat. Seat 0 is the player.
  let names: [String]
  /// How many cards each seat holds.
  let counts: [Int]
  /// A word under each seat: its last bid. Empty for none.
  var notes = ["", "", "", ""]
  let hand: [PlayingCard]
  /// The cards the player may play now.
  let playable: Set<String>
  let picked: String?
  let tap: (PlayingCard) -> Void
  let play: (PlayingCard) -> Void
  @ViewBuilder let centre: (CGSize) -> Centre

  var body: some View {
    GeometryReader { proxy in
      VStack(spacing: 8) {
        seat(2, vertical: false)
        HStack(spacing: 8) {
          seat(1, vertical: true)
          GeometryReader { area in
            centre(area.size)
              .frame(width: area.size.width, height: area.size.height)
          }
          seat(3, vertical: true)
        }
        CardHand(
          cards: hand,
          playable: playable,
          picked: picked,
          // As wide as the room allows, and never so tall that the play
          // area has no room on a short screen.
          cardWidth: min(76, proxy.size.width / 5.2, proxy.size.height * 0.2),
          width: proxy.size.width,
          tap: tap,
          play: play
        )
      }
    }
    .environment(\.layoutDirection, .leftToRight)
    // The seats' names stop growing at the largest size that is not an
    // accessibility size, as the cards do. The table then needs no more
    // than 350 points, and it takes them before the lines above and below
    // it, so the hand never goes under the buttons.
    .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
    .frame(minHeight: 350)
    .layoutPriority(-1)
  }

  private func seat(_ seat: Int, vertical: Bool) -> some View {
    CardSeat(name: names[seat], count: counts[seat], note: notes[seat], vertical: vertical)
  }
}

/// A computer's seat: its name, its last bid, and its hand as a tight stack
/// of backs.
private struct CardSeat: View {
  let name: String
  let count: Int
  let note: String
  let vertical: Bool

  var body: some View {
    let width: CGFloat = 18
    let height = width * PlayingCardView.ratio
    // How much of each held back stays showing.
    let step: CGFloat = 3
    let back = PlayingCardView(card: PlayingCard(rank: 1, suit: .spades), width: width, faceDown: true)
    VStack(spacing: 2) {
      Text(name)
        .font(.caption2.weight(.bold))
        .foregroundStyle(.secondary)
      // The line is kept when empty, so a seat does not grow when it bids.
      Text(note.isEmpty ? " " : note)
        .font(.caption.weight(.heavy))
        .foregroundStyle(.tint)
      if vertical {
        VStack(spacing: step - height) {
          ForEach(0..<count, id: \.self) { _ in back }
        }
        .frame(height: height + 12 * step, alignment: .top)
      } else {
        HStack(spacing: step - width) {
          ForEach(0..<count, id: \.self) { _ in back }
        }
        .frame(width: width + 12 * step, alignment: .leading)
      }
    }
    .lineLimit(1)
    .padding(6)
    .background(Color(.tertiarySystemFill), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(note.isEmpty ? "\(name)، \(count) ورقة" : "\(name)، \(count) ورقة، \(note)")
  }
}

/// The player's hand: a fan in which each card leaves a readable strip. A
/// playable card is picked by a tap and played by a second tap, or played
/// by a drag up onto the table, as on the website's touch screens.
private struct CardHand: View {
  let cards: [PlayingCard]
  let playable: Set<String>
  let picked: String?
  let cardWidth: CGFloat
  let width: CGFloat
  let tap: (PlayingCard) -> Void
  let play: (PlayingCard) -> Void

  /// The card being dragged and how far up it is. It goes back to nil by
  /// itself when the drag ends or the system cancels it.
  @GestureState private var drag: Drag?

  private struct Drag: Equatable {
    let id: String
    let lift: CGFloat
  }

  var body: some View {
    let height = cardWidth * PlayingCardView.ratio
    let step = min(cardWidth * 0.75, (width - cardWidth) / CGFloat(max(1, cards.count - 1)))
    HStack(spacing: step - cardWidth) {
      ForEach(cards) { card in
        let isPlayable = playable.contains(card.id)
        let isDragged = drag?.id == card.id
        PlayingCardView(card: card, width: cardWidth, mark: picked == card.id ? .picked : nil)
          // While the player is to play, the cards that cannot go are
          // dimmed. A veil, not opacity: a see-through card shows the
          // cards under it.
          .overlay {
            if !playable.isEmpty, !isPlayable {
              RoundedRectangle(cornerRadius: cardWidth * 0.1, style: .continuous)
                .fill(Color(.systemBackground).opacity(0.5))
            }
          }
          .offset(y: isDragged ? drag?.lift ?? 0 : picked == card.id ? -12 : 0)
          .onTapGesture { tap(card) }
          .gesture(isPlayable ? dragGesture(card, height: height) : nil)
          .zIndex(isDragged ? 1 : 0)
          .accessibilityAddTraits(isPlayable ? .isButton : [])
          .accessibilityAction {
            if isPlayable {
              play(card)
            }
          }
      }
    }
    // Room above the cards for the one that is picked.
    .frame(width: width, height: height + 12, alignment: .bottom)
    .accessibilityElement(children: .contain)
    .accessibilityLabel("أوراقك")
  }

  /// A card dragged up by half its height or more is played.
  private func dragGesture(_ card: PlayingCard, height: CGFloat) -> some Gesture {
    DragGesture(minimumDistance: 8)
      .updating($drag) { value, drag, _ in
        drag = Drag(id: card.id, lift: min(0, value.translation.height))
      }
      .onEnded { value in
        if value.translation.height < -height / 2 {
          play(card)
        }
      }
  }
}

/// The cards on the table in a plus: the opposite seat at the top, the left
/// and right seats at the sides, the player at the bottom, and the trump,
/// when there is one, in the middle.
struct TrickView: View {
  let plays: [Play]
  /// The seat that took the trick, while it is held on the table.
  let winner: Int?
  let names: [String]
  var trump: PlayingCard.Suit?
  let size: CGSize

  var body: some View {
    let width = min(64, size.width / 3.4, size.height / (2.4 * PlayingCardView.ratio))
    let height = width * PlayingCardView.ratio
    VStack(spacing: -height * 0.3) {
      slot(2, width: width)
      HStack(spacing: width * 0.2) {
        slot(1, width: width)
        ZStack {
          if let trump {
            Image(systemName: trump.symbol)
              .font(.system(size: width * 0.5))
              .foregroundStyle(trump.isRed ? Color.red : Color.primary)
              .accessibilityLabel("الحكم \(trump.nameAr)")
          }
        }
        .frame(width: width, height: height)
        slot(3, width: width)
      }
      slot(0, width: width)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .accessibilityElement(children: .contain)
    .accessibilityLabel("الطاولة")
  }

  @ViewBuilder
  private func slot(_ seat: Int, width: CGFloat) -> some View {
    if let play = plays.first(where: { $0.seat == seat }) {
      PlayingCardView(card: play.card, width: width, large: true, mark: winner == seat ? .picked : nil)
        .transition(.scale(scale: 0.9).combined(with: .opacity))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(names[seat]): \(play.card.name)\(winner == seat ? "، الأعلى" : "")")
    } else {
      Color.clear.frame(width: width, height: width * PlayingCardView.ratio)
    }
  }
}

/// The scores in one line above a table: a label and its number, with the
/// player's side in the accent colour. When the line is too wide for the
/// text size, each label goes above its number, as in the website's score
/// boxes, so that no label or number is cut off.
struct ScoreLine: View {
  let items: [(label: String, value: Int, isMine: Bool)]

  var body: some View {
    ViewThatFits(in: .horizontal) {
      HStack(spacing: 12) {
        ForEach(items.indices, id: \.self) { index in
          HStack(spacing: 4) {
            label(index)
            value(index)
          }
          .accessibilityElement(children: .combine)
        }
      }
      HStack(spacing: 8) {
        ForEach(items.indices, id: \.self) { index in
          VStack(spacing: 2) {
            label(index)
            value(index)
          }
          .frame(maxWidth: .infinity)
          .accessibilityElement(children: .combine)
        }
      }
    }
    .font(.subheadline)
    .lineLimit(1)
    .minimumScaleFactor(0.4)
  }

  private func label(_ index: Int) -> some View {
    Text(items[index].label)
      .foregroundStyle(.secondary)
  }

  private func value(_ index: Int) -> some View {
    Text(items[index].value.signed)
      .fontWeight(.bold)
      .monospacedDigit()
      .foregroundStyle(items[index].isMine ? AnyShapeStyle(.tint) : AnyShapeStyle(.primary))
  }
}

extension View {
  /// The lines above or beside a card table. At the largest text sizes they
  /// can need more room than the table leaves them: they scroll then.
  func scrollsWhenTall() -> some View {
    ViewThatFits(in: .vertical) {
      self
      ScrollView { self }
    }
  }
}

extension Int {
  /// The number for Arabic text. The mark before it keeps a minus sign in
  /// front of the digits.
  var signed: String {
    "\u{200E}\(self)"
  }
}

extension [PlayingCard] {
  /// A hand as the player holds it: by suit, then by power.
  func sortedForHand(highFirst: Bool) -> [PlayingCard] {
    let suits = PlayingCard.Suit.allCases
    return sorted { a, b in
      let suitA = suits.firstIndex(of: a.suit) ?? 0
      let suitB = suits.firstIndex(of: b.suit) ?? 0
      if suitA != suitB {
        return suitA < suitB
      }
      return highFirst ? a.power > b.power : a.power < b.power
    }
  }
}
