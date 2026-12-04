@testable import SyrianZone
import Foundation
import Testing

/// The web's trix.test.ts and trixAi.test.ts, case for case. The seeded
/// sessions are the website's own, so the scores the website gives for them
/// are checked here too.
struct TrixTests {
  static func hands(_ random: Double) -> [[PlayingCard]] {
    var generator = WebRandom(constant: random)
    return Trick.deal(using: &generator)
  }

  /// A finished avoidance deal with the cards and tricks a test scores.
  static func finished(_ contract: Trix.Contract, _ collected: [[PlayingCard]], winners: [Int] = []) -> Trix.Deal {
    var round = AvoidanceRound(hands: [[], [], [], []], leader: 0)
    round.collected = collected
    round.history = winners.map { CompletedTrick(plays: [], winner: $0) }
    return Trix.Deal(contract: contract, round: round)
  }

  /// An avoidance deal in play, with a trick on the table.
  static func playing(_ contract: Trix.Contract, _ hands: [[PlayingCard]], leader: Int, turn: Int, trick: [Play]) -> Trix.Deal {
    var round = AvoidanceRound(hands: hands, leader: leader)
    round.turn = turn
    round.trick = trick
    return Trix.Deal(contract: contract, round: round)
  }

  // MARK: - The deal

  @Test
  func aDealGivesFourHandsOfThirteenDistinctCards() {
    let deal = Trix.Deal(.queens, hands: Self.hands(0.42), leader: 0)
    #expect(deal.round.hands.map { $0.count } == [13, 13, 13, 13])
    #expect(Set(deal.round.hands.joined().map { $0.id }).count == 52)
  }

  @Test
  func anAvoidanceContractFollowsSuit() throws {
    var deal = Trix.Deal(.queens, hands: Self.hands(0.3), leader: 0)
    let leader = deal.turn
    let first = try #require(deal.legalPlays(leader).first)
    try deal.play(first, by: leader)
    let next = deal.legalPlays(deal.turn)
    if deal.round.hands[deal.turn].has(first.suit) {
      #expect(next.allSatisfy { $0.suit == first.suit })
    }
  }

  @Test
  func aShedDealStartsAtTheJacks() {
    let deal = Trix.Deal(.trix, hands: Self.hands(0.5), leader: 0)
    // Whatever the hand, only jacks can open an empty layout.
    #expect(deal.legalPlays(deal.turn).allSatisfy { $0.rank == 11 })
  }

  // MARK: - Scoring

  @Test
  func queensCostTwentyFiveEach() {
    let deal = Self.finished(.queens, [cards("S12"), cards("H12 D12"), [], cards("C12")])
    #expect(deal.points == [-25, -50, 0, -25])
  }

  @Test
  func diamondsCostTenEach() {
    let deal = Self.finished(.diamonds, [cards("D5 S1"), cards("D9"), [], []])
    #expect(deal.points == [-10, -10, 0, 0])
  }

  @Test
  func tricksCostFifteenEach() {
    let deal = Self.finished(.tricks, [[], [], [], []], winners: [0, 0, 2, 2, 2])
    #expect(deal.points == [-30, 0, -45, 0])
  }

  @Test
  func theTakerOfTheKingOfHeartsPaysSeventyFive() {
    let deal = Self.finished(.kingOfHearts, [cards("H13 H2"), [], [], []])
    #expect(deal.points == [-75, 0, 0, 0])
  }

  @Test
  func trixPaysByFinishAndTheLastSeatTakesFifty() {
    var round = AvoidanceRound(hands: [cards("S2"), [], [], []], leader: 1)
    round.turn = 1
    let deal = Trix.Deal(contract: .trix, round: round, out: [1, 2, 3])
    #expect(deal.isComplete)
    #expect(deal.points == [50, 200, 150, 100])
  }

  // MARK: - The session

  @Test
  func aSessionOpensWithTheSeatDealtTheSevenOfHearts() {
    var random = WebRandom(constant: 0.6)
    let game = Trix.Game(using: &random)
    #expect((0..<4).contains(game.firstKing))
    #expect(game.remaining == Trix.Contract.allCases)
  }

