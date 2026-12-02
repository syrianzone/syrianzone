import SwiftUI

/// The solitaire table: the empty slots, then every card where
/// `SolitaireLayout` puts it. All 52 cards are always drawn, each one view
/// with the card's identity, so a move is a card sliding from one pile to
/// another. A card moves by a tap on it and then on where it goes, or by
/// dragging it there. The table never mirrors: a deal reads left to right in
/// Arabic too.
struct SolitaireBoard: View {
  let game: Solitaire.Game
  let send: (SolitaireFeature.Action) -> Void

  /// The cards being dragged and how far they have gone. It goes back to nil
  /// by itself when the drag ends or the system cancels it, so a card can
  /// never be left hanging away from its pile.
  @GestureState private var drag: Drag?
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  private struct Drag: Equatable {
    let source: Solitaire.Source
    let translation: CGSize
  }

  var body: some View {
    GeometryReader { proxy in
      let layout = SolitaireLayout(fitting: proxy.size)
      ZStack {
        slots(layout)
        ForEach(layout.placements(game.deal)) { placement in
          card(placement, layout)
        }
      }
    }
    .environment(\.layoutDirection, .leftToRight)
    .accessibilityElement(children: .contain)
    .accessibilityLabel("طاولة سوليتير")
  }

  // MARK: - Cards

  private func card(_ placement: SolitaireLayout.Placement, _ layout: SolitaireLayout) -> some View {
    let isDragged = placement.source.map { drag?.source.lifts($0) == true } ?? false
    let isPicked = placement.source.map { game.selection?.lifts($0) == true } ?? false
    let isHintTarget = game.hint.flatMap { game.deal.top(of: $0.to) } == placement.card
    return PlayingCardView(
      card: placement.card,
      width: layout.card.width,
      // Pips are too fine to read on a card the width of a phone column.
      large: layout.card.width < 80,
      mark: isPicked ? .picked : isHintTarget ? .target : nil,
      isFlat: placement.isCovered
    )
    // Under the drag gesture, not over it: the drag is then measured from
    // where the card lay, not from the card as it moves.
    .offset(isDragged ? drag?.translation ?? .zero : .zero)
    // A card let go slides to where it lands, or back to its pile.
    .animation(reduceMotion ? nil : .snappy(duration: 0.2), value: isDragged)
    .onTapGesture { tap(placement) }
    .gesture(placement.source.map { dragGesture($0, from: placement.frame, layout) })
    .accessibilityValue(placement.source.map { pileName($0) } ?? "")
    .accessibilityAddTraits(isPicked ? [.isButton, .isSelected] : .isButton)
    .accessibilityAction { tap(placement) }
    .accessibilityHidden(placement.source == nil)
    // A card that cannot move lets the tap through to the slot under it.
    .allowsHitTesting(placement.source != nil)
    .position(x: placement.frame.midX, y: placement.frame.midY)
    .zIndex(Double(placement.order) + (isDragged ? 100 : 0))
  }

  private func tap(_ placement: SolitaireLayout.Placement) {
    if let source = placement.source {
      send(.cardTapped(source))
    }
  }

  /// Dragging a card takes the cards on top of it along. They land on the
  /// pile under the centre of the card that was picked up.
  private func dragGesture(_ source: Solitaire.Source, from frame: CGRect, _ layout: SolitaireLayout) -> some Gesture {
    DragGesture(minimumDistance: 8)
      .updating($drag) { value, drag, _ in
        drag = Drag(source: source, translation: value.translation)
      }
      .onEnded { value in
        let centre = CGPoint(x: frame.midX + value.translation.width, y: frame.midY + value.translation.height)
        if let pile = layout.destination(at: centre) {
          send(.dropped(source, pile))
        }
      }
  }

  private func pileName(_ source: Solitaire.Source) -> String {
    switch source {
    case .waste: "الأوراق المسحوبة"
    case .foundation(let index): "الأساس \(index + 1)"
    case .tableau(let column, _): "العمود \(column + 1)"
    }
  }

  // MARK: - Slots

  @ViewBuilder
  private func slots(_ layout: SolitaireLayout) -> some View {
    let stock = layout.slot(.stock)
    let waste = layout.slot(.waste)
    let deal = game.deal

    // Under the stock's cards, which let the tap through.
    Button { send(.stockTapped) } label: {
      SolitaireSlot(size: layout.card, symbol: deal.waste.isEmpty ? nil : "arrow.clockwise")
    }
    .buttonStyle(.plain)
    .disabled(!deal.canDraw)
    .accessibilityLabel(deal.stock.isEmpty ? "اقلب الأوراق المسحوبة إلى المخزون" : "اسحب من المخزون")
    .accessibilityValue("\(deal.stock.count) ورقة")
    .position(x: stock.midX, y: stock.midY)

    if !deal.stock.isEmpty {
      Text("\(deal.stock.count)")
        .font(.system(size: layout.card.width * 0.3, weight: .heavy, design: .rounded).monospacedDigit())
        .foregroundStyle(.white)
        .shadow(color: .black.opacity(0.5), radius: 1, y: 1)
        .position(x: stock.midX, y: stock.midY)
        .zIndex(60)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    SolitaireSlot(size: layout.card)
      .position(x: waste.midX, y: waste.midY)
      .accessibilityHidden(true)

    ForEach(0..<4, id: \.self) { index in
      pile(.foundation(index), name: "الأساس \(index + 1)", symbol: PlayingCard.Suit.allCases[index].symbol, layout)
    }
    ForEach(0..<7, id: \.self) { column in
      pile(.tableau(column), name: "العمود \(column + 1)", symbol: nil, layout)
    }
  }

  /// The slot of a pile a card can land on. It takes taps and is read out
  /// only while the pile is empty: after that its top card stands for it.
  private func pile(_ pile: Solitaire.Destination, name: String, symbol: String?, _ layout: SolitaireLayout) -> some View {
    let frame = layout.slot(of: pile)
    let isEmpty = game.deal.top(of: pile) == nil
    return SolitaireSlot(size: layout.card, symbol: symbol, isTarget: isEmpty && game.hint?.to == pile)
      .onTapGesture { send(.pileTapped(pile)) }
      .accessibilityElement()
      .accessibilityLabel("\(name)، فارغ")
      .accessibilityAddTraits(.isButton)
      .accessibilityAction { send(.pileTapped(pile)) }
      .accessibilityHidden(!isEmpty)
      .position(x: frame.midX, y: frame.midY)
  }
}

/// An empty pile: the outline a card would land in.
private struct SolitaireSlot: View {
  let size: CGSize
  var symbol: String?
  /// A hint says to move a card here.
  var isTarget = false

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: size.width * 0.1, style: .continuous)
    ZStack {
      shape.fill(Color(.tertiarySystemFill))
      if let symbol {
        Image(systemName: symbol)
          .font(.system(size: size.width * 0.3, weight: .semibold))
          .foregroundStyle(.tertiary)
      }
      shape.strokeBorder(
        isTarget ? AnyShapeStyle(Color.accentColor) : AnyShapeStyle(.tertiary),
        style: StrokeStyle(lineWidth: isTarget ? 3 : 1, dash: [5, 3])
      )
    }
    .frame(width: size.width, height: size.height)
    .contentShape(Rectangle())
  }
}
