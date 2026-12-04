@testable import SyrianZone
import Foundation
import Testing

/// A face-up card by the web's id: "H5" is the five of hearts, "S1" the ace
/// of spades.
func card(_ id: String) -> PlayingCard {
  PlayingCard(rank: Int(id.dropFirst()) ?? 0, suit: PlayingCard.Suit(rawValue: String(id.prefix(1))) ?? .spades, faceUp: true)
}

func cards(_ ids: String) -> [PlayingCard] {
  ids.split(separator: " ").map { card(String($0)) }
}

/// A copy of `value` after `move`. A move the rules refuse throws.
func after<T>(_ value: T, _ move: (inout T) throws -> Void) rethrows -> T {
  var copy = value
  try move(&copy)
  return copy
}

/// The web tests' random sources as a generator: `seeded(n)`, their LCG, or
/// a constant such as `() => 0.42`. The value in [0, 1) goes in the high 32
/// bits, so `Int.random(in: 0...i)` picks what `Math.floor(random() * (i + 1))`
/// picks, and a seeded deal is the website's deal card for card. The low bit
/// is set so that Swift's bounded random never rejects a value and draws
/// again: with a constant, it would draw the same value forever.
struct WebRandom: RandomNumberGenerator {
  private var state: UInt32
  private let constant: UInt32?

  init(seed: UInt32) {
    state = seed
    constant = nil
  }

  init(constant: Double) {
    state = 0
    self.constant = UInt32(constant * 4_294_967_296)
  }

  mutating func next() -> UInt64 {
    if let constant {
      return UInt64(constant) << 32 | 1
    }
    state = state &* 1_664_525 &+ 1_013_904_223
    return UInt64(state) << 32 | 1
  }
}

/// The web's cardGames tests (hand, trick, bidding, match, shedding and
/// avoidance), case for case.
struct CardGamesTests {
  // MARK: - hand.test.ts

  @Test
  func powerRanksTheAceHighAboveTheKing() {
    #expect(card("S1").power == 14)
    #expect(card("S13").power == 13)
    #expect(card("S2").power == 2)
    #expect(card("S1").power > card("S13").power)
  }

  @Test
  func groupBySuitKeepsEverySuitEmptyOnesIncluded() {
    let groups = cards("H5 H9 S2").bySuit
    #expect(groups[.hearts]?.map { $0.rank } == [5, 9])
    #expect(groups[.spades]?.count == 1)
    #expect(groups[.diamonds] == [])
    #expect(groups[.clubs] == [])
  }

  @Test
  func lowestAndHighestCompareByPowerNotByTheStoredRank() {
    let hand = cards("S1 S13 S7")
    #expect(hand.lowest?.rank == 7)
    #expect(hand.highest?.rank == 1)
  }

  @Test
  func lowestRefusesAnEmptyHand() {
    #expect([PlayingCard]().lowest == nil)
  }

  @Test
  func topSequenceCountsTheRunFromTheAce() {
    #expect(cards("S1").topSequence == 1)
    #expect(cards("S1 S13").topSequence == 2)
    #expect(cards("S1 S13 S12").topSequence == 3)
  }

  @Test
  func topSequenceIsBrokenByAMissingCard() {
    #expect(cards("S13 S12 S11").topSequence == 0)
    #expect(cards("S1 S13 S12 S11 S9").topSequence == 4)
  }

  // MARK: - trick.test.ts

  @Test
  func turnOrderWrapsFromTheLeader() {
    #expect(Trick.order(from: 2, players: 4) == [2, 3, 0, 1])
    #expect(Trick.next(after: 3, players: 4) == 0)
  }

  @Test
  func followingSuit() {
    let hand = cards("H5 H9 S2")
    // Knows which suits are held.
    #expect(hand.has(.hearts))
    #expect(!hand.has(.diamonds))
    // Allows any card when leading.
    #expect(Trick.legalPlays(hand, led: nil) == hand)
    // Forces the led suit when it can be followed.
    #expect(Trick.legalPlays(hand, led: .hearts).map { $0.rank } == [5, 9])
    // Frees a seat that cannot follow.
    #expect(Trick.legalPlays(hand, led: .diamonds) == hand)
    // Ignores the rule when the game has none.
    #expect(Trick.legalPlays(hand, led: .hearts, mustFollowSuit: false) == hand)
  }

