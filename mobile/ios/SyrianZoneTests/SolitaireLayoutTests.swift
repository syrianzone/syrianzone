@testable import SyrianZone
import Foundation
import Testing

/// The solitaire board's geometry: it fits the space it is given, and a drop
/// lands on the pile it is over.
struct SolitaireLayoutTests {
  /// The space a board gets on a tall phone, on a wide and short window, and
  /// on something roomier than a card needs.
  static let sizes = [CGSize(width: 386, height: 620), CGSize(width: 760, height: 420), CGSize(width: 1100, height: 900)]

  /// The tallest column there can be: six hidden cards under a King-to-Ace run.
  static let tallest: [PlayingCard] = (1...6).map { PlayingCard(rank: $0, suit: .hearts) }
    + (1...13).reversed().map { PlayingCard(rank: $0, suit: .spades, faceUp: true) }

  @Test(arguments: sizes)
  func theBoardFitsTheSpaceItIsGiven(size: CGSize) {
    let layout = SolitaireLayout(fitting: size)
    var deal = Solitaire.Deal()
    deal.tableau[6] = Self.tallest
    let frames = layout.placements(deal).map(\.frame) + [layout.slot(.stock), layout.slot(.foundation(3))]
    let board = frames.reduce(frames[0]) { $0.union($1) }
    #expect(board.minX >= -0.001)
    #expect(board.maxX <= size.width + 0.001)
    #expect(board.minY >= 0)
    #expect(board.maxY <= size.height + 0.001)
    #expect(layout.card.width > 0)
    #expect(layout.card.width <= SolitaireLayout.maxCardWidth)
    #expect(abs(layout.card.height - layout.card.width * 10 / 7) < 0.001)
    // Centred: the same margin on both sides.
    #expect(abs(layout.slot(.stock).minX - (size.width - layout.slot(.tableau(6)).maxX)) < 0.001)
  }

  @Test
  func aTallPhoneIsBoundByItsWidthAndAShortWindowByItsHeight() {
    #expect(abs(SolitaireLayout(fitting: Self.sizes[0]).card.width - (386 - 24) / 7) < 0.001)
    #expect(SolitaireLayout(fitting: Self.sizes[1]).card.width < (760 - 24) / 7)
    #expect(SolitaireLayout(fitting: Self.sizes[2]).card.width == SolitaireLayout.maxCardWidth)
    #expect(SolitaireLayout(fitting: .zero).card.width == 0)
  }

  @Test
  func foundationsSitAboveTheLastFourColumns() {
    let layout = SolitaireLayout(fitting: Self.sizes[0])
    #expect(layout.slot(.stock).minX == layout.slot(.tableau(0)).minX)
    #expect(layout.slot(.waste).minX == layout.slot(.tableau(1)).minX)
    for index in 0..<4 {
      #expect(layout.slot(.foundation(index)).minX == layout.slot(.tableau(3 + index)).minX)
    }
    #expect(layout.slot(.tableau(0)).minY == layout.card.height + SolitaireLayout.rowGap)
    #expect(layout.slot(.tableau(1)).minX - layout.slot(.tableau(0)).maxX == SolitaireLayout.gap)
    #expect(layout.slot(of: .foundation(2)) == layout.slot(.foundation(2)))
    #expect(layout.slot(of: .tableau(5)) == layout.slot(.tableau(5)))
  }

  @Test
  func everyCardOfADealHasAPlace() {
    var generator = SeededGenerator(state: 9)
    var deal = Solitaire.Deal(using: &generator)
    for _ in 0..<5 {
      deal = deal.drawingStock()
    }
    let layout = SolitaireLayout(fitting: Self.sizes[0])
    let placements = layout.placements(deal)
    #expect(Set(placements.map(\.id)).count == 52)

    // Only what can be lifted has a source: the top of the waste and the
    // open card of each column.
    #expect(placements.compactMap(\.source) == [.waste] + (0..<7).map { Solitaire.Source.tableau(column: $0, cardIndex: $0) })
    for placement in placements {
      if let source = placement.source {
        #expect(deal.liftable(source)?.first == placement.card)
      }
    }
  }

