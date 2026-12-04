import Foundation

// A port of the web's shared card-game kit (resources/js/Pages/Games/_lib/
// cardGames/hand.ts and trick.ts): how to read a hand, and the trick rules
// that tarneeb and trix share. Change both together. A seat is an Int, 0 to
// 3 in turn order, and seat 0 is the player. It only needs Foundation, so it
// compiles and tests off a Mac.

/// A move the rules refuse: out of turn, or a card or a bid that is not
/// legal. The website throws an error in the same places.
struct IllegalMove: Error {}

/// A card played to a trick.
struct Play: Codable, Equatable, Sendable {
  let seat: Int
  let card: PlayingCard
}

struct CompletedTrick: Codable, Equatable, Sendable {
  let plays: [Play]
  let winner: Int
}

extension PlayingCard.Suit: Codable {}

extension PlayingCard {
  /// Playing power: the ace is 14, above the king. Ranks are stored with
  /// the ace low, so anything that ranks cards goes through this.
  var power: Int {
    rank == 1 ? 14 : rank
  }

  /// The face-up card of a suit at a power.
  init(suit: Suit, power: Int) {
    self.init(rank: power == 14 ? 1 : power, suit: suit, faceUp: true)
  }
}

extension [PlayingCard] {
  /// The cards by suit, with every suit present even when it is empty.
  var bySuit: [PlayingCard.Suit: [PlayingCard]] {
    Dictionary(uniqueKeysWithValues: PlayingCard.Suit.allCases.map { suit in (suit, filter { $0.suit == suit }) })
  }

  /// The weakest card by power, the first of equals. Nil for no cards.
  var lowest: PlayingCard? {
    self.min { $0.power < $1.power }
  }

  /// The strongest card by power, the first of equals. Nil for no cards.
  var highest: PlayingCard? {
    self.max { $0.power < $1.power }
  }

  /// The sure tricks at the top of a suit: the run from the ace (A, AK,
  /// AKQ). A missing ace breaks it, because the king may not win.
  var topSequence: Int {
    let powers = Set(map(\.power))
    return (2...14).reversed().prefix { powers.contains($0) }.count
  }

  func has(_ suit: PlayingCard.Suit) -> Bool {
    contains { $0.suit == suit }
  }

  /// The web's shuffle (cards.ts): Fisher-Yates from the last card down.
  /// With a generator that gives what the web's random source gives, the
  /// deal is the same card for card. Swift's `shuffled(using:)` walks the
  /// other way.
  func webShuffled(using generator: inout some RandomNumberGenerator) -> [PlayingCard] {
    var cards = self
    for index in cards.indices.dropFirst().reversed() {
      cards.swapAt(index, Int.random(in: 0...index, using: &generator))
    }
    return cards
  }
}

/// The trick rules every game here shares.
enum Trick {
  /// Seats in turn order, from `leader`.
  static func order(from leader: Int, players: Int) -> [Int] {
    (0..<players).map { (leader + $0) % players }
  }

  static func next(after seat: Int, players: Int) -> Int {
    (seat + 1) % players
  }

  /// Four hands of thirteen, face up, from a shuffled deck: tarneeb and
  /// trix deal the same way.
  static func deal(using generator: inout some RandomNumberGenerator) -> [[PlayingCard]] {
    let deck = PlayingCard.deck().webShuffled(using: &generator).map { PlayingCard(rank: $0.rank, suit: $0.suit, faceUp: true) }
    return (0..<4).map { Array(deck[$0 * 13..<$0 * 13 + 13]) }
  }

  /// The cards a seat may play. A lead, or a game with no follow-suit rule,
  /// leaves every card legal. A seat that holds the led suit must play it,
  /// and a seat that does not may play anything.
  static func legalPlays(_ hand: [PlayingCard], led: PlayingCard.Suit?, mustFollowSuit: Bool = true) -> [PlayingCard] {
    guard let led, mustFollowSuit, hand.has(led) else { return hand }
    return hand.filter { $0.suit == led }
  }

  /// Whether `challenger` beats `incumbent`. A trump beats any plain card.
  /// Two trumps, or two cards of the led suit, go by power. A plain card of
  /// another suit never wins.
  static func beats(_ challenger: PlayingCard, _ incumbent: PlayingCard, led: PlayingCard.Suit, trump: PlayingCard.Suit?) -> Bool {
    let challengerTrumps = challenger.suit == trump
    if challengerTrumps != (incumbent.suit == trump) {
      return challengerTrumps
    }
    if challengerTrumps || (challenger.suit == led && incumbent.suit == led) {
      return challenger.power > incumbent.power
    }
    return challenger.suit == led
  }

  /// The play that takes the trick. Nil for an empty trick.
  static func winner(_ plays: [Play], trump: PlayingCard.Suit?) -> Play? {
    guard let first = plays.first else { return nil }
    return plays.dropFirst().reduce(first) { best, play in
      beats(play.card, best.card, led: first.card.suit, trump: trump) ? play : best
    }
  }
}
