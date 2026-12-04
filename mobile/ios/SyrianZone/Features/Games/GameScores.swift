import Foundation

// A port of the web's game records (resources/js/Pages/Games/_lib/scores.ts).
// The records stay on the device: /games has no account sync. The web keeps
// them in localStorage, the app keeps this one value in a file (`.gameScores`).
// It only needs Foundation, so it compiles and tests off a Mac.

/// Two shapes of record, by the game's slug in `resources/data/games.json`. A
/// run game keeps one best number (2048's highest score, solitaire's shortest
/// time). A match game keeps a tally of wins and losses (tarneeb, trix).
struct GameScores: Codable, Equatable, Sendable {
  /// 2048 wants the biggest score, solitaire the shortest time.
  enum Compare: Sendable {
    case higher, lower
  }

  enum MatchResult: Sendable {
    case win, loss, draw
  }

  struct MatchStats: Codable, Equatable, Sendable {
    var played = 0
    var wins = 0
    var losses = 0
    var draws = 0
  }

  private var records: [String: Int] = [:]
  private var matches: [String: MatchStats] = [:]

  /// A game's best number, or 0 when it has none yet.
  func record(_ slug: String) -> Int {
    records[slug] ?? 0
  }

  /// Keeps `value` when it beats the record. Returns the record to show and
  /// whether this run set it. A `lower` record that nothing has set yet is 0,
  /// and any value beats it.
  @discardableResult
  mutating func record(_ slug: String, _ value: Int, _ compare: Compare) -> (record: Int, improved: Bool) {
    let current = record(slug)
    let improved = switch compare {
    case .higher: value > current
    case .lower: current == 0 || value < current
    }
    if improved {
      records[slug] = value
    }
    return (improved ? value : current, improved)
  }

  /// A match game's tally, empty before its first match.
  func stats(_ slug: String) -> MatchStats {
    matches[slug] ?? MatchStats()
  }

  /// Counts a finished match. Returns the new tally.
  @discardableResult
  mutating func recordMatch(_ slug: String, _ result: MatchResult) -> MatchStats {
    var next = stats(slug)
    next.played += 1
    switch result {
    case .win: next.wins += 1
    case .loss: next.losses += 1
    case .draw: next.draws += 1
    }
    matches[slug] = next
    return next
  }
}
