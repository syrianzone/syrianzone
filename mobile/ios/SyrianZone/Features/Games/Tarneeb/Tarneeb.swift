import Foundation

// A port of the web's tarneeb rules (resources/js/Pages/Games/_lib/tarneeb.ts
// and tarneebAi.ts) and of the match flow in its screen (Tarneeb.tsx). Change
// both together. Four seats in two partnerships, an auction for the contract,
// a trump that the declarer names, then thirteen tricks. The auction, the
// trick and the match come from the shared kit in CardGames. It only needs
// Foundation, so it compiles and tests off a Mac.

enum Tarneeb {
  static let players = 4
  /// Cards each seat is dealt, which is also the number of tricks in a round.
  static let handSize = 13
  /// Partnerships: seats 0 and 2 against 1 and 3.
  static let teams = [[0, 2], [1, 3]]
  /// The player's seat. The other three are the computer's.
  static let human = 0

  static func team(of seat: Int) -> Int {
    seat % 2
  }

  /// The numbers that tables play differently. Each is an option, as on the
  /// website, with the website's values.
  struct Options: Codable, Equatable, Sendable {
    /// Points a team must reach to win the match.
    var target = 41
    var minBid = 7
    var maxBid = 13
    /// The bid that means every trick (kaboot).
    var kaboot = 13
    /// Points for a made kaboot.
    var kabootMade = 26
    /// Points the declarer's team loses for a failed kaboot.
    var kabootLoss = 16
    /// The defenders score this many times their own tricks when a kaboot fails.
    var kabootDefence = 2
    /// Bonus for all thirteen tricks on a bid short of kaboot.
    var sweepBonus = 3
  }

  enum Phase: String, Codable, Sendable {
    case bidding, trump, playing, complete
  }

  struct Round: Codable, Equatable, Sendable {
    var options = Options()
    var dealer = 0
    /// The four hands, by seat.
    var hands: [[PlayingCard]]
    var auction: Auction
    var phase = Phase.bidding
    var trump: PlayingCard.Suit?
    var declarer: Int?
    /// The seat on turn, nil once the round is complete.
    var turn: Int?
    /// The trick in progress, in play order.
    var trick: [Play] = []
    /// Tricks won so far, per team.
    var tricks = [0, 0]
    var history: [CompletedTrick] = []
  }

  /// The match and its round as the screen plays them: what the device keeps.
  struct Table: Codable, Equatable, Sendable {
    var match: CardMatch
    var round: Round
    /// A finished trick stays on the table until the player goes on.
    var isHeld = false
  }

  /// Points per team for a finished contract. The contract team scores the
  /// tricks it took when it makes the bid, and the defenders score the bid
  /// when it fails. A made kaboot scores `kabootMade`. A failed one costs
  /// the declarer `kabootLoss`, and the defenders score `kabootDefence` times
  /// their tricks. All thirteen tricks on a lower bid add `sweepBonus`.
  static func score(bid: Int, declarerTeam: Int, tricks: [Int], options: Options = Options()) -> [Int] {
    var points = [0, 0]
    let defenders = 1 - declarerTeam
    let taken = tricks[declarerTeam]
    let kaboot = bid >= options.kaboot
    if taken >= bid {
      points[declarerTeam] = kaboot ? options.kabootMade : taken >= handSize ? taken + options.sweepBonus : taken
    } else if kaboot {
      points[declarerTeam] = -options.kabootLoss
      points[defenders] = options.kabootDefence * tricks[defenders]
    } else {
      points[defenders] = bid
    }
    return points
  }
}

// MARK: - The round

extension Tarneeb.Round {
  /// A new deal on dealt hands. The auction opens to the dealer's left.
  init(options: Tarneeb.Options = .init(), dealer: Int = 0, hands: [[PlayingCard]]) {
    let order = Trick.order(from: Trick.next(after: dealer, players: Tarneeb.players), players: Tarneeb.players)
    let auction = try! Auction(order: order, minimum: options.minBid, maximum: options.maxBid)
    self.init(options: options, dealer: dealer, hands: hands, auction: auction, turn: auction.seat)
  }