  @Test
  func aColumnCascadesByTheStepOfTheCardBeingCovered() {
    let layout = SolitaireLayout(fitting: Self.sizes[0])
    var deal = Solitaire.Deal()
    deal.tableau[2] = [PlayingCard(rank: 9, suit: .clubs), PlayingCard(rank: 8, suit: .hearts, faceUp: true), PlayingCard(rank: 7, suit: .clubs, faceUp: true)]
    let frames = layout.placements(deal).map(\.frame)
    let top = layout.slot(.tableau(2))
    #expect(frames.map(\.minX) == [top.minX, top.minX, top.minX])
    #expect(abs(frames[1].minY - top.minY - layout.card.height * 0.12) < 0.001)
    #expect(abs(frames[2].minY - frames[1].minY - layout.card.height * 0.29) < 0.001)
    #expect(layout.placements(deal).map(\.order) == [0, 1, 2])
  }

  @Test
  func onlyTheLastThreeWasteCardsFanOut() {
    let layout = SolitaireLayout(fitting: Self.sizes[0])
    var deal = Solitaire.Deal()
    deal.waste = (1...5).map { PlayingCard(rank: $0, suit: .clubs, faceUp: true) }
    let placements = layout.placements(deal)
    let step = layout.card.width * 0.3
    let offsets = placements.map { ($0.frame.minX - layout.slot(.waste).minX) / step }
    for (offset, expected) in zip(offsets, [0.0, 0, 0, 1, 2]) {
      #expect(abs(offset - expected) < 0.001)
    }
    #expect(placements.map(\.source) == [nil, nil, nil, nil, .waste])
    // The fan stays clear of the first foundation.
    #expect(placements[4].frame.maxX < layout.slot(.foundation(0)).minX)
  }

  @Test
  func onlyACardLyingExactlyUnderTheNextOneIsCovered() {
    let layout = SolitaireLayout(fitting: Self.sizes[0])
    var deal = Solitaire.Deal()
    deal.stock = (1...3).map { PlayingCard(rank: $0, suit: .hearts) }
    deal.waste = (1...5).map { PlayingCard(rank: $0, suit: .clubs, faceUp: true) }
    deal.tableau[0] = [PlayingCard(rank: 9, suit: .spades), PlayingCard(rank: 8, suit: .diamonds, faceUp: true)]
    // The stock, then the waste with its last three fanned out, then a column.
    let expected = [true, true, false] + [true, true, false, false, false] + [false, false]
    #expect(layout.placements(deal).map(\.isCovered) == expected)
  }

  @Test
  func aDropLandsOnThePileItIsOver() {
    let layout = SolitaireLayout(fitting: Self.sizes[0])
    func centre(_ pile: SolitaireLayout.Pile) -> CGPoint {
      CGPoint(x: layout.slot(pile).midX, y: layout.slot(pile).midY)
    }
    for index in 0..<4 {
      #expect(layout.destination(at: centre(.foundation(index))) == .foundation(index))
    }
    for column in 0..<7 {
      #expect(layout.destination(at: centre(.tableau(column))) == .tableau(column))
      // Far down a long column is still that column.
      #expect(layout.destination(at: CGPoint(x: centre(.tableau(column)).x, y: 600)) == .tableau(column))
    }
    #expect(layout.destination(at: centre(.stock)) == nil)
    #expect(layout.destination(at: centre(.waste)) == nil)
    #expect(layout.destination(at: CGPoint(x: -40, y: 300)) == nil)
    #expect(layout.destination(at: CGPoint(x: 5000, y: 300)) == nil)
    #expect(SolitaireLayout(fitting: .zero).destination(at: .zero) == nil)
  }
}
