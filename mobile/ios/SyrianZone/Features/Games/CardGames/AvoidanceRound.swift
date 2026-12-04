import Foundation

// A port of the web's two kinds of round that trix plays (resources/js/
// Pages/Games/_lib/cardGames/avoidance.ts and shedding.ts). Change both
// together. It only needs Foundation, so it compiles and tests off a Mac.

/// Tricks with no trump, where the point is to take as little as possible.
/// The winner of a trick leads the next, and the cards each seat takes are
/// kept, so a contract can count what it cares about.
struct AvoidanceRound: Codable, Equatable, Sendable {
  var hands: [[PlayingCard]]
  var leader: Int
  var turn: Int
  /// The trick in progress, in play order.
  var trick: [Play] = []
  var history: [CompletedTrick] = []
  /// Every card each seat has taken.
  var collected: [[PlayingCard]]

  init(hands: [[PlayingCard]], leader: Int) {
    self.hands = hands
    self.leader = leader
    turn = leader
    collected = hands.map { _ in [] }
  }

  var players: Int {
    hands.count
  }

  var isComplete: Bool {
    hands.allSatisfy(\.isEmpty)
  }

  /// Tricks won, per seat.
  var tricksWon: [Int] {
    hands.indices.map { seat in history.filter { $0.winner == seat }.count }
  }

  /// The cards a seat may play. A seat may not lead `noLead` (hearts in
  /// شيخ الكبة) unless it holds nothing else.
  func legalPlays(_ seat: Int, noLead: PlayingCard.Suit? = nil) -> [PlayingCard] {
    let hand = hands[seat]
    guard trick.isEmpty else { return Trick.legalPlays(hand, led: trick[0].card.suit) }
    let open = hand.filter { $0.suit != noLead }
    return open.isEmpty ? hand : open
  }

  mutating func play(_ card: PlayingCard, by seat: Int, noLead: PlayingCard.Suit? = nil) throws {
    guard seat == turn, let held = legalPlays(seat, noLead: noLead).first(where: { $0.id == card.id }) else {
      throw IllegalMove()
    }
    hands[seat].removeAll { $0.id == card.id }
    trick.append(Play(seat: seat, card: held))
    guard trick.count == players, let winner = Trick.winner(trick, trump: nil)?.seat else {
      turn = Trick.next(after: seat, players: players)
      return
    }
    collected[winner] += trick.map(\.card)
    history.append(CompletedTrick(plays: trick, winner: winner))
    trick = []
    leader = winner
    turn = winner
  }
}

/// A domino layout: each suit grows out from a pivot rank, one card at a
/// time. Trix's positive contract uses it with the jack as the pivot. Ranks
/// go by power, so the ace sits above the king.
struct ShedLayout: Codable, Equatable, Sendable {
  /// The powers laid in each suit, in the order they were played.
  var laid: [PlayingCard.Suit: [Int]] = [:]

  /// The lowest and highest power laid in a suit, nil before its pivot.
  func run(_ suit: PlayingCard.Suit) -> ClosedRange<Int>? {
    guard let powers = laid[suit], let low = powers.min(), let high = powers.max() else { return nil }
    return low...high
  }

  /// A card may open a suit only at the pivot, or extend an open run by one.
  func canPlay(_ card: PlayingCard, pivot: Int) -> Bool {
    guard let run = run(card.suit) else { return card.power == pivot }
    return card.power == run.upperBound + 1 || card.power == run.lowerBound - 1
  }

  mutating func lay(_ card: PlayingCard, pivot: Int) throws {
    guard canPlay(card, pivot: pivot) else { throw IllegalMove() }
    laid[card.suit, default: []].append(card.power)
  }

  func legalCards(_ hand: [PlayingCard], pivot: Int) -> [PlayingCard] {
    hand.filter { canPlay($0, pivot: pivot) }
  }
}
