import Foundation

/// Where the piles and the cards of a deal sit on a board of a given size.
/// Only geometry, so the view just draws, and the maths is tested off a Mac.
/// Always left to right: a deal does not mirror in Arabic.
///
/// The top row is the stock, the waste, a gap, then the four foundations, in
/// the same seven tracks as the tableau, so each foundation sits above a
/// column. Tableau columns cascade down: a face-down card leaves a thin edge
/// showing, a face-up one leaves its index. Only the waste fans sideways.
struct SolitaireLayout: Equatable, Sendable {
  enum Pile: Equatable, Sendable {
    case stock
    case waste
    case foundation(Int)
    case tableau(Int)
  }

  /// A card where it sits.
  struct Placement: Equatable, Identifiable, Sendable {
    let card: PlayingCard
    let frame: CGRect
    /// Later cards of a pile draw over earlier ones.
    let order: Int
    /// Where the card is lifted from. Nil for a card that cannot move.
    let source: Solitaire.Source?
    /// Lies exactly under the next card of its pile.
    let isCovered: Bool

    var id: String {
      card.id
    }
  }

  /// A card's height over its width: the 7:10 of a real card.
  static let ratio: CGFloat = 10.0 / 7
  /// How much of a covered card stays showing, as a share of its height.
  /// Face-down cards sit tight so the hidden pile reads as one stack.
  static let hiddenStep: CGFloat = 0.12
  static let faceStep: CGFloat = 0.29
  /// How much of a covered waste card stays showing, as a share of its width.
  static let wasteStep: CGFloat = 0.3
  static let gap: CGFloat = 4
  static let rowGap: CGFloat = 12
  static let maxCardWidth: CGFloat = 96
  /// The tallest board there can be, in card heights: the top row, then a
  /// column of six hidden cards under a run from King to Ace. A card is sized
  /// so this fits, which means no column can ever run off the board.
  static let cardsHigh = 2 + 6 * hiddenStep + 12 * faceStep

  let card: CGSize
  /// The left edge of the first column: the board is centred in its width.
  let left: CGFloat

  init(fitting size: CGSize) {
    let byWidth = (size.width - 6 * Self.gap) / 7
    let byHeight = (size.height - Self.rowGap) / Self.cardsHigh / Self.ratio
    let width = max(0, min(byWidth, byHeight, Self.maxCardWidth))
    card = CGSize(width: width, height: width * Self.ratio)
    left = (size.width - 7 * width - 6 * Self.gap) / 2
  }

  /// The slot of a pile: where its first card sits.
  func slot(_ pile: Pile) -> CGRect {
    let (track, row) = switch pile {
    case .stock: (0, 0)
    case .waste: (1, 0)
    case .foundation(let index): (3 + index, 0)
    case .tableau(let column): (column, 1)
    }
    let origin = CGPoint(x: left + CGFloat(track) * (card.width + Self.gap), y: CGFloat(row) * (card.height + Self.rowGap))
    return CGRect(origin: origin, size: card)
  }

  /// The slot of a pile a card can be dropped on.
  func slot(of pile: Solitaire.Destination) -> CGRect {
    switch pile {
    case .foundation(let index): slot(.foundation(index))
    case .tableau(let column): slot(.tableau(column))
    }
  }

  /// Every card of the deal, each where it sits.
  func placements(_ deal: Solitaire.Deal) -> [Placement] {
    var placements: [Placement] = []
    func place(_ cards: [PlayingCard], on pile: Pile, source: (Int) -> Solitaire.Source?, shift: (Int) -> CGPoint = { _ in .zero }) {
      let slot = slot(pile)
      for (index, card) in cards.enumerated() {
        let offset = shift(index)
        placements.append(Placement(
          card: card,
          frame: slot.offsetBy(dx: offset.x, dy: offset.y),
          order: index,
          source: source(index),
          isCovered: index + 1 < cards.count && shift(index + 1) == offset
        ))
      }
    }

    place(deal.stock, on: .stock) { _ in nil }
    // The last three drawn fan out, the top one alone can move.
    place(deal.waste, on: .waste) { $0 == deal.waste.count - 1 ? .waste : nil } shift: { index in
      CGPoint(x: CGFloat(max(0, index - max(0, deal.waste.count - 3))) * card.width * Self.wasteStep, y: 0)
    }
    for (index, pile) in deal.foundations.enumerated() {
      place(pile, on: .foundation(index)) { $0 == pile.count - 1 ? .foundation(index) : nil }
    }
    for (column, cards) in deal.tableau.enumerated() {
      // Each card sits one step below the one it covers, and the step is the
      // covered card's: thin under a hidden card, wide under an open one.
      let steps = cards.map { $0.faceUp ? Self.faceStep : Self.hiddenStep }
      place(cards, on: .tableau(column)) { cards[$0].faceUp ? .tableau(column: column, cardIndex: $0) : nil } shift: { index in
        CGPoint(x: 0, y: steps.prefix(index).reduce(0, +) * card.height)
      }
    }
    return placements
  }

  /// The pile a card dropped with its centre at `point` lands on: a
  /// foundation in the top row, a column anywhere below it. The stock and the
  /// waste take nothing.
  func destination(at point: CGPoint) -> Solitaire.Destination? {
    let track = Int(((point.x - left + Self.gap / 2) / (card.width + Self.gap)).rounded(.down))
    guard card.width > 0, (0..<7).contains(track) else { return nil }
    if point.y < card.height + Self.rowGap / 2 {
      return track >= 3 ? .foundation(track - 3) : nil
    }
    return .tableau(track)
  }
}
