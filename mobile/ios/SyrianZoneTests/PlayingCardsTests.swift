@testable import SyrianZone
import Foundation
import Testing

/// SplitMix64: the same shuffles and the same spawns for the same seed.
struct SeededGenerator: RandomNumberGenerator {
  var state: UInt64

  mutating func next() -> UInt64 {
    state &+= 0x9E37_79B9_7F4A_7C15
    var mixed = state
    mixed = (mixed ^ (mixed >> 30)) &* 0xBF58_476D_1CE4_E5B9
    mixed = (mixed ^ (mixed >> 27)) &* 0x94D0_49BB_1331_11EB
    return mixed ^ (mixed >> 31)
  }
}

/// The web's cards.test.ts, case for case.
struct PlayingCardsTests {
  // MARK: - Deck

  @Test
  func deckIsAFull52CardDeck() {
    let deck = PlayingCard.deck()
    #expect(deck.count == 52)
    #expect(Set(deck.map(\.id)).count == 52)
    #expect(deck.allSatisfy { (1...PlayingCard.ranks).contains($0.rank) })
    #expect(Set(deck.map(\.suit)) == Set(PlayingCard.Suit.allCases))
  }

  @Test
  func deckIsFaceDown() {
    #expect(PlayingCard.deck().allSatisfy { !$0.faceUp })
  }

  // MARK: - Shuffle

  @Test
  func shuffleKeepsEveryCardAndDoesNotTouchTheInput() {
    let deck = PlayingCard.deck()
    let copy = deck
    var generator = SeededGenerator(state: 5)
    let shuffled = deck.shuffled(using: &generator)
    #expect(shuffled.count == 52)
    #expect(Set(shuffled.map(\.id)) == Set(deck.map(\.id)))
    #expect(shuffled != deck)
    #expect(deck == copy)
  }

  @Test
  func shuffleIsTheSameForTheSameSeed() {
    var first = SeededGenerator(state: 25)
    var second = SeededGenerator(state: 25)
    #expect(PlayingCard.deck().shuffled(using: &first) == PlayingCard.deck().shuffled(using: &second))
  }

  // MARK: - Labels and colours

  @Test
  func everyRankAndSuitHasALabel() {
    #expect(PlayingCard(rank: 1, suit: .spades).rankLabel == "A")
    #expect(PlayingCard(rank: 11, suit: .spades).rankLabel == "J")
    #expect(PlayingCard(rank: 13, suit: .spades).rankLabel == "K")
    #expect(PlayingCard.Suit.allCases.map(\.rawValue) == ["S", "H", "D", "C"])
    #expect(PlayingCard.Suit.allCases.map(\.symbol) == ["suit.spade.fill", "suit.heart.fill", "suit.diamond.fill", "suit.club.fill"])
    #expect(PlayingCard(rank: 10, suit: .hearts).name == "10 كبة")
  }

  @Test
  func heartsAndDiamondsAreRed() {
    #expect(PlayingCard(rank: 1, suit: .hearts).isRed)
    #expect(PlayingCard(rank: 1, suit: .diamonds).isRed)
    #expect(!PlayingCard(rank: 1, suit: .spades).isRed)
    #expect(!PlayingCard(rank: 1, suit: .clubs).isRed)
  }

  @Test
  func jackQueenAndKingAreCourtCards() {
    #expect(!PlayingCard(rank: 10, suit: .spades).isCourt)
    #expect(PlayingCard(rank: 11, suit: .spades).isCourt)
    #expect(PlayingCard(rank: 13, suit: .spades).isCourt)
  }

  // MARK: - Pips

  @Test(arguments: 2...10)
  func eachNumberCardHasItsNumberOfPips(rank: Int) {
    #expect(PlayingCard.pips[rank]?.count == rank)
  }

  @Test
  func everyPipIsInsideTheCard() {
    #expect(PlayingCard.pips.count == 9)
    for pip in PlayingCard.pips.values.joined() {
      #expect((0...100).contains(pip.x))
      #expect((0...100).contains(pip.y))
    }
  }

  @Test
  func everythingBelowTheMiddleLineIsMirrored() {
    for pip in PlayingCard.pips.values.joined() {
      #expect(pip.flip == (pip.y > 50))
    }
  }

  @Test
  func theNineHasOneCentrePipAndTheTenHasTwo() throws {
    let nine = try #require(PlayingCard.pips[9])
    let ten = try #require(PlayingCard.pips[10])
    #expect(nine.filter { $0.x == 50 } == [PlayingCard.Pip(x: 50, y: 50)])
    #expect(ten.count(where: { $0.x == 50 }) == 2)
    // The outer field is shared, so the 9 and the 10 differ only in the centre.
    #expect(nine.filter { $0.x != 50 } == ten.filter { $0.x != 50 })
    #expect(nine.count(where: { $0.x != 50 }) == 8)
  }

  // MARK: - Storage

  @Test
  func everyCardSurvivesBeingSaved() throws {
    var cards = PlayingCard.deck()
    cards += cards.map { PlayingCard(rank: $0.rank, suit: $0.suit, faceUp: true) }
    let data = try JSONEncoder().encode(cards)
    #expect(try JSONDecoder().decode([PlayingCard].self, from: data) == cards)
    #expect(throws: DecodingError.self) {
      try JSONDecoder().decode([PlayingCard].self, from: Data("[104]".utf8))
    }
  }
}