  @Test
  func beatsRanksTheAceAboveTheKingNotBelowTheTwo() {
    #expect(Trick.beats(card("H1"), card("H13"), led: .hearts, trump: nil))
    #expect(!Trick.beats(card("H13"), card("H1"), led: .hearts, trump: nil))
    #expect(Trick.beats(card("S1"), card("S2"), led: .hearts, trump: .spades))
    #expect(!Trick.beats(card("S2"), card("S1"), led: .hearts, trump: .spades))
  }

  @Test
  func aTrumpBeatsAPlainCardAndNotTheOtherWayRound() {
    #expect(Trick.beats(card("S2"), card("H13"), led: .hearts, trump: .spades))
    #expect(!Trick.beats(card("H13"), card("S2"), led: .hearts, trump: .spades))
  }

  @Test
  func twoTrumpsAndTwoCardsOfTheLedSuitGoByRank() {
    #expect(Trick.beats(card("S11"), card("S10"), led: .hearts, trump: .spades))
    #expect(!Trick.beats(card("S10"), card("S11"), led: .hearts, trump: .spades))
    #expect(Trick.beats(card("H11"), card("H10"), led: .hearts, trump: nil))
  }

  @Test
  func aPlainOffSuitCardNeverWins() {
    #expect(!Trick.beats(card("C13"), card("H2"), led: .hearts, trump: nil))
    #expect(!Trick.beats(card("C13"), card("H2"), led: .hearts, trump: .spades))
  }

  @Test
  func trickWinner() {
    func plays(_ ids: String) -> [Play] {
      cards(ids).enumerated().map { Play(seat: $0.offset, card: $0.element) }
    }
    // The highest of the led suit in a no-trump round.
    #expect(Trick.winner(plays("H5 H9 S13 H8"), trump: nil)?.seat == 1)
    // An ace over a king.
    #expect(Trick.winner(plays("H13 H1 H12"), trump: nil)?.seat == 1)
    // The highest trump when one was played.
    #expect(Trick.winner(plays("H5 H13 S2 H8"), trump: .spades)?.seat == 2)
    // Trumps against each other.
    #expect(Trick.winner(plays("H5 S2 S4"), trump: .spades)?.seat == 2)
    // The led suit stays in charge when no trump fell.
    #expect(Trick.winner(plays("H5 H13 S12"), trump: .diamonds)?.seat == 1)
  }

  // MARK: - bidding.test.ts

  static func auction() throws -> Auction {
    try Auction(order: [0, 1, 2, 3], minimum: 7, maximum: 13)
  }

  @Test
  func anAuctionOpensOnTheFirstSeatWithTheWholeRange() throws {
    let auction = try Self.auction()
    #expect(auction.seat == 0)
    #expect(auction.legalBids == [7, 8, 9, 10, 11, 12, 13])
    #expect(auction.declarer == nil)
  }

  @Test
  func anAuctionRefusesAnImpossibleRangeOrTable() {
    #expect(throws: IllegalMove.self) { try Auction(order: [0], minimum: 7, maximum: 13) }
    #expect(throws: IllegalMove.self) { try Auction(order: [0, 1], minimum: 13, maximum: 7) }
  }

  @Test
  func aBidMovesTheTurnOnAndOnlyHigherBidsStay() throws {
    var auction = try Self.auction()
    try auction.bid(8, by: 0)
    #expect(auction.seat == 1)
    #expect(auction.highBid == 8)
    #expect(auction.legalBids == [9, 10, 11, 12, 13])
  }

  @Test
  func aBidThatDoesNotBeatTheHighBidIsRefused() throws {
    var auction = try Self.auction()
    try auction.bid(9, by: 0)
    let raised = auction
    #expect(throws: IllegalMove.self) { try after(raised) { try $0.bid(9, by: 1) } }
    #expect(throws: IllegalMove.self) { try after(raised) { try $0.bid(3, by: 1) } }
  }

  @Test
  func aBidOutOfTurnIsRefused() throws {
    let auction = try Self.auction()
    #expect(throws: IllegalMove.self) { try after(auction) { try $0.bid(8, by: 2) } }
  }

  @Test
  func theLastBidderTakesTheContractWhenEveryoneElsePasses() throws {
    var auction = try Self.auction()
    try auction.bid(7, by: 0)
    try auction.pass(by: 1)
    try auction.pass(by: 2)
    #expect(!auction.isComplete)
    try auction.pass(by: 3)
    #expect(auction.isComplete)
    #expect(auction.declarer == 0)
    #expect(auction.highBid == 7)
  }