  @Test
  func theKingMovesOnByKingdom() {
    #expect(Trix.Game(firstKing: 2, kingdom: 1).king == 3)
  }

  @Test
  func theCardsAreDealtFirstThenTheKingNamesAContract() throws {
    var dealt = Trix.Game(firstKing: 1)
    try dealt.beginDeal(hands: Self.hands(0.4))
    #expect(dealt.hands?.map { $0.count } == [13, 13, 13, 13])

    var chosen = dealt
    try chosen.choose(.kingOfHearts)
    #expect(chosen.hands == nil)
    #expect(chosen.deal?.contract == .kingOfHearts)

    #expect(throws: Never.self) { try after(dealt) { try $0.choose(.trix) } }
    #expect(throws: IllegalMove.self) { try after(Trix.Game()) { try $0.choose(.trix) } }
    // A contract already played in this kingdom is not on offer.
    dealt.remaining = [.queens]
    #expect(throws: IllegalMove.self) { try after(dealt) { try $0.choose(.trix) } }
  }

  @Test
  func aFinishedDealIsScoredAndItsContractDropped() throws {
    var game = Trix.Game(deal: Self.finished(.queens, [cards("S12"), [], [], []]))
    try game.finishDeal()
    #expect(game.scores == [-25, 0, 0, 0])
    #expect(game.remaining == [.diamonds, .tricks, .kingOfHearts, .trix])
    #expect(game.deal == nil)
  }

  @Test
  func theFifthContractEndsTheKingdomAndTheFourthKingdomEndsTheSession() throws {
    let deal = Self.finished(.diamonds, [[], [], [], []])
    var next = Trix.Game(kingdom: 0, remaining: [.diamonds], deal: deal)
    try next.finishDeal()
    #expect(next.kingdom == 1)
    #expect(next.remaining == Trix.Contract.allCases)

    var done = Trix.Game(kingdom: 3, remaining: [.diamonds], deal: deal)
    try done.finishDeal()
    #expect(done.isComplete)
  }

  @Test
  func seatsRankAloneOrByTeamWhenPartnersPlay() {
    let solo = Trix.Game(scores: [10, 40, -10, 0]).standings
    #expect(solo.totals == [10, 40, -10, 0])
    #expect(solo.winner == 1)

    let teams = Trix.Game(options: Trix.Options(teams: true), scores: [10, 40, 30, -5]).standings
    #expect(teams.totals == [40, 35])
    #expect(teams.winner == 0)

    #expect(Trix.Game(options: Trix.Options(teams: true), scores: [10, 40, 30, 0]).standings.winner == nil)
  }

  // MARK: - The computer

  @Test
  func theComputerDucksUnderTheWinningCardWhenItCan() {
    let deal = Self.playing(.tricks, [[], cards("H5 H9"), [], []], leader: 0, turn: 1, trick: [Play(seat: 0, card: card("H13"))])
    #expect(Trix.choosePlay(deal, seat: 1, options: Trix.Options())?.id == "H5")
  }

  @Test
  func theComputerShedsThePenaltyWhenVoid() {
    let deal = Self.playing(.kingOfHearts, [[], [], [], cards("H13 S2")], leader: 0, turn: 3, trick: [Play(seat: 0, card: card("D5"))])
    #expect(Trix.choosePlay(deal, seat: 3, options: Trix.Options())?.id == "H13")
  }

  @Test
  func theComputerLeavesAWinningPartnerAloneWhenPartnersPlay() {
    let deal = Self.playing(.kingOfHearts, [[], [], [], cards("H13 S2")], leader: 1, turn: 3, trick: [Play(seat: 1, card: card("D13"))])
    #expect(Trix.choosePlay(deal, seat: 3, options: Trix.Options(teams: true))?.id == "S2")
    #expect(Trix.choosePlay(deal, seat: 3, options: Trix.Options())?.id == "H13")
  }

