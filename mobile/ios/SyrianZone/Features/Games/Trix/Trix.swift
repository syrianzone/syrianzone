import Foundation

// A port of the web's trix rules (resources/js/Pages/Games/_lib/trix.ts and
// trixAi.ts) and of the session flow in its screen (Trix.tsx). Change both
// together. Four players, no trump, and a session of twenty deals: four
// kingdoms, each owned by one player, who picks the order of its five
// contracts. The four avoidance contracts are an `AvoidanceRound`, and
// التركس is a `ShedLayout` from the jacks. Nothing is doubled and a deal
// always runs its course, as on the website. It only needs Foundation, so it
// compiles and tests off a Mac.

enum Trix {
  static let players = 4
  /// The player's seat. The other three are the computer's.
  static let human = 0
  /// The layout's pivot: the jack.
  static let pivot = 11
  /// What التركس pays by finish: first out, second, third and last.
  static let finishPoints = [200, 150, 100, 50]

  enum Contract: String, CaseIterable, Codable, Sendable {
    case queens, diamonds, tricks, kingOfHearts, trix

    /// The table's own name.
    var name: String {
      switch self {
      case .queens: "البنات"
      case .diamonds: "الديناري"
      case .tricks: "اللطوش"
      case .kingOfHearts: "شيخ الكبة"
      case .trix: "التركس"
      }
    }

    /// A card that costs points to take under this contract.
    func isPenalty(_ card: PlayingCard) -> Bool {
      switch self {
      case .queens: card.rank == 12
      case .diamonds: card.suit == .diamonds
      case .kingOfHearts: card.id == "H13"
      case .tricks, .trix: false
      }
    }
  }

  struct Options: Codable, Equatable, Sendable {
    /// فريقين (partners opposite) when true, يهودية (everyone alone) when false.
    var teams = false
  }

  /// One deal under its contract. التركس uses the round's hands and turn
  /// too, lays the cards on `layout` and records who went out.
  struct Deal: Codable, Equatable, Sendable {
    let contract: Contract
    var round: AvoidanceRound
    var layout = ShedLayout()
    /// التركس: the seats in the order they emptied their hand.
    var out: [Int] = []
  }

  struct Game: Codable, Equatable, Sendable {
    struct Record: Codable, Equatable, Sendable {
      let contract: Contract
      let king: Int
      let points: [Int]
    }

    var options = Options()
    /// The seat dealt the seven of hearts, who opens the first kingdom.
    var firstKing = 0
    var scores = [0, 0, 0, 0]
    /// 0 to 3, and 4 once the session is over.
    var kingdom = 0
    /// The contracts left to choose in this kingdom.
    var remaining = Contract.allCases
    /// The cards dealt and waiting for the king's contract.
    var hands: [[PlayingCard]]?
    var deal: Deal?
    var isComplete = false
    var history: [Record] = []
  }

  /// The session as the screen plays it: what the device keeps.
  struct Table: Codable, Equatable, Sendable {
    var game: Game
    /// A finished trick stays on the table until the player goes on.
    var isHeld = false
  }
}

// MARK: - A deal

extension Trix.Deal {
  /// A contract on dealt hands. The king leads.
  init(_ contract: Trix.Contract, hands: [[PlayingCard]], leader: Int) {
    self.init(contract: contract, round: AvoidanceRound(hands: hands, leader: leader))
  }

  var turn: Int {
    round.turn
  }

  var isComplete: Bool {
    contract == .trix ? out.count >= Trix.players - 1 : round.isComplete
  }

  /// The cards a seat may play now, none when it is not its turn. In
  /// شيخ الكبة a heart may not be led unless the seat holds only hearts.
  func legalPlays(_ seat: Int) -> [PlayingCard] {
    guard !isComplete, seat == round.turn else { return [] }
    if contract == .trix {
      return layout.legalCards(round.hands[seat], pivot: Trix.pivot)
    }
    return round.legalPlays(seat, noLead: contract == .kingOfHearts ? .hearts : nil)
  }

  mutating func play(_ card: PlayingCard, by seat: Int) throws {
    guard legalPlays(seat).contains(where: { $0.id == card.id }) else { throw IllegalMove() }
    guard contract == .trix else {
      return try round.play(card, by: seat, noLead: contract == .kingOfHearts ? .hearts : nil)
    }
    try layout.lay(card, pivot: Trix.pivot)
    round.hands[seat].removeAll { $0.id == card.id }
    if round.hands[seat].isEmpty {
      out.append(seat)
    }
    if !isComplete {
      round.turn = nextActive(after: seat)
    }
  }

  /// التركس's only move that is not a card, legal only when nothing can be laid.
  mutating func pass(by seat: Int) throws {
    guard contract == .trix, !isComplete, seat == round.turn, legalPlays(seat).isEmpty else { throw IllegalMove() }
    round.turn = nextActive(after: seat)
  }

  private func nextActive(after seat: Int) -> Int {
    var next = Trick.next(after: seat, players: Trix.players)
    while out.contains(next) {
      next = Trick.next(after: next, players: Trix.players)
    }
    return next
  }