  @Test
  func theHighestOfSeveralBidsWins() throws {
    var auction = try Self.auction()
    try auction.bid(7, by: 0)
    try auction.bid(9, by: 1)
    try auction.pass(by: 2)
    try auction.pass(by: 3)
    try auction.pass(by: 0)
    #expect(auction.isComplete)
    #expect(auction.declarer == 1)
  }

  @Test
  func thereIsNoDeclarerWhenEveryonePasses() throws {
    var auction = try Self.auction()
    for seat in 0..<4 {
      try auction.pass(by: seat)
    }
    #expect(auction.isComplete)
    #expect(auction.declarer == nil)
  }

  @Test
  func theHighBidderCannotPassAndNothingGoesOnceItIsOver() throws {
    var auction = try Self.auction()
    try auction.bid(7, by: 0)
    for seat in 1...3 {
      try auction.pass(by: seat)
    }
    let settled = auction
    #expect(settled.isComplete)
    #expect(throws: IllegalMove.self) { try after(settled) { try $0.pass(by: 0) } }
    #expect(throws: IllegalMove.self) { try after(settled) { try $0.bid(8, by: 0) } }
  }

  // MARK: - match.test.ts

  static func teams() throws -> CardMatch {
    try CardMatch(players: 4, units: [[0, 2], [1, 3]], target: 41)
  }

  @Test
  func aMatchMakesAUnitPerSeatByDefault() throws {
    let match = try CardMatch(players: 4, target: 41)
    #expect(match.units == [[0], [1], [2], [3]])
    #expect(match.scores == [0, 0, 0, 0])
    #expect(match.round == 0)
  }

  @Test
  func aMatchAcceptsTeams() throws {
    let match = try Self.teams()
    #expect([0, 2, 1, 3].map { match.unit(of: $0) } == [0, 0, 1, 1])
  }

  @Test
  func aMatchRefusesUnitsThatDoNotCoverEverySeatOnce() {
    #expect(throws: IllegalMove.self) { try CardMatch(players: 4, units: [[0, 1]], target: 41) }
    #expect(throws: IllegalMove.self) { try CardMatch(players: 4, units: [[0, 1], [1, 2], [3]], target: 41) }
  }

  @Test
  func aRoundAddsThePointsPassesTheDealAndCounts() throws {
    var match = try Self.teams()
    try match.apply([10, 3])
    #expect(match.scores == [10, 3])
    #expect(match.round == 1)
    #expect(match.dealer == 1)
    #expect(!match.isOver)
  }

  @Test
  func theDealGoesBackToTheFirstSeat() throws {
    var match = try CardMatch(players: 4, target: 41, dealer: 3)
    try match.apply([0, 0, 0, 0])
    #expect(match.dealer == 0)
  }

  @Test
  func aUnitThatReachesTheTargetWins() throws {
    var match = try Self.teams()
    try match.apply([41, 0])
    #expect(match.winner == 0)
    #expect(match.isOver)
  }

  @Test
  func twoUnitsLevelOnTheTargetKeepTheMatchOpen() throws {
    var match = try Self.teams()
    try match.apply([41, 41])
    #expect(match.winner == nil)
    // A later round can still separate them.
    try match.apply([0, 3])
    #expect(match.winner == 1)
  }

  @Test
  func aLaterRoundDoesNotOverwriteTheWinner() throws {
    var match = try Self.teams()
    try match.apply([41, 0])
    try match.apply([0, 41])
    #expect(match.winner == 0)
  }

  @Test
  func theWrongNumberOfScoresIsRefused() throws {
    let match = try Self.teams()
    #expect(throws: IllegalMove.self) { try after(match) { try $0.apply([1, 2, 3]) } }
  }

  // MARK: - shedding.test.ts

  static let jack = 11

  @Test
  func aSuitOpensOnlyAtThePivot() {
    let layout = ShedLayout()
    #expect(layout.canPlay(card("S11"), pivot: Self.jack))
    #expect(!layout.canPlay(card("S10"), pivot: Self.jack))
    #expect(!layout.canPlay(card("S12"), pivot: Self.jack))
  }

