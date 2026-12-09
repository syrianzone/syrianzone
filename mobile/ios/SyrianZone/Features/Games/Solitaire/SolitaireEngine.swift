import Foundation

// A port of the web's Klondike rules (resources/js/Pages/Games/_lib/solitaire.ts).
// Change both together. The board is a plain value and every move gives a new
// `Deal`, which is what makes undo an array of deals. The card and the deck
// come from the shared card kit. This file is only the part that is Klondike.
// It only needs Foundation, so it compiles and tests off a Mac.

enum Solitaire {
  enum Source: Equatable, Sendable {
    case waste
    case foundation(Int)
    case tableau(column: Int, cardIndex: Int)

    /// The pile the source is on, as somewhere to drop a card. Nothing ever
    /// moves back into the waste.
    var pile: Destination? {
      switch self {
      case .waste: nil
      case .foundation(let index): .foundation(index)
      case .tableau(let column, _): .tableau(column)
      }
    }

    /// Whether lifting this card also lifts `other`: a tableau card takes the
    /// cards on top of it along.
    func lifts(_ other: Source) -> Bool {
      if case .tableau(let column, let cardIndex) = self, case .tableau(column, let otherIndex) = other {
        return otherIndex >= cardIndex
      }
      return self == other
    }
  }

  enum Destination: Equatable, Sendable {
    case foundation(Int)
    case tableau(Int)

    var isFoundation: Bool {
      if case .foundation = self {
        true
      } else {
        false
      }
    }
  }

  struct Move: Equatable, Sendable {
    let from: Source
    let to: Destination
  }

  struct Deal: Codable, Equatable, Sendable {
    var stock: [PlayingCard] = []
    var waste: [PlayingCard] = []
    var foundations: [[PlayingCard]] = Array(repeating: [], count: 4)
    /// Seven columns, left to right.
    var tableau: [[PlayingCard]] = Array(repeating: [], count: 7)
  }
}

// MARK: - Rules

extension Solitaire.Deal {
  /// A shuffled deal: columns of 1 to 7 cards, the last card of each face up,
  /// and the other 24 cards in the stock.
  init(using generator: inout some RandomNumberGenerator) {
    var deck = PlayingCard.deck().shuffled(using: &generator)
    tableau = (1...7).map { count in
      var column = Array(deck.prefix(count))
      deck.removeFirst(count)
      column[count - 1].faceUp = true
      return column
    }
    stock = deck
  }

  /// Whether this is one whole deck in the piles a deal has. A save that
  /// fails this is damaged and must not be played.
  var isWhole: Bool {
    let cards = ([stock, waste] + foundations + tableau).joined()
    return foundations.count == 4 && tableau.count == 7
      && cards.count == 52 && Set(cards.map(\.id)) == Set(PlayingCard.deck().map(\.id))
  }

  /// The cards a source would lift, or nil when nothing can be lifted from
  /// it. From a tableau column this is a run, the chosen card and everything
  /// on top of it, and every card of the run must already be face up.
  func liftable(_ from: Solitaire.Source) -> [PlayingCard]? {
    switch from {
    case .waste:
      return waste.last.flatMap { $0.faceUp ? [$0] : nil }
    case .foundation(let index):
      guard foundations.indices.contains(index) else { return nil }
      return foundations[index].last.flatMap { $0.faceUp ? [$0] : nil }
    case .tableau(let column, let cardIndex):
      guard tableau.indices.contains(column), tableau[column].indices.contains(cardIndex) else { return nil }
      let run = Array(tableau[column][cardIndex...])
      return run.allSatisfy(\.faceUp) ? run : nil
    }
  }

  /// Tableau stacks descend and alternate colour. Only a King starts an empty one.
  private static func tableauAccepts(_ target: PlayingCard?, _ moving: PlayingCard) -> Bool {
    guard let target else { return moving.rank == PlayingCard.ranks }
    return target.rank == moving.rank + 1 && target.isRed != moving.isRed
  }

  /// Foundations build up in one suit, Ace first.
  private static func foundationAccepts(_ pile: [PlayingCard], _ moving: PlayingCard) -> Bool {
    guard let first = pile.first else { return moving.rank == 1 }
    return first.suit == moving.suit && moving.rank == pile.count + 1
  }