  /// Points per seat for a finished deal: queens −25 each, diamonds −10
  /// each, tricks −15 each, the king of hearts −75, and التركس by finish.
  var points: [Int] {
    guard contract != .trix else {
      var points = [0, 0, 0, 0]
      let last = (0..<Trix.players).filter { !out.contains($0) }.prefix(1)
      for (place, seat) in (out + last).enumerated() {
        points[seat] = Trix.finishPoints[place]
      }
      return points
    }
    return (0..<Trix.players).map { seat -> Int in
      let taken = round.collected[seat]
      return switch contract {
      case .queens: -25 * taken.filter { $0.rank == 12 }.count
      case .diamonds: -10 * taken.filter { $0.suit == .diamonds }.count
      case .tricks: -15 * round.tricksWon[seat]
      case .kingOfHearts, .trix: taken.contains { $0.id == "H13" } ? -75 : 0
      }
    }
  }
}

// MARK: - The session

extension Trix.Game {
  /// A new session. Its first shuffle only decides who opens the first
  /// kingdom: whoever is dealt the seven of hearts.
  init(options: Trix.Options = .init(), using generator: inout some RandomNumberGenerator) {
    let deck = PlayingCard.deck().webShuffled(using: &generator)
    self.init(options: options, firstKing: (deck.firstIndex { $0.id == "H7" } ?? 0) / 13)
  }

  var king: Int {
    (firstKing + kingdom) % Trix.players
  }

  /// Deals the cards for the next contract. The king then picks one.
  mutating func beginDeal(hands: [[PlayingCard]]) throws {
    guard !isComplete, deal == nil, self.hands == nil else { throw IllegalMove() }
    self.hands = hands
  }

  /// The king names a contract for the dealt hands.
  mutating func choose(_ contract: Trix.Contract) throws {
    guard !isComplete, deal == nil, let hands, remaining.contains(contract) else { throw IllegalMove() }
    self.hands = nil
    deal = Trix.Deal(contract, hands: hands, leader: king)
  }

  /// Scores the finished deal, then moves to the next contract or kingdom.
  mutating func finishDeal() throws {
    guard let deal, deal.isComplete else { throw IllegalMove() }
    let points = deal.points
    scores = zip(scores, points).map(+)
    history.append(Record(contract: deal.contract, king: king, points: points))
    remaining.removeAll { $0 == deal.contract }
    self.deal = nil
    if remaining.isEmpty {
      kingdom += 1
      isComplete = kingdom >= Trix.players
      remaining = isComplete ? [] : Trix.Contract.allCases
    }
  }

  /// The totals per scoring unit (partners in فريقين, each seat in
  /// يهودية), and the winning unit, nil on a tie.
  var standings: (totals: [Int], winner: Int?) {
    let units = options.teams ? [[0, 2], [1, 3]] : [[0], [1], [2], [3]]
    let totals = units.map { $0.reduce(0) { $0 + scores[$1] } }
    let leaders = totals.indices.filter { totals[$0] == totals.max() }
    return (totals, leaders.count == 1 ? leaders[0] : nil)
  }
}

// MARK: - The table

extension Trix.Table {
  /// A new session, with the cards of its first deal.
  init(options: Trix.Options = .init(), using generator: inout some RandomNumberGenerator) {
    var game = Trix.Game(options: options, using: &generator)
    try! game.beginDeal(hands: Trick.deal(using: &generator))
    self.init(game: game)
  }

  /// The player's cards: the dealt hand while the king chooses, then the
  /// deal's.
  var hand: [PlayingCard] {
    game.deal?.round.hands[Trix.human] ?? game.hands?[Trix.human] ?? []
  }

  /// The cards the player may play now: none while a trick is held.
  var playable: [PlayingCard] {
    isHeld ? [] : game.deal?.legalPlays(Trix.human) ?? []
  }

  /// The computer's seat that must act, nil while the table waits for the player.
  var computerSeat: Int? {
    guard !isHeld, !game.isComplete else { return nil }
    if game.hands != nil {
      return game.king == Trix.human ? nil : game.king
    }
    guard let deal = game.deal, !deal.isComplete, deal.turn != Trix.human else { return nil }
    return deal.turn
  }

  /// Plays a card. A trick that is not the deal's last stays on the table
  /// until the player goes on.
  mutating func play(_ card: PlayingCard, by seat: Int) throws {
    guard !isHeld, var deal = game.deal else { throw IllegalMove() }
    let done = deal.round.history.count
    try deal.play(card, by: seat)
    game.deal = deal
    isHeld = !deal.isComplete && deal.round.history.count > done
  }

  mutating func pass(by seat: Int) throws {
    guard !isHeld, var deal = game.deal else { throw IllegalMove() }
    try deal.pass(by: seat)
    game.deal = deal
  }