  @Test
  func anOpenRunGrowsOneRankAtATimeBothWays() throws {
    var layout = ShedLayout()
    try layout.lay(card("S11"), pivot: Self.jack)
    #expect(layout.canPlay(card("S12"), pivot: Self.jack))
    #expect(layout.canPlay(card("S10"), pivot: Self.jack))
    #expect(!layout.canPlay(card("S9"), pivot: Self.jack))
    try layout.lay(card("S10"), pivot: Self.jack)
    #expect(layout.canPlay(card("S9"), pivot: Self.jack))
  }

  @Test
  func theLayoutKeepsTheAceAboveTheKing() throws {
    var layout = ShedLayout()
    for id in ["H11", "H12", "H13"] {
      try layout.lay(card(id), pivot: Self.jack)
    }
    #expect(layout.canPlay(card("H1"), pivot: Self.jack))
    try layout.lay(card("H1"), pivot: Self.jack)
    #expect(layout.run(.hearts) == 11...14)
  }

  @Test
  func theLayoutRecordsTheOrderTheCardsWereLaid() throws {
    var layout = ShedLayout()
    for id in ["S11", "S10", "S9", "S12"] {
      try layout.lay(card(id), pivot: Self.jack)
    }
    #expect(layout.laid[.spades] == [11, 10, 9, 12])
  }

  @Test
  func theLayoutRefusesAnIllegalCard() {
    #expect(throws: IllegalMove.self) { try after(ShedLayout()) { try $0.lay(card("S5"), pivot: Self.jack) } }
  }

  @Test
  func theLayoutListsTheLegalCardsInAHand() {
    #expect(ShedLayout().legalCards(cards("S11 D10 H11"), pivot: Self.jack).map { $0.id } == ["S11", "H11"])
  }

  // MARK: - avoidance.test.ts

  @Test
  func anAvoidanceRoundForcesTheLedSuit() throws {
    var round = AvoidanceRound(hands: [cards("H5"), cards("H9 S2")], leader: 0)
    try round.play(card("H5"), by: 0)
    #expect(round.legalPlays(1).map { $0.id } == ["H9"])
  }

  @Test
  func anAvoidanceRoundFreesASeatThatCannotFollow() throws {
    var round = AvoidanceRound(hands: [cards("H5"), cards("S2")], leader: 0)
    try round.play(card("H5"), by: 0)
    #expect(round.legalPlays(1).map { $0.id } == ["S2"])
  }

  @Test
  func theTrickAndItsCardsGoToTheHighestOfTheLedSuit() throws {
    var round = AvoidanceRound(hands: [cards("H5"), cards("H9"), cards("S13")], leader: 0)
    try round.play(card("H5"), by: 0)
    try round.play(card("H9"), by: 1)
    try round.play(card("S13"), by: 2)
    #expect(round.history.first?.winner == 1)
    #expect(round.collected[1].map { $0.id } == ["H5", "H9", "S13"])
    #expect(round.collected[0].isEmpty)
    #expect(round.turn == 1)
  }

  @Test
  func theOffLimitsSuitIsNotLedUnlessItIsAllASeatHolds() {
    let round = AvoidanceRound(hands: [cards("H2 S4"), [], []], leader: 0)
    #expect(round.legalPlays(0, noLead: .hearts).map { $0.id } == ["S4"])
    let only = AvoidanceRound(hands: [cards("H2 H5"), [], []], leader: 0)
    #expect(only.legalPlays(0, noLead: .hearts).map { $0.id } == ["H2", "H5"])
  }

  @Test
  func anAvoidanceRoundCountsTricksAndKnowsWhenItIsOver() throws {
    var round = AvoidanceRound(hands: [cards("H5"), cards("H9")], leader: 0)
    try round.play(card("H5"), by: 0)
    try round.play(card("H9"), by: 1)
    #expect(round.tricksWon == [0, 1])
    #expect(round.isComplete)
  }

  // MARK: - The web's shuffle

  @Test
  func aSeededDealIsTheWebsitesDealCardForCard() {
    // `createRound(DEFAULT_TARNEEB, 0, seeded(7)).hands[0]` on the website.
    var random = WebRandom(seed: 7)
    let hands = Trick.deal(using: &random)
    #expect(hands[0].map { $0.id } == "C1 S1 C13 S9 D7 H3 D8 H7 S7 S6 C11 H13 S8".split(separator: " ").map(String.init))
    #expect(hands.map { $0.count } == [13, 13, 13, 13])
    #expect(Set(hands.joined().map { $0.id }).count == 52)
  }
}
