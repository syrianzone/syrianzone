import Foundation

// A port of the web's card kit (resources/js/Domain/games/cards.ts): the card
// value, the deck, and the names and pip geometry every card game draws from.
// It knows no game's rules, so solitaire, tarneeb and trix share it. It only
// needs Foundation, so it compiles and tests off a Mac.

/// One card. Rank 1 is the Ace, 13 the King.
struct PlayingCard: Equatable, Identifiable, Sendable {
  enum Suit: String, CaseIterable, Sendable {
    case spades = "S"
    case hearts = "H"
    case diamonds = "D"
    case clubs = "C"

    /// The suit as players say it, for accessible names.
    var nameAr: String {
      switch self {
      case .spades: "بستوني"
      case .hearts: "كبة"
      case .diamonds: "ديناري"
      case .clubs: "سباتي"
      }
    }

    /// The SF Symbol that draws the suit. A symbol, not the ♥ character,
    /// which iOS may draw as an emoji that ignores the card's colour.
    var symbol: String {
      switch self {
      case .spades: "suit.spade.fill"
      case .hearts: "suit.heart.fill"
      case .diamonds: "suit.diamond.fill"
      case .clubs: "suit.club.fill"
      }
    }

    var isRed: Bool {
      self == .hearts || self == .diamonds
    }
  }

  static let ranks = 13
  static let rankLabels = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"]

  let rank: Int
  let suit: Suit
  /// Display state, not identity: each game decides when a card is up
  /// (solitaire flips cards as they are uncovered, a trick game shows its own
  /// hand up and its opponents' down).
  var faceUp = false

  var id: String {
    "\(suit.rawValue)\(rank)"
  }

  var rankLabel: String {
    Self.rankLabels[rank]
  }

  /// The card as a screen reader should say it: "10 كبة".
  var name: String {
    "\(rankLabel) \(suit.nameAr)"
  }

  var isRed: Bool {
    suit.isRed
  }

  /// A jack, queen or king: drawn as its letter, not as pips.
  var isCourt: Bool {
    rank >= 11
  }

  /// The 52 cards, face down, suit by suit.
  static func deck() -> [PlayingCard] {
    Suit.allCases.flatMap { suit in
      (1...ranks).map { PlayingCard(rank: $0, suit: suit) }
    }
  }
}

// MARK: - Storage

/// Saved as one small number: a solitaire game keeps its undo history, which
/// is thousands of cards.
extension PlayingCard: Codable {
  init(from decoder: Decoder) throws {
    let container = try decoder.singleValueContainer()
    let code = try container.decode(Int.self)
    guard (0..<2 * Suit.allCases.count * Self.ranks).contains(code) else {
      throw DecodingError.dataCorruptedError(in: container, debugDescription: "Not a card: \(code)")
    }
    self.init(rank: code / 2 % Self.ranks + 1, suit: Suit.allCases[code / 2 / Self.ranks], faceUp: code % 2 == 1)
  }

  func encode(to encoder: Encoder) throws {
    var container = encoder.singleValueContainer()
    let suitIndex = Suit.allCases.firstIndex(of: suit) ?? 0
    try container.encode((suitIndex * Self.ranks + rank - 1) * 2 + (faceUp ? 1 : 0))
  }
}

// MARK: - Pips

extension PlayingCard {
  /// Where one pip sits on a number card, as percentages of the card box.
  struct Pip: Equatable, Sendable {
    let x: Double
    let y: Double

    /// A real deck mirrors everything below the middle line. Without that a
    /// card reads as lopsided.
    var flip: Bool {
      y > 50
    }
  }

  /// The pips of each number card, 2 to 10: the traditional three columns by
  /// seven rows. Aces and court cards are not here, they get a centre
  /// treatment instead.
  static let pips: [Int: [Pip]] = {
    let (left, centre, right) = (34.0, 50.0, 66.0)
    let rows = [15.0, 27, 39, 50, 61, 73, 85]
    func sides(_ row: Int) -> [Pip] {
      [Pip(x: left, y: rows[row]), Pip(x: right, y: rows[row])]
    }
    func middle(_ row: Int) -> Pip {
      Pip(x: centre, y: rows[row])
    }
    let six = sides(0) + sides(3) + sides(6)
    // Two columns of four. The 9 and the 10 share this outer field and differ
    // only in their centre pips, as in a real deck.
    let eight = [left, right].flatMap { x in [0, 2, 4, 6].map { Pip(x: x, y: rows[$0]) } }
    return [
      2: [middle(0), middle(6)],
      3: [middle(0), middle(3), middle(6)],
      4: sides(0) + sides(6),
      5: sides(0) + [middle(3)] + sides(6),
      6: six,
      7: six + [middle(1)],
      8: six + [middle(1), middle(5)],
      9: eight + [middle(3)],
      10: eight + [middle(1), middle(5)]
    ]
  }()
}
