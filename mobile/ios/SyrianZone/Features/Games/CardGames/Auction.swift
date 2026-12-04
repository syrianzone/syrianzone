import Foundation

// A port of the web's auction and match (resources/js/Pages/Games/_lib/
// cardGames/bidding.ts and match.ts). Change both together. It only needs
// Foundation, so it compiles and tests off a Mac.

/// An ascending auction: the seats take turns to bid higher than the best
/// bid so far or to pass, until all but the high bidder have passed. When
/// nobody bids, everyone passes and there is no contract.
struct Auction: Codable, Equatable, Sendable {
  enum Call: Codable, Equatable, Sendable {
    case bid(seat: Int, value: Int)
    case pass(seat: Int)
  }

  /// Seats in bidding order.
  let order: [Int]
  let minimum: Int
  let maximum: Int
  /// Index into `order` of the seat on turn.
  var turn = 0
  var highBid: Int?
  var highSeat: Int?
  /// Seats that passed, in the order they did.
  var passed: [Int] = []
  var calls: [Call] = []
  var isComplete = false
  /// The winning seat, or nil when everyone passed.
  var declarer: Int?

  init(order: [Int], minimum: Int, maximum: Int) throws {
    guard order.count >= 2, minimum <= maximum else { throw IllegalMove() }
    self.order = order
    self.minimum = minimum
    self.maximum = maximum
  }

  /// The seat on turn.
  var seat: Int {
    order[turn]
  }

  var legalBids: [Int] {
    isComplete ? [] : Array(stride(from: (highBid ?? minimum - 1) + 1, through: maximum, by: 1))
  }

  mutating func bid(_ value: Int, by seat: Int) throws {
    guard !isComplete, seat == self.seat, legalBids.contains(value) else { throw IllegalMove() }
    highBid = value
    highSeat = seat
    calls.append(.bid(seat: seat, value: value))
    settle()
  }

  mutating func pass(by seat: Int) throws {
    guard !isComplete, seat == self.seat, seat != highSeat else { throw IllegalMove() }
    passed.append(seat)
    calls.append(.pass(seat: seat))
    settle()
  }

  /// Moves to the next seat still in, or settles the auction. With a bid on
  /// the table it ends when all but the high bidder have passed. With no bid
  /// it runs until every seat has passed, so the last seat can still open.
  private mutating func settle() {
    let active = order.filter { !passed.contains($0) }
    if highSeat != nil, active.count <= 1 {
      isComplete = true
      declarer = highSeat
    } else if highSeat == nil, active.isEmpty {
      isComplete = true
    } else {
      repeat {
        turn = (turn + 1) % order.count
      } while passed.contains(order[turn])
    }
  }
}

/// A run of rounds played until one scoring unit reaches a target. A unit is
/// a team in tarneeb, or one seat in a game played alone.
struct CardMatch: Codable, Equatable, Sendable {
  let players: Int
  /// The seats of each unit.
  let units: [[Int]]
  let target: Int
  /// Rounds played so far.
  var round = 0
  var dealer: Int
  /// Points per unit, in `units` order.
  var scores: [Int]
  /// Index into `units` of the winner, nil while the match is on.
  var winner: Int?

  /// With no `units`, every seat plays alone.
  init(players: Int, units: [[Int]]? = nil, target: Int, dealer: Int = 0) throws {
    let units = units ?? (0..<players).map { [$0] }
    let seats = Array(units.joined())
    guard players >= 2, seats.count == players, Set(seats).count == players else { throw IllegalMove() }
    self.players = players
    self.units = units
    self.target = target
    self.dealer = dealer
    scores = units.map { _ in 0 }
  }

  func unit(of seat: Int) -> Int? {
    units.firstIndex { $0.contains(seat) }
  }

  var isOver: Bool {
    winner != nil
  }

  /// Adds one round's points, one per unit, then passes the deal on. A unit
  /// that reaches the target wins. When two reach it on the same round, the
  /// higher score wins, and an exact tie leaves the match open.
  mutating func apply(_ points: [Int]) throws {
    guard points.count == units.count else { throw IllegalMove() }
    scores = zip(scores, points).map(+)
    if winner == nil {
      let reached = scores.indices.filter { scores[$0] >= target }
      let best = reached.map { scores[$0] }.max()
      let leaders = reached.filter { scores[$0] == best }
      if leaders.count == 1 {
        winner = leaders[0]
      }
    }
    round += 1
    dealer = Trick.next(after: dealer, players: players)
  }
}