  /// The card a move onto a pile would land on.
  func top(of pile: Solitaire.Destination) -> PlayingCard? {
    switch pile {
    case .foundation(let index): foundations[index].last
    case .tableau(let column): tableau[column].last
    }
  }

  func canMove(_ from: Solitaire.Source, to: Solitaire.Destination) -> Bool {
    guard let run = liftable(from), let head = run.first else { return false }
    switch to {
    // A run moves as a whole, so only a single card reaches a foundation.
    case .foundation(let index): return run.count == 1 && Self.foundationAccepts(foundations[index], head)
    case .tableau: return Self.tableauAccepts(top(of: to), head)
    }
  }

  /// The deal after a move, or nil when the move is not legal.
  func moving(_ from: Solitaire.Source, to: Solitaire.Destination) -> Self? {
    guard canMove(from, to: to), let run = liftable(from) else { return nil }
    var next = self
    switch from {
    case .waste:
      next.waste.removeLast()
    case .foundation(let index):
      next.foundations[index].removeLast()
    case .tableau(let column, let cardIndex):
      next.tableau[column].removeSubrange(cardIndex...)
      // Turning up the card this uncovers is what makes a buried column
      // playable again.
      if let last = next.tableau[column].indices.last {
        next.tableau[column][last].faceUp = true
      }
    }
    switch to {
    case .foundation(let index): next.foundations[index] += run
    case .tableau(let column): next.tableau[column] += run
    }
    return next
  }

  /// Turns the top stock card onto the waste. With the stock empty, turns the
  /// waste back over into it.
  func drawingStock() -> Self {
    var next = self
    if var drawn = next.stock.popLast() {
      drawn.faceUp = true
      next.waste.append(drawn)
    } else {
      next.stock = waste.reversed().map { card in
        var card = card
        card.faceUp = false
        return card
      }
      next.waste = []
    }
    return next
  }

  var canDraw: Bool {
    !stock.isEmpty || !waste.isEmpty
  }

  var isWon: Bool {
    foundations.allSatisfy { $0.count == PlayingCard.ranks }
  }

  /// Every move worth making, for the hint and for the "no moves left" check.
  ///
  /// Two kinds are left out. A pile never offers a move onto itself, and a
  /// card is never offered from one foundation to another: moving an Ace to
  /// the next empty foundation is legal but never useful, and would bury the
  /// real hints. The only reason to take a card off a foundation is to put it
  /// back on the tableau.
  var availableMoves: [Solitaire.Move] {
    var sources: [Solitaire.Source] = [.waste] + foundations.indices.map(Solitaire.Source.foundation)
    for (column, cards) in tableau.enumerated() {
      sources += cards.indices.map { Solitaire.Source.tableau(column: column, cardIndex: $0) }
    }
    return sources.filter { liftable($0) != nil }.flatMap { from in
      let piles = (from.pile?.isFoundation == true ? [] : foundations.indices.map(Solitaire.Destination.foundation))
        + tableau.indices.map(Solitaire.Destination.tableau)
      return piles.filter { $0 != from.pile && canMove(from, to: $0) }.map { Solitaire.Move(from: from, to: $0) }
    }
  }

  /// Whether sending a card to its foundation now could never be regretted.
  /// This is the usual Klondike rule of thumb, not a proof. A card is safe
  /// when it is a King (nothing is ever built on a King in the tableau), or
  /// when the two foundations of the other colour are level, so the next card
  /// of that colour can already go up and nothing has to come back down.
  ///
  /// The check is cautious on purpose: when it says no, the player just moves
  /// the card. The web lists a third case, a 2 whose own-colour foundations
  /// both hold a 2, which can never be true while that 2 is still in play.
  private func isFoundationSafe(_ card: PlayingCard) -> Bool {
    if card.rank == PlayingCard.ranks {
      return true
    }
    let heights = PlayingCard.Suit.allCases
      .filter { $0.isRed != card.isRed }
      .map { suit in foundations.first { $0.first?.suit == suit }?.count ?? 0 }
    return heights[0] == heights[1]
  }

  /// The move that sends the next safe card up to its foundation, if there is one.
  var safeFoundationMove: Solitaire.Move? {
    availableMoves.first { move in
      guard move.to.isFoundation, let run = liftable(move.from) else { return false }
      return run.count == 1 && isFoundationSafe(run[0])
    }
  }

