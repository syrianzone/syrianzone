@testable import SyrianZone
import Foundation
import Testing

/// The web's solitaire.test.ts, case for case, then the game the screen plays.
struct SolitaireEngineTests {
  static func card(_ rank: Int, _ suit: PlayingCard.Suit, faceUp: Bool = true) -> PlayingCard {
    PlayingCard(rank: rank, suit: suit, faceUp: faceUp)
  }

  /// A board with only the given tableau columns.
  static func board(_ tableau: [[PlayingCard]]) -> Solitaire.Deal {
    Solitaire.Deal(tableau: tableau + Array(repeating: [], count: 7 - tableau.count))
  }

  /// A whole suit on a foundation, Ace first.
  static func suit(_ suit: PlayingCard.Suit, upTo rank: Int = 13) -> [PlayingCard] {
    (1...rank).map { card($0, suit) }
  }

  // MARK: - Deal

  @Test(arguments: 0..<10)
  func dealsColumnsOf1To7CardsOneFaceUpEachAndA24CardStock(seed: UInt64) {
    var generator = SeededGenerator(state: seed)
    let deal = Solitaire.Deal(using: &generator)
    #expect(deal.tableau.map(\.count) == [1, 2, 3, 4, 5, 6, 7])
    #expect(deal.tableau.map { $0.count(where: \.faceUp) } == [1, 1, 1, 1, 1, 1, 1])
    #expect(deal.tableau.allSatisfy { $0.last?.faceUp == true })
    #expect(deal.stock.count == 24)
    #expect(deal.stock.allSatisfy { !$0.faceUp })
    #expect(deal.waste.isEmpty)
    #expect(deal.isWhole)
  }

  // MARK: - Liftable

  @Test
  func liftsAWholeFaceUpRunButNeverAFaceDownCard() {
    let deal = Self.board([[Self.card(13, .spades, faceUp: false), Self.card(12, .hearts), Self.card(11, .spades)]])
    #expect(deal.liftable(.tableau(column: 0, cardIndex: 1))?.map(\.rank) == [12, 11])
    #expect(deal.liftable(.tableau(column: 0, cardIndex: 0)) == nil)
    #expect(deal.liftable(.tableau(column: 0, cardIndex: 3)) == nil)
    #expect(deal.liftable(.waste) == nil)
    #expect(deal.liftable(.foundation(4)) == nil)
  }

  @Test
  func liftingATableauCardTakesTheCardsOnTopOfItAlong() {
    let five = Solitaire.Source.tableau(column: 2, cardIndex: 5)
    #expect(five.lifts(five))
    #expect(five.lifts(.tableau(column: 2, cardIndex: 6)))
    #expect(!five.lifts(.tableau(column: 2, cardIndex: 4)))
    #expect(!five.lifts(.tableau(column: 3, cardIndex: 6)))
    #expect(!five.lifts(.waste))
    #expect(Solitaire.Source.waste.lifts(.waste))
    #expect(Solitaire.Source.foundation(1).lifts(.foundation(1)))
    #expect(!Solitaire.Source.foundation(1).lifts(.foundation(2)))
  }

  // MARK: - Tableau moves

  @Test
  func stacksDescendingAndAlternatingAndFlipsTheCardItUncovers() throws {
    let deal = Self.board([[Self.card(4, .spades, faceUp: false), Self.card(5, .hearts)], [Self.card(6, .clubs)]])
    let from = Solitaire.Source.tableau(column: 0, cardIndex: 1)
    #expect(deal.canMove(from, to: .tableau(1)))
    let next = try #require(deal.moving(from, to: .tableau(1)))
    #expect(next.tableau[0].count == 1)
    // The 4 of spades was uncovered.
    #expect(next.tableau[0][0].faceUp)
    #expect(next.tableau[1].map(\.rank) == [6, 5])
    #expect(deal.moving(from, to: .tableau(2)) == nil)
  }

  @Test
  func onlyAKingStartsAnEmptyColumn() {
    let king = Self.board([[Self.card(13, .spades)]])
    #expect(king.canMove(.tableau(column: 0, cardIndex: 0), to: .tableau(1)))
    let five = Self.board([[Self.card(5, .spades)]])
    #expect(!five.canMove(.tableau(column: 0, cardIndex: 0), to: .tableau(1)))
  }

  // MARK: - Foundations

  @Test
  func foundationsBuildUpBySuitAceFirst() {
    var deal = Self.board([])
    deal.waste = [Self.card(3, .spades)]
    // No 2 yet.
    #expect(!deal.canMove(.waste, to: .foundation(0)))
    deal.foundations[0] = [Self.card(1, .spades), Self.card(2, .spades)]
    #expect(deal.canMove(.waste, to: .foundation(0)))
    #expect(!deal.canMove(.waste, to: .foundation(1)))
  }

  // MARK: - Stock