  /// The computer's seat names a contract when it is king, or plays.
  mutating func playComputer() throws {
    guard let seat = computerSeat else { throw IllegalMove() }
    if let hands = game.hands {
      guard let contract = Trix.chooseContract(for: hands[seat], remaining: game.remaining) else { throw IllegalMove() }
      return try game.choose(contract)
    }
    guard let deal = game.deal else { throw IllegalMove() }
    if let card = Trix.choosePlay(deal, seat: seat, options: game.options) {
      try play(card, by: seat)
    } else {
      try pass(by: seat)
    }
  }

  /// Scores the finished deal and deals `hands` for the next one, unless the
  /// session is over.
  mutating func nextDeal(hands: [[PlayingCard]]) throws {
    try game.finishDeal()
    isHeld = false
    if !game.isComplete {
      try game.beginDeal(hands: hands)
    }
  }

  /// Whether the session can be played. A damaged save fails this.
  var isWhole: Bool {
    let seats = 0..<Trix.players
    func whole(_ ids: [String]) -> Bool {
      ids.count == 52 && Set(ids).count == 52
    }
    guard game.scores.count == 4, seats.contains(game.firstKing), (0...4).contains(game.kingdom) else { return false }
    if let hands = game.hands {
      return game.deal == nil && hands.count == 4 && whole(hands.joined().map(\.id))
    }
    guard let deal = game.deal else { return game.isComplete }
    let round = deal.round
    let plays = round.history.flatMap(\.plays) + round.trick
    let laid = deal.layout.laid.flatMap { suit, powers in powers.map { PlayingCard(suit: suit, power: $0).id } }
    let ids = round.hands.joined().map(\.id) + round.trick.map(\.card.id) + round.collected.joined().map(\.id) + laid
    let used = [round.turn, round.leader] + plays.map(\.seat) + round.history.map(\.winner) + deal.out
    return round.hands.count == 4 && round.collected.count == 4 && whole(ids) && used.allSatisfy { seats.contains($0) }
      && Set(deal.out).count == deal.out.count && deal.out.count < 4
  }
}

// MARK: - The computer's play

/// The avoidance contracts share one habit: duck the trick, and throw the
/// contract's penalty card on someone else. التركس empties the hand fast. In
/// فريقين a partner who is already winning the trick is spared.
extension Trix {
  /// The card to play, or nil when the seat can only pass (التركس only).
  static func choosePlay(_ deal: Deal, seat: Int, options: Options) -> PlayingCard? {
    let legal = deal.legalPlays(seat)
    guard !legal.isEmpty else { return nil }
    if deal.contract == .trix {
      // The longest suit first, and in it the highest card.
      let groups = deal.round.hands[seat].bySuit
      return legal.max { a, b in
        (groups[a.suit, default: []].count, a.power) < (groups[b.suit, default: []].count, b.power)
      }
    }
    guard let led = deal.round.trick.first?.card.suit, let current = Trick.winner(deal.round.trick, trump: nil) else {
      let safe = legal.filter { !deal.contract.isPenalty($0) }
      return (safe.isEmpty ? legal : safe).lowest
    }
    if !deal.round.hands[seat].has(led) {
      if options.teams, current.seat == (seat + 2) % players {
        return legal.lowest
      }
      let penalties = legal.filter { deal.contract.isPenalty($0) }
      return (penalties.isEmpty ? legal : penalties).highest
    }
    let ducks = legal.filter { !($0.suit == led && $0.power > current.card.power) }
    return (ducks.isEmpty ? legal : ducks).lowest
  }

  /// The contract the king should name for this hand: the best fit, the
  /// first of equals.
  static func chooseContract(for hand: [PlayingCard], remaining: [Contract]) -> Contract? {
    remaining.max { fit(hand, $0) < fit(hand, $1) }
  }

  /// How well a hand suits a contract.
  static func fit(_ hand: [PlayingCard], _ contract: Contract) -> Double {
    let bySuit = hand.bySuit
    let rankSum = Double(hand.reduce(0) { $0 + $1.power })
    switch contract {
    case .queens:
      return -25 * Double(hand.filter { $0.rank == 12 }.count) - rankSum / 20
    case .diamonds:
      return -10 * Double(bySuit[.diamonds, default: []].count) - rankSum / 20
    case .kingOfHearts:
      return (hand.contains { $0.id == "H13" } ? -75 : 0) - Double(bySuit[.hearts, default: []].count * 2)
    case .tricks:
      return -rankSum / 4
    case .trix:
      let runs = PlayingCard.Suit.allCases.reduce(0) { $0 + longestRun(bySuit[$1, default: []]) }
      return 10 * Double(runs) - rankSum / 40
    }
  }

  /// The longest set of consecutive powers in one suit: a rough measure of
  /// how fast it sheds.
  private static func longestRun(_ cards: [PlayingCard]) -> Int {
    var best = 0
    var run = 0
    var previous = -2
    for power in Set(cards.map(\.power)).sorted() {
      run = power == previous + 1 ? run + 1 : 1
      previous = power
      best = max(best, run)
    }
    return best
  }
}