  @Test
  func theComputerLaysTheOnlyLegalCardAndPassesWhenStuck() {
    let deal = Trix.Deal(.trix, hands: [cards("S11 H2"), [], [], []], leader: 0)
    #expect(Trix.choosePlay(deal, seat: 0, options: Trix.Options())?.id == "S11")
    let stuck = Trix.Deal(.trix, hands: [cards("H2"), [], [], []], leader: 0)
    #expect(Trix.choosePlay(stuck, seat: 0, options: Trix.Options()) == nil)
  }

  @Test
  func theComputerPrefersTheContractAHandAvoidsThePenaltiesOf() {
    let clean = cards("S2 S3 S4")
    let dirty = cards("S12 H12 S13")
    #expect(Trix.fit(clean, .queens) > Trix.fit(dirty, .queens))
    #expect(Trix.chooseContract(for: clean, remaining: Trix.Contract.allCases) != nil)
  }

  // MARK: - A whole session

  /// A whole session played by the computer's habits. Without
  /// `scoringTheLastDeal`, it stops when the last deal is played and not
  /// yet scored.
  static func session(seed: UInt32, options: Trix.Options = Trix.Options(), scoringTheLastDeal: Bool = true) throws -> Trix.Game {
    var random = WebRandom(seed: seed)
    var game = Trix.Game(options: options, using: &random)
    var deals = 0
    while !game.isComplete, deals < 40 {
      deals += 1
      var dealing = WebRandom(seed: seed * 7919 + UInt32(deals))
      try game.beginDeal(hands: Trick.deal(using: &dealing))
      let hands = try #require(game.hands)
      try game.choose(#require(Trix.chooseContract(for: hands[game.king], remaining: game.remaining)))
      var deal = try #require(game.deal)
      var moves = 0
      while !deal.isComplete, moves < 500 {
        moves += 1
        // As on the website, the seats play as if alone in both modes.
        if let choice = Trix.choosePlay(deal, seat: deal.turn, options: Trix.Options()) {
          try deal.play(choice, by: deal.turn)
        } else {
          try deal.pass(by: deal.turn)
        }
      }
      game.deal = deal
      if !scoringTheLastDeal, game.kingdom == Trix.players - 1, game.remaining.count == 1 {
        return game
      }
      try game.finishDeal()
    }
    return game
  }

  @Test
  func aSessionPlaysAllTwentyDealsAndSumsToZeroAsOnTheWebsite() throws {
    let website: [(seed: UInt32, firstKing: Int, scores: [Int], kingdom: [Trix.Contract])] = [
      (1, 2, [-20, -20, 0, 40], [.trix, .diamonds, .tricks, .queens, .kingOfHearts]),
      (2, 1, [-185, 205, -190, 170], [.trix, .tricks, .queens, .kingOfHearts, .diamonds]),
      (3, 2, [40, -85, 15, 30], [.trix, .kingOfHearts, .tricks, .queens, .diamonds])
    ]
    for expected in website {
      let game = try Self.session(seed: expected.seed)
      #expect(game.isComplete)
      #expect(game.history.count == 20)
      #expect(game.scores.reduce(0, +) == 0)
      #expect(game.firstKing == expected.firstKing)
      #expect(game.scores == expected.scores)
      #expect(game.history.prefix(5).map { $0.contract } == expected.kingdom)
    }
  }

  @Test
  func aSessionOfPartnersKeepsTheSameInvariants() throws {
    let game = try Self.session(seed: 5, options: Trix.Options(teams: true))
    #expect(game.isComplete)
    #expect(game.scores.reduce(0, +) == 0)
    #expect(game.firstKing == 3)
    #expect(game.scores == [-350, 35, 95, 220])
  }

  // MARK: - The table

  @Test
  func aSaveThatIsNotOneWholeDeckIsNotWhole() throws {
    var random = WebRandom(seed: 8)
    var table = Trix.Table(using: &random)
    #expect(table.isWhole)
    try table.game.choose(.trix)
    #expect(table.isWhole)
    table.game.deal?.round.hands[1].removeLast()
    #expect(!table.isWhole)
  }
}