  @Test
  func drawsTheTopStockCardFaceUpThenRecyclesTheWaste() {
    var deal = Self.board([])
    deal.stock = [Self.card(1, .spades, faceUp: false), Self.card(2, .hearts, faceUp: false)]
    let drawn = deal.drawingStock()
    #expect(drawn.waste.map(\.rank) == [2])
    #expect(drawn.waste[0].faceUp)
    #expect(drawn.stock.map(\.rank) == [1])

    // Draws the 1, so the stock is empty. Then there is nothing to draw, so
    // the waste turns back over.
    let recycled = drawn.drawingStock().drawingStock()
    #expect(recycled.stock.map(\.rank) == [1, 2])
    #expect(recycled.stock.allSatisfy { !$0.faceUp })
    #expect(recycled.waste.isEmpty)
    #expect(deal.canDraw)
    #expect(!Self.board([]).canDraw)
  }

  // MARK: - Hints and sending up

  @Test
  func offersNoMoveFromOneFoundationToAnother() {
    var deal = Self.board([[Self.card(2, .hearts)]])
    deal.foundations[0] = [Self.card(1, .spades)]
    #expect(deal.canMove(.foundation(0), to: .foundation(1)))
    // The Ace can go back down on the red 2, and nowhere else.
    #expect(deal.availableMoves == [Solitaire.Move(from: .foundation(0), to: .tableau(0))])
  }

  @Test
  func sendsUpWhatIsSafeToSend() {
    let aces = Self.board(PlayingCard.Suit.allCases.map { [Self.card(1, $0)] })
    #expect(aces.autoMoved().foundations.map(\.count).sorted() == [1, 1, 1, 1])

    // The black foundations are not level, so the 2 of hearts stays down
    // until they are.
    var uneven = Self.board([[Self.card(2, .hearts)]])
    uneven.foundations = [Self.suit(.spades, upTo: 2), [Self.card(1, .hearts)], [], []]
    #expect(uneven.autoMoved() == uneven)
    uneven.foundations[2] = Self.suit(.clubs, upTo: 2)
    #expect(uneven.autoMoved().foundations[1].map(\.rank) == [1, 2])
  }

  // MARK: - Game

  @Test
  func aTapPicksACardAndATapOnAnotherPileMovesIt() {
    var game = Solitaire.Game(deal: Self.board([[Self.card(4, .spades, faceUp: false), Self.card(5, .hearts)], [Self.card(6, .clubs)], []]))
    let five = Solitaire.Source.tableau(column: 0, cardIndex: 1)
    game.tap(five)
    #expect(game.selection == five)
    #expect(game.moves == 0)

    // An empty column takes only a King: the 5 stays picked.
    game.tap(empty: .tableau(2))
    #expect(game.selection == five)

    game.tap(.tableau(column: 1, cardIndex: 0))
    #expect(game.deal.tableau[1].map(\.rank) == [6, 5])
    #expect(game.selection == nil)
    #expect(game.moves == 1)
    #expect(game.history.count == 1)

    game.undo()
    #expect(game.deal.tableau[0].map(\.faceUp) == [false, true])
    #expect(game.moves == 0)
    #expect(game.history.isEmpty)
  }

  @Test
  func aTapOnACardThatCannotTakeThePickPicksItInstead() {
    var game = Solitaire.Game(deal: Self.board([[Self.card(5, .hearts)], [Self.card(9, .clubs)]]))
    game.tap(.tableau(column: 0, cardIndex: 0))
    game.tap(.tableau(column: 1, cardIndex: 0))
    #expect(game.selection == .tableau(column: 1, cardIndex: 0))
    #expect(game.moves == 0)
  }

  @Test
  func aSecondTapSendsThePickToAFoundationOrPutsItDown() {
    var game = Solitaire.Game(deal: Self.board([[Self.card(1, .hearts)], [Self.card(7, .clubs)]]))
    game.tap(.tableau(column: 0, cardIndex: 0))
    game.tap(.tableau(column: 0, cardIndex: 0))
    #expect(game.deal.foundations[0].map(\.id) == ["H1"])
    #expect(game.moves == 1)

    // The 7 has no foundation to go to: the second tap puts it down.
    game.tap(.tableau(column: 1, cardIndex: 0))
    game.tap(.tableau(column: 1, cardIndex: 0))
    #expect(game.selection == nil)
    #expect(game.moves == 1)

    // An Ace already up does not hop to the next empty foundation.
    game.tap(.foundation(0))
    #expect(game.selection == .foundation(0))
    game.tap(.foundation(0))
    #expect(game.selection == nil)
    #expect(game.deal.foundations.map(\.count) == [1, 0, 0, 0])
    #expect(game.moves == 1)
  }

  @Test
  func theStockCountsAsAMoveAndCanBeUndone() {
    var deal = Self.board([])
    deal.stock = [Self.card(1, .spades, faceUp: false)]
    var game = Solitaire.Game(deal: deal)
    game.drawStock()
    #expect(game.deal.waste.map(\.id) == ["S1"])
    #expect(game.moves == 1)
    game.tap(.waste)
    #expect(game.selection == .waste)
    game.undo()
    #expect(game.deal == deal)
    #expect(game.selection == nil)

    var empty = Solitaire.Game(deal: Self.board([]))
    empty.drawStock()
    #expect(empty.moves == 0)
    #expect(empty.history.isEmpty)
  }