  /// Sends up every card that is safe to send, one at a time.
  func autoMoved() -> Self {
    var current = self
    // Each pass sends one card up, and there are 52.
    for _ in 0..<52 {
      guard let move = current.safeFoundationMove, let next = current.moving(move.from, to: move.to) else { break }
      current = next
    }
    return current
  }
}

// MARK: - Game

extension Solitaire {
  /// One game as the screen plays it: what the web's Solitaire component
  /// keeps in its state, with the taps that change it. It is also what is
  /// saved, so a game comes back with its undo history.
  struct Game: Codable, Equatable, Sendable {
    /// The pick and the hint are of the moment: they are not saved.
    private enum CodingKeys: String, CodingKey {
      case deal, history, moves, elapsed
    }

    var deal: Deal
    /// The deals before this one, oldest first, at most 100.
    var history: [Deal] = []
    var moves = 0
    /// Seconds played.
    var elapsed = 0
    /// The card the player picked up, waiting for somewhere to go.
    var selection: Source?
    /// The move the last hint pointed at.
    var hint: Move?

    var isWon: Bool {
      deal.isWon
    }

    /// Nothing left to do: no card to draw and no move to make.
    var isStuck: Bool {
      !isWon && !deal.canDraw && deal.availableMoves.isEmpty
    }

    /// Whether `finish` would send a card up: when the screen offers it. A
    /// card that can go up but is not safe to send does not count, or the
    /// button would be there and do nothing.
    var canFinish: Bool {
      deal.safeFoundationMove != nil
    }

    /// Whether every deal in the game is a whole deck: false for a damaged save.
    var isWhole: Bool {
      ([deal] + history).allSatisfy(\.isWhole)
    }

    private mutating func commit(_ next: Deal) {
      history = history.suffix(99) + [deal]
      deal = next
      selection = nil
      hint = nil
    }

    /// Makes a move when it is legal. Returns whether it was made.
    @discardableResult
    mutating func move(_ from: Source, to: Destination) -> Bool {
      guard let next = deal.moving(from, to: to) else { return false }
      moves += 1
      commit(next)
      return true
    }

    mutating func drawStock() {
      guard deal.canDraw else { return }
      moves += 1
      commit(deal.drawingStock())
    }

    mutating func undo() {
      guard let previous = history.popLast() else { return }
      // A step is one move, except `finish`, which counts each card it sent
      // up. Only a finish sends up more than one card, so the cards it took
      // back are the moves to take back. The website takes back one move.
      let sent = deal.foundations.joined().count - previous.foundations.joined().count
      deal = previous
      moves = max(0, moves - max(1, sent))
      selection = nil
      hint = nil
    }

    /// A tap on a card. It is where the picked card goes when that move is
    /// legal, and the new pick when it is not or when nothing is picked. A
    /// second tap on the pick sends it to a foundation when one takes it (the
    /// web's double click), and puts it down when none does.
    mutating func tap(_ from: Source) {
      guard deal.liftable(from) != nil else { return }
      if let selection, selection != from, let pile = from.pile, move(selection, to: pile) {
        return
      }
      if selection != from {
        selection = from
      } else if from.pile?.isFoundation == true || !(0..<4).contains(where: { move(from, to: .foundation($0)) }) {
        // A card already on a foundation stays there: an Ace would otherwise
        // hop to the next empty one.
        selection = nil
      }
    }

    /// A tap on an empty pile: where the picked card goes, if it can.
    mutating func tap(empty pile: Destination) {
      if let selection {
        move(selection, to: pile)
      }
    }

    /// Points at a move: one that reaches a foundation when there is one.
    mutating func showHint() {
      let candidates = deal.availableMoves
      hint = candidates.first { $0.to.isFoundation } ?? candidates.first
      if let hint {
        selection = hint.from
      }
    }

    /// Sends up every card that is safe to send.
    mutating func finish() {
      let next = deal.autoMoved()
      guard next != deal else { return }
      moves += next.foundations.joined().count - deal.foundations.joined().count
      commit(next)
    }

    /// One more second on the clock, which stops when the game is won.
    mutating func tick() {
      if !isWon {
        elapsed += 1
      }
    }
  }
}

extension Solitaire.Game {
  init(using generator: inout some RandomNumberGenerator) {
    self.init(deal: Solitaire.Deal(using: &generator))
  }
}
