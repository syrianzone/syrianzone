@testable import SyrianZone
import Foundation
import Testing

/// The web's tarneeb.test.ts and tarneebAi.test.ts, case for case. The
/// seeded deals are the website's own, so the results the website gives for
/// them are checked here too.
struct TarneebTests {
  static func round(seed: UInt32, dealer: Int = 0) -> Tarneeb.Round {
    var random = WebRandom(seed: seed)
    return Tarneeb.Round(dealer: dealer, hands: Trick.deal(using: &random))
  }

  /// A round in the playing phase, built by hand for the rule edge cases.
  static func midRound(_ hands: [[PlayingCard]], trick: [Play], turn: Int) throws -> Tarneeb.Round {
    var auction = try Auction(order: [0, 1, 2, 3], minimum: 7, maximum: 13)
    auction.highBid = 9
    auction.highSeat = 0
    auction.isComplete = true
    auction.declarer = 0
    return Tarneeb.Round(hands: hands, auction: auction, phase: .playing, trump: .spades, declarer: 0, turn: turn, trick: trick)
  }

  /// Seven trumps and every ace and king: thirteen estimated tricks.
  static let strong = cards("S1 S13 S12 S11 S10 S9 S8 H1 H13 D1 C1 C13 C12")
  /// Nothing above a five, and only three trumps.
  static let weak = cards("S2 S3 S4 H2 H3 H4 D2 D3 D4 C2 C3 C4 C5")
  static let allSpades = (1...13).map { PlayingCard(rank: $0, suit: .spades, faceUp: true) }

  // MARK: - The deal

  @Test
  func theDealGivesAllFourSeatsThirteenDistinctCards() {
    let round = Self.round(seed: 7)
    #expect(round.hands.map { $0.count } == [13, 13, 13, 13])
    #expect(Set(round.hands.joined().map { $0.id }).count == 52)
  }

  @Test
  func theAuctionOpensToTheDealersLeft() {
    #expect(Self.round(seed: 1).turn == 1)
    #expect(Self.round(seed: 1, dealer: 2).turn == 3)
  }

  @Test
  func partnersSitOppositeEachOther() {
    #expect([0, 2, 1, 3].map { Tarneeb.team(of: $0) } == [0, 0, 1, 1])
  }

  // MARK: - The auction