  @Test
  func aHintPrefersAMoveThatReachesAFoundation() {
    var game = Solitaire.Game(deal: Self.board([[Self.card(5, .hearts)], [Self.card(6, .clubs)], [Self.card(1, .spades)]]))
    game.showHint()
    #expect(game.hint == Solitaire.Move(from: .tableau(column: 2, cardIndex: 0), to: .foundation(0)))
    #expect(game.selection == .tableau(column: 2, cardIndex: 0))

    var stuck = Solitaire.Game(deal: Self.board([[Self.card(5, .hearts)]]))
    stuck.selection = .tableau(column: 0, cardIndex: 0)
    stuck.showHint()
    #expect(stuck.hint == nil)
    #expect(stuck.selection == .tableau(column: 0, cardIndex: 0))
    #expect(stuck.isStuck)
    #expect(!stuck.canFinish)
  }

  @Test
  func finishingSendsUpEverySafeCardInOneStep() {
    var game = Solitaire.Game(deal: Self.board(PlayingCard.Suit.allCases.map { [Self.card(1, $0)] }))
    #expect(game.canFinish)
    game.finish()
    #expect(game.deal.foundations.map(\.count).sorted() == [1, 1, 1, 1])
    #expect(game.moves == 4)
    #expect(game.history.count == 1)
    game.finish()
    #expect(game.history.count == 1)
  }

  @Test
  func undoingAFinishTakesBackEveryMoveItCounted() {
    var game = Solitaire.Game(deal: Self.board(PlayingCard.Suit.allCases.map { [Self.card(1, $0)] }))
    game.finish()
    #expect(game.moves == 4)
    game.undo()
    #expect(game.moves == 0)
    #expect(game.deal.foundations.allSatisfy { $0.isEmpty })
  }

  @Test
  func finishingIsOfferedOnlyWhenItWouldSendACardUp() {
    // The Ace of hearts can go up, but the black foundations are not level,
    // so it is not sent up for the player.
    var deal = Self.board([])
    deal.foundations[0] = [Self.card(1, .spades)]
    deal.waste = [Self.card(1, .hearts)]
    var game = Solitaire.Game(deal: deal)
    #expect(deal.canMove(.waste, to: .foundation(1)))
    #expect(deal.safeFoundationMove == nil)
    #expect(!game.canFinish)
    game.finish()
    #expect(game.deal == deal)
    #expect(game.moves == 0)

    // Level again: the button is there, and it does what it says.
    deal.foundations[2] = [Self.card(1, .clubs)]
    game = Solitaire.Game(deal: deal)
    #expect(deal.safeFoundationMove == Solitaire.Move(from: .waste, to: .foundation(1)))
    #expect(game.canFinish)
    game.finish()
    #expect(game.deal.foundations[1].map(\.id) == ["H1"])
    #expect(!game.canFinish)
  }

  @Test
  func theClockStopsWhenTheGameIsWon() {
    var deal = Self.board([[Self.card(13, .clubs)]])
    deal.foundations = [Self.suit(.spades), Self.suit(.hearts), Self.suit(.diamonds), Self.suit(.clubs, upTo: 12)]
    var game = Solitaire.Game(deal: deal)
    game.tick()
    #expect(game.elapsed == 1)
    #expect(!game.isWon)
    #expect(!game.isStuck)

    game.tap(.tableau(column: 0, cardIndex: 0))
    game.tap(.tableau(column: 0, cardIndex: 0))
    #expect(game.isWon)
    #expect(!game.canFinish)
    game.tick()
    #expect(game.elapsed == 1)
  }

  @Test
  func historyKeepsTheLast100Deals() {
    var deal = Self.board([])
    deal.stock = [Self.card(1, .spades, faceUp: false)]
    var game = Solitaire.Game(deal: deal)
    for _ in 0..<150 {
      game.drawStock()
    }
    #expect(game.history.count == 100)
    #expect(game.moves == 150)
  }

  @Test
  func aGameSurvivesBeingSavedAndADamagedOneIsNoticed() throws {
    var generator = SeededGenerator(state: 42)
    var game = Solitaire.Game(using: &generator)
    game.drawStock()
    game.tap(.waste)
    game.showHint()
    game.tick()
    let data = try JSONEncoder().encode(game)
    let restored = try JSONDecoder().decode(Solitaire.Game.self, from: data)
    #expect(game.selection != nil)
    #expect(restored.selection == nil)
    #expect(restored.hint == nil)
    #expect((restored.deal, restored.history, restored.moves, restored.elapsed) == (game.deal, game.history, 1, 1))
    #expect(restored.isWhole)

    var damaged = game
    damaged.history[0].stock.removeLast()
    #expect(!damaged.isWhole)
    damaged = game
    damaged.deal.waste[0] = damaged.deal.stock[0]
    #expect(!damaged.isWhole)
  }
}