  /// The bids the seat on turn may make, none outside the auction.
  var legalBids: [Int] {
    phase == .bidding ? auction.legalBids : []
  }

  mutating func bid(_ value: Int, by seat: Int) throws {
    guard phase == .bidding else { throw IllegalMove() }
    try auction.bid(value, by: seat)
    afterAuction()
  }

  mutating func pass(by seat: Int) throws {
    guard phase == .bidding else { throw IllegalMove() }
    try auction.pass(by: seat)
    afterAuction()
  }

  private mutating func afterAuction() {
    if !auction.isComplete {
      turn = auction.seat
    } else if let winner = auction.declarer {
      phase = .trump
      declarer = winner
      turn = winner
    } else {
      // Everyone passed: the deal is thrown in and nobody scores.
      phase = .complete
      turn = nil
    }
  }

  /// The declarer names the trump and leads the first trick.
  mutating func chooseTrump(_ suit: PlayingCard.Suit, by seat: Int) throws {
    guard phase == .trump, seat == declarer else { throw IllegalMove() }
    phase = .playing
    trump = suit
  }

  func legalPlays(_ seat: Int) -> [PlayingCard] {
    guard phase == .playing, seat == turn else { return [] }
    return Trick.legalPlays(hands[seat], led: trick.first?.card.suit)
  }

  mutating func play(_ card: PlayingCard, by seat: Int) throws {
    guard let held = legalPlays(seat).first(where: { $0.id == card.id }) else { throw IllegalMove() }
    hands[seat].removeAll { $0.id == card.id }
    trick.append(Play(seat: seat, card: held))
    guard trick.count == Tarneeb.players, let winner = Trick.winner(trick, trump: trump)?.seat else {
      turn = Trick.next(after: seat, players: Tarneeb.players)
      return
    }
    // The fourth card decides the trick, and its winner leads the next.
    tricks[Tarneeb.team(of: winner)] += 1
    history.append(CompletedTrick(plays: trick, winner: winner))
    trick = []
    let isOver = hands.allSatisfy(\.isEmpty)
    phase = isOver ? .complete : .playing
    turn = isOver ? nil : winner
  }

  /// The auction passed out and the deal must be thrown in.
  var isRedeal: Bool {
    phase == .complete && declarer == nil
  }

  /// The round's points per team. Nil when the round is not a played contract.
  var score: [Int]? {
    guard phase == .complete, let declarer, let bid = auction.highBid else { return nil }
    return Tarneeb.score(bid: bid, declarerTeam: Tarneeb.team(of: declarer), tricks: tricks, options: options)
  }
}

// MARK: - The table

extension Tarneeb.Table {
  /// A new match and its first deal.
  init(using generator: inout some RandomNumberGenerator) {
    let options = Tarneeb.Options()
    let match = try! CardMatch(players: Tarneeb.players, units: Tarneeb.teams, target: options.target)
    self.init(match: match, round: Tarneeb.Round(options: options, dealer: match.dealer, hands: Trick.deal(using: &generator)))
  }

  /// The cards the player may play now: none while a trick is held.
  var playable: [PlayingCard] {
    isHeld ? [] : round.legalPlays(Tarneeb.human)
  }

  /// The computer's seat on turn, nil while the table waits for the player.
  var computerSeat: Int? {
    guard !isHeld, let turn = round.turn, turn != Tarneeb.human else { return nil }
    return turn
  }

  /// Plays a card. A trick that is not the round's last stays on the table
  /// until the player goes on.
  mutating func play(_ card: PlayingCard, by seat: Int) throws {
    guard !isHeld else { throw IllegalMove() }
    let done = round.history.count
    try round.play(card, by: seat)
    isHeld = round.phase == .playing && round.history.count > done
  }

  /// The computer's seat on turn bids, names the trump or plays.
  mutating func playComputer() throws {
    guard let seat = computerSeat else { throw IllegalMove() }
    switch round.phase {
    case .bidding:
      if let value = Tarneeb.chooseBid(round, seat: seat) {
        try round.bid(value, by: seat)
      } else {
        try round.pass(by: seat)
      }
    case .trump:
      try round.chooseTrump(Tarneeb.bestTrump(round.hands[seat]).trump, by: seat)
    case .playing:
      guard let card = Tarneeb.choosePlay(round, seat: seat) else { throw IllegalMove() }
      try play(card, by: seat)
    case .complete:
      throw IllegalMove()
    }
  }

