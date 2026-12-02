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

/// This device's answer on one promise, with the tally that answer returned
/// and when.
///
/// The page keeps its saved copy for an hour, and a copy saved before the
/// vote leaves the vote out. Shown as it is, it would put the person's answer
/// beside a count without it. So the ballot's tally stands in for a page
/// saved before the vote, and a page saved after it wins.
///
/// NOTE: a refresh that left before the vote and lands after it is taken for
/// a page saved after the vote. It shows the count without the vote until
/// the next refresh.
struct PromiseBallot: Codable, Equatable, Sendable {
  var believes: Bool
  var votes: PromiseTally
  /// Nil on a ballot kept by a build that did not record the time. Its
  /// answer still counts as given. Its tally is not shown.
  var votedAt: Date?
  /// Who answered, as the server tells voters apart: `user:<id>` for an
  /// account, `device` for a guest. Nil on a ballot kept by a build that
  /// did not record it, which was always a guest's.
  var voter: String?

  /// The server keeps an account's vote apart from the device's, so an
  /// answer is shown as given only to the voter who gave it.
  static func voter(_ account: AccountUser?) -> String {
    account.map { "user:\($0.id)" } ?? "device"
  }

  /// `ballot` when `voter` gave it.
  static func mine(_ ballot: PromiseBallot?, voter: String) -> PromiseBallot? {
    ballot.flatMap { ($0.voter ?? "device") == voter ? $0 : nil }
  }

  /// The tally to show: the ballot's own when the page was saved before the vote.
  static func newest(_ ballot: PromiseBallot?, server: PromiseTally, savedAt: Date?) -> PromiseTally {
    guard let ballot, let votedAt = ballot.votedAt, let savedAt, savedAt < votedAt else { return server }
    return ballot.votes
  }

  /// The tally a vote leaves: the server's answer, or, from a debug build
  /// that sends nothing, the voter's own count moved to the new answer.
  /// That count starts from the voter's last ballot when there is one: a
  /// refreshed page holds the server's tally, which never had the debug
  /// answer in it, so moving the answer out of it would go below zero.
  static func after(voting believes: Bool, server tally: PromiseTally?, shown: PromiseTally, mine: PromiseBallot?) -> PromiseTally {
    tally ?? (mine?.votes ?? shown).moving(to: believes, from: mine?.believes)
  }
}
