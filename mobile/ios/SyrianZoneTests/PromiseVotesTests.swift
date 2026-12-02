@testable import SyrianZone
import Foundation
import Testing

/// Which tally a promise's page shows after this device voted, and the local
/// count of a debug build.
struct PromiseVotesTests {
  private let voted = Date(timeIntervalSince1970: 1_000_000)

  private func tally(_ yes: Int, _ no: Int) -> PromiseTally {
    PromiseTally(yes: yes, no: no)
  }

  private func ballot(_ yes: Int, _ no: Int, at time: Date?) -> PromiseBallot {
    PromiseBallot(believes: true, votes: tally(yes, no), votedAt: time)
  }

  @Test
  func theBallotsTallyStandsInForAPageSavedBeforeTheVote() {
    let saved = voted.addingTimeInterval(-60)
    #expect(PromiseBallot.newest(ballot(5, 2, at: voted), server: tally(4, 2), savedAt: saved) == tally(5, 2))
  }

  @Test
  func aPageSavedAfterTheVoteWinsEvenWithATallySeenBefore() {
    // Another voter changed their answer: the true tally is again the one
    // the page showed before this device voted.
    let saved = voted.addingTimeInterval(60)
    #expect(PromiseBallot.newest(ballot(5, 2, at: voted), server: tally(4, 2), savedAt: saved) == tally(4, 2))
  }

  @Test
  func aPageOfUnknownAgeIsLeftAlone() {
    #expect(PromiseBallot.newest(ballot(5, 2, at: voted), server: tally(4, 2), savedAt: nil) == tally(4, 2))
  }

  @Test
  func aPromiseNotVotedOnIsLeftAlone() {
    #expect(PromiseBallot.newest(nil, server: tally(1, 1), savedAt: voted) == tally(1, 1))
  }

  @Test
  func aBallotFromTheBuildBeforeVoteTimesStillDecodes() throws {
    let file = Data(#"{"9":{"believes":true,"votes":{"yes":5,"no":2},"replaced":[{"yes":4,"no":2}]}}"#.utf8)
    let ballots = try JSONDecoder().decode([Int: PromiseBallot].self, from: file)
    #expect(ballots[9]?.believes == true)
    #expect(ballots[9]?.votedAt == nil)
    #expect(PromiseBallot.newest(ballots[9], server: tally(4, 2), savedAt: .distantPast) == tally(4, 2))
  }

  @Test
  func aBallotSurvivesTheRoundTripThroughItsFile() throws {
    let ballots = [9: ballot(5, 2, at: voted)]
    let file = try JSONEncoder().encode(ballots)
    #expect(try JSONDecoder().decode([Int: PromiseBallot].self, from: file) == ballots)
  }

  @Test
  func aFirstAnswerAddsOneVoteAndAChangedOneMovesIt() {
    #expect(tally(4, 2).moving(to: true, from: nil) == tally(5, 2))
    #expect(tally(4, 2).moving(to: false, from: nil) == tally(4, 3))
    #expect(tally(5, 2).moving(to: false, from: true) == tally(4, 3))
    #expect(tally(4, 3).moving(to: true, from: false) == tally(5, 2))
  }

  @Test
  func anAnswerIsShownOnlyToTheVoterWhoGaveIt() {
    let account = AccountUser(id: 7, name: "سلمى", email: "salma@example.com")
    #expect(PromiseBallot.voter(nil) == "device")
    #expect(PromiseBallot.voter(account) == "user:7")

    // A guest's ballot, also one kept before the voter was recorded.
    let guest = ballot(5, 2, at: voted)
    #expect(PromiseBallot.mine(guest, voter: "device") == guest)
    #expect(PromiseBallot.mine(guest, voter: "user:7") == nil)

    var accounts = ballot(5, 2, at: voted)
    accounts.voter = "user:7"
    #expect(PromiseBallot.mine(accounts, voter: "user:7") == accounts)
    #expect(PromiseBallot.mine(accounts, voter: "user:8") == nil)
    #expect(PromiseBallot.mine(accounts, voter: "device") == nil)
  }

  @Test
  func aDebugVoteChangedAfterARefreshNeverGoesBelowZero() {
    // A debug build sends nothing. It answered yes on an empty tally, then
    // the page was refreshed, so it shows the server's 0 and 0 again.
    let mine = PromiseBallot(believes: true, votes: tally(1, 0), votedAt: voted)
    #expect(PromiseBallot.after(voting: false, server: nil, shown: tally(0, 0), mine: mine) == tally(0, 1))
    // A first answer adds to what the page shows.
    #expect(PromiseBallot.after(voting: true, server: nil, shown: tally(4, 2), mine: nil) == tally(5, 2))
    // The server's own tally always wins.
    #expect(PromiseBallot.after(voting: false, server: tally(9, 9), shown: tally(4, 2), mine: mine) == tally(9, 9))
  }

  @Test
  func theShareOfYesIsAWholePercent() {
    #expect(tally(41, 135).yesPercent == 23)
    #expect(tally(1, 2).yesPercent == 33)
    #expect(tally(0, 0).yesPercent == 0)
    #expect(tally(0, 0).total == 0)
  }
}