  @Test
  func theAuctionOffersTheRangeThenOnlyHigherBids() throws {
    var round = Self.round(seed: 3)
    #expect(round.legalBids == [7, 8, 9, 10, 11, 12, 13])
    try round.bid(8, by: #require(round.turn))
    #expect(round.legalBids == [9, 10, 11, 12, 13])
  }

  @Test
  func theHighBidderTakesTheContractAndNamesTheTrump() throws {
    var round = Self.round(seed: 5)
    let opener = try #require(round.turn)
    try round.bid(7, by: opener)
    while round.phase == .bidding {
      try round.pass(by: #require(round.turn))
    }
    #expect(round.phase == .trump)
    #expect(round.declarer == opener)
    #expect(round.auction.highBid == 7)

    try round.chooseTrump(.hearts, by: opener)
    #expect(round.phase == .playing)
    #expect(round.trump == .hearts)
    // The declarer leads.
    #expect(round.turn == opener)
  }

  @Test
  func theDealIsThrownInWhenEveryonePasses() throws {
    var round = Self.round(seed: 9)
    while round.phase == .bidding {
      try round.pass(by: #require(round.turn))
    }
    #expect(round.phase == .complete)
    #expect(round.isRedeal)
    #expect(round.score == nil)
  }

  // MARK: - A trick

  @Test
  func aTrickForcesTheLedSuitWhenItCanBeFollowed() throws {
    let round = try Self.midRound([cards("H5 S2")], trick: [Play(seat: 3, card: card("H9"))], turn: 0)
    #expect(round.legalPlays(0).map { $0.id } == ["H5"])
    #expect(throws: IllegalMove.self) { try after(round) { try $0.play(card("S2"), by: 0) } }
    var played = round
    try played.play(card("H5"), by: 0)
    #expect(played.trick.map { $0.card.id } == ["H9", "H5"])
  }

  @Test
  func theHighestTrumpTakesTheTrickForItsTeamAndLeadsNext() throws {
    // The first three seats keep a card each, so the trick is not the
    // round's last and the winner's lead shows.
    var round = try Self.midRound(
      [cards("C4"), cards("C5"), cards("C6"), cards("S2")],
      trick: [Play(seat: 0, card: card("H11")), Play(seat: 1, card: card("H3")), Play(seat: 2, card: card("H13"))],
      turn: 3
    )
    try round.play(card("S2"), by: 3)
    #expect(round.history.count == 1)
    #expect(round.history.first?.winner == 3)
    #expect(round.tricks == [0, 1])
    #expect(round.turn == 3)
    #expect(round.trick.isEmpty)
  }

  // MARK: - Scoring

  @Test
  func aMadeContractScoresTheTricksTaken() {
    #expect(Tarneeb.score(bid: 8, declarerTeam: 0, tricks: [8, 5]) == [8, 0])
    #expect(Tarneeb.score(bid: 10, declarerTeam: 1, tricks: [3, 10]) == [0, 10])
  }

  @Test
  func aFailedContractGivesTheBidToTheDefenders() {
    #expect(Tarneeb.score(bid: 9, declarerTeam: 0, tricks: [8, 5]) == [0, 9])
    #expect(Tarneeb.score(bid: 10, declarerTeam: 1, tricks: [4, 9]) == [10, 0])
  }

  @Test
  func aMadeKabootPaysDouble() {
    #expect(Tarneeb.score(bid: 13, declarerTeam: 0, tricks: [13, 0]) == [26, 0])
    #expect(Tarneeb.score(bid: 13, declarerTeam: 1, tricks: [0, 13]) == [0, 26])
  }

  @Test
  func allThirteenOnALowerBidPayASweepBonus() {
    #expect(Tarneeb.score(bid: 9, declarerTeam: 0, tricks: [13, 0]) == [16, 0])
    #expect(Tarneeb.score(bid: 11, declarerTeam: 1, tricks: [0, 13]) == [0, 16])
  }

  @Test
  func aFailedKabootChargesTheDeclarerAndPaysTheDefendersDouble() {
    #expect(Tarneeb.score(bid: 13, declarerTeam: 0, tricks: [10, 3]) == [-16, 6])
    #expect(Tarneeb.score(bid: 13, declarerTeam: 1, tricks: [4, 9]) == [8, -16])
  }

  @Test
  func aTableCanSetItsOwnNumbers() {
    let options = Tarneeb.Options(kabootMade: 40, kabootLoss: 20, kabootDefence: 3, sweepBonus: 5)
    #expect(Tarneeb.score(bid: 13, declarerTeam: 0, tricks: [13, 0], options: options) == [40, 0])
    #expect(Tarneeb.score(bid: 13, declarerTeam: 0, tricks: [8, 5], options: options) == [-20, 15])
    #expect(Tarneeb.score(bid: 10, declarerTeam: 0, tricks: [13, 0], options: options) == [18, 0])
  }

  @Test
  func aWholeRoundPlaysThirteenTricksAndScoresThemConsistently() throws {
    var round = Self.round(seed: 42)
    // A scripted table: the opener takes the minimum, and everyone else passes.
    while round.phase == .bidding {
      let seat = try #require(round.turn)
      if round.auction.highBid == nil {
        try round.bid(round.options.minBid, by: seat)
      } else {
        try round.pass(by: seat)
      }
    }
    try round.chooseTrump(.spades, by: #require(round.declarer))
    while round.phase == .playing {
      let seat = try #require(round.turn)
      try round.play(#require(round.legalPlays(seat).first), by: seat)
    }
    #expect(round.history.count == 13)
    #expect(round.tricks[0] + round.tricks[1] == 13)
    #expect(!round.isRedeal)
    // What the website gives for the same deal.
    #expect(round.declarer == 1)
    #expect(round.tricks == [5, 8])
    #expect(round.score == [0, 8])
  }

  // MARK: - The computer: estimates and bids

  @Test
  func anEstimateCountsEveryTrumpAndTheTopHonoursElsewhere() {
    #expect(Tarneeb.estimateTricks(Self.allSpades, trump: .spades) == 13)
    #expect(Tarneeb.estimateTricks(Self.weak, trump: .spades) == 3)
    #expect(Tarneeb.estimateTricks(Self.strong, trump: .spades) == 13)
  }

  @Test(arguments: [UInt32(1), 2, 3, 99])
  func theBestTrumpAlwaysHasTheHighestEstimate(seed: UInt32) {
    let hand = Self.round(seed: seed).hands[0]
    let best = PlayingCard.Suit.allCases.map { Tarneeb.estimateTricks(hand, trump: $0) }.max()
    #expect(Tarneeb.estimateTricks(hand, trump: Tarneeb.bestTrump(hand).trump) == best)
  }

  @Test
  func theBestTrumpIsTheSuitAHandIsMadeOf() {
    #expect(Tarneeb.bestTrump(Self.allSpades).trump == .spades)
  }

  @Test
  func theComputerBidsOnAStrongHandAndPassesOnAWeakOne() throws {
    var round = Self.round(seed: 7)
    let seat = try #require(round.turn)
    round.hands[seat] = Self.strong
    #expect(try #require(Tarneeb.chooseBid(round, seat: seat)) >= 7)
    round.hands[seat] = Self.weak
    #expect(Tarneeb.chooseBid(round, seat: seat) == nil)
  }

  @Test
  func theComputerNamesTheBestSuitThenPlaysALegalCard() throws {
    // The opener holds every spade, so it wins the auction outright.
    var round = Self.round(seed: 3)
    let opener = try #require(round.turn)
    round.hands[opener] = Self.allSpades
    while round.phase == .bidding {
      let seat = try #require(round.turn)
      if let value = Tarneeb.chooseBid(round, seat: seat) {
        try round.bid(value, by: seat)
      } else {
        try round.pass(by: seat)
      }
    }
    #expect(round.declarer == opener)
    #expect(Tarneeb.bestTrump(round.hands[opener]).trump == .spades)

    try round.chooseTrump(.spades, by: opener)
    let leader = try #require(round.turn)
    let choice = try #require(Tarneeb.choosePlay(round, seat: leader))
    #expect(round.legalPlays(leader).contains { $0.id == choice.id })
  }

  // MARK: - The computer against itself

  @Test
  func twoHundredComputerRoundsPlayLegallyAndAddUpAsOnTheWebsite() throws {
    var redeals = 0
    var made = 0
    var totals = [0, 0]
    for seed in UInt32(1)...200 {
      var round = Self.round(seed: seed, dealer: Int(seed % 4))
      while round.phase == .bidding {
        let seat = try #require(round.turn)
        if let value = Tarneeb.chooseBid(round, seat: seat) {
          try round.bid(value, by: seat)
        } else {
          try round.pass(by: seat)
        }
      }
      if round.phase == .complete {
        #expect(round.declarer == nil)
        redeals += 1
        continue
      }
      let declarer = try #require(round.declarer)
      try round.chooseTrump(Tarneeb.bestTrump(round.hands[declarer]).trump, by: declarer)
      while round.phase == .playing {
        let seat = try #require(round.turn)
        let choice = try #require(Tarneeb.choosePlay(round, seat: seat))
        #expect(round.legalPlays(seat).contains { $0.id == choice.id })
        try round.play(choice, by: seat)
      }
      #expect(round.history.count == 13)
      #expect(round.tricks[0] + round.tricks[1] == 13)
      #expect(try #require(round.auction.highBid) >= 7)
      // Exactly one team scores: the contract when made, the defenders when not.
      let points = try #require(round.score)
      #expect(points.filter { $0 > 0 }.count == 1)
      totals = zip(totals, points).map(+)
      if round.tricks[declarer % 2] >= round.auction.highBid ?? 0 {
        made += 1
      }
    }
    #expect(redeals > 0 && redeals < 200)
    // What the website's computer gives for the same 200 deals, play for play.
    #expect(redeals == 56)
    #expect(made == 105)
    #expect(totals == [525, 667])
  }

  // MARK: - The table

  @Test
  func aFinishedTrickIsHeldUntilThePlayerGoesOn() throws {
    var table = try Tarneeb.Table(
      match: CardMatch(players: 4, units: Tarneeb.teams, target: 41),
      round: Self.midRound(
        [cards("C4 C7"), cards("C5"), cards("C6"), cards("S2")],
        trick: [Play(seat: 1, card: card("H3")), Play(seat: 2, card: card("H13")), Play(seat: 3, card: card("H2"))],
        turn: 0
      )
    )
    try table.play(card("C4"), by: 0)
    #expect(table.isHeld)
    #expect(table.playable.isEmpty)
    #expect(table.computerSeat == nil)
  }

  @Test
  func aSaveThatIsNotOneWholeDeckIsNotWhole() {
    var random = WebRandom(seed: 4)
    var table = Tarneeb.Table(using: &random)
    #expect(table.isWhole)
    table.round.hands[2].removeLast()
    #expect(!table.isWhole)
  }
}
