import Foundation

/// How many people expect a promise to be kept, and how many do not. Only
/// these totals ever leave the server.
struct PromiseTally: Codable, Equatable, Sendable {
  var yes: Int
  var no: Int

  var total: Int {
    yes + no
  }

  var yesPercent: Int {
    PromiseText.percent(yes, of: total)
  }

  /// The tally after one voter answers `believes`, having answered
  /// `previous` before. A debug build counts its own answers this way: it
  /// never sends them, so the server has no tally to return.
  func moving(to believes: Bool, from previous: Bool?) -> PromiseTally {
    var tally = self
    if previous == true {
      tally.yes -= 1
    } else if previous == false {
      tally.no -= 1
    }
    if believes {
      tally.yes += 1
    } else {
      tally.no += 1
    }
    return tally
  }
}

/// This device's answer on one promise, with the tally that answer returned.
///
/// The page keeps its saved copy for an hour, and that copy predates the
/// vote. Shown as it is, it would put the person's answer beside a count
/// that leaves it out. So the ballot remembers which server tallies it
/// replaced and overrides only those. A tally it has not seen came from the
/// server after the vote and wins, even when the total is unchanged (another
/// voter changed their answer). This is the website's `newestVotes` and
/// `rememberVotes` (`Pages/Promises/_lib/useVote.ts`).
struct PromiseBallot: Codable, Equatable, Sendable {
  var believes: Bool
  var votes: PromiseTally
  var replaced: [PromiseTally]

  /// Records the tally a vote returned and the server tally it makes stale.
  init(believes: Bool, votes: PromiseTally, replacing server: PromiseTally, after previous: PromiseBallot?) {
    self.believes = believes
    self.votes = votes
    // A fresh page may rightly carry the tally this vote returned.
    replaced = ((previous?.replaced ?? []) + [server]).filter { $0 != votes }
  }

  /// The tally to show: the ballot's own when `server` is one it replaced.
  static func newest(_ ballot: PromiseBallot?, server: PromiseTally) -> PromiseTally {
    ballot.flatMap { $0.replaced.contains(server) ? $0.votes : nil } ?? server
  }
}