  /// Scores the finished round and deals `hands` for the next one, unless
  /// the match is over. A thrown-in deal scores nothing.
  mutating func nextRound(hands: [[PlayingCard]]) throws {
    guard round.phase == .complete, !match.isOver else { throw IllegalMove() }
    try match.apply(round.score ?? [0, 0])
    isHeld = false
    if !match.isOver {
      round = Tarneeb.Round(options: round.options, dealer: match.dealer, hands: hands)
    }
  }

  /// Whether the table can be played. A damaged save fails this.
  var isWhole: Bool {
    let plays = round.history.flatMap(\.plays) + round.trick
    let ids = round.hands.joined().map(\.id) + plays.map(\.card.id)
    let seats = [round.dealer, match.dealer] + [round.turn, round.declarer, round.auction.highSeat].compactMap(\.self)
      + round.auction.order + plays.map(\.seat) + round.history.map(\.winner)
    return round.hands.count == Tarneeb.players && ids.count == 52 && Set(ids).count == 52
      && seats.allSatisfy { (0..<Tarneeb.players).contains($0) }
      && round.auction.order.indices.contains(round.auction.turn)
      && round.tricks.count == 2 && match.scores.count == 2 && match.units == Tarneeb.teams
  }
}

// MARK: - The computer's play

/// Not a search: a readable set of table habits, as on the website. Bid on
/// the tricks the hand can plausibly take, name the suit that counts most,
/// and win the trick cheaply without robbing the partner.
extension Tarneeb {
  /// The tricks a hand can plausibly take with `trump`: every trump counts,
  /// and in the other suits only the run from the ace. It counts a little
  /// high on purpose: a seat that bids only its sure tricks never reaches
  /// the table's minimum.
  static func estimateTricks(_ hand: [PlayingCard], trump: PlayingCard.Suit) -> Int {
    let bySuit = hand.bySuit
    let tricks = PlayingCard.Suit.allCases.reduce(0) { sum, suit in
      let cards = bySuit[suit, default: []]
      return sum + (suit == trump ? cards.count : cards.topSequence)
    }
    return min(handSize, tricks)
  }

  /// The trump with the highest estimate. On a tie the longer suit wins, and
  /// then the first in suit order.
  static func bestTrump(_ hand: [PlayingCard]) -> (trump: PlayingCard.Suit, tricks: Int) {
    let ranked = PlayingCard.Suit.allCases.map { suit in
      (trump: suit, tricks: estimateTricks(hand, trump: suit), length: hand.filter { $0.suit == suit }.count)
    }
    let best = ranked.max { ($0.tricks, $0.length) < ($1.tricks, $1.length) } ?? ranked[0]
    return (best.trump, best.tricks)
  }

  /// A bid for the seat on turn, or nil to pass.
  static func chooseBid(_ round: Round, seat: Int) -> Int? {
    guard let lowest = round.legalBids.first else { return nil }
    let value = min(round.options.maxBid, bestTrump(round.hands[seat]).tricks)
    return value >= lowest ? value : nil
  }

  /// A legal card for the seat on turn, nil when it has none.
  static func choosePlay(_ round: Round, seat: Int) -> PlayingCard? {
    let legal = round.legalPlays(seat)
    guard legal.count > 1 else { return legal.first }
    let trump = round.trump
    guard let led = round.trick.first?.card.suit, let current = Trick.winner(round.trick, trump: trump) else {
      // A lead: an ace outside trump, or else the lowest plain card.
      if let ace = legal.first(where: { $0.rank == 1 && $0.suit != trump }) {
        return ace
      }
      let plain = legal.filter { $0.suit != trump }
      return (plain.isEmpty ? legal : plain).lowest
    }
    let partner = (seat + 2) % players
    if current.seat == partner, current.card.suit == trump || current.card.power >= 12 {
      return legal.lowest
    }
    let winning = legal.filter { Trick.beats($0, current.card, led: led, trump: trump) }
    return (winning.isEmpty ? legal : winning).lowest
  }
}
