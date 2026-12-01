@testable import SyrianZone
import Testing

/// The website's cases for remembered tallies
/// (`resources/js/Pages/Promises/_lib/useVote.test.ts`), and the local count
/// of a debug build.
struct PromiseVotesTests {
  private func tally(_ yes: Int, _ no: Int) -> PromiseTally {
    PromiseTally(yes: yes, no: no)
  }

  @Test
  func theBallotReplacesTheTallyItsVoteMadeStale() {
    let saved = tally(4, 2)
    let ballot = PromiseBallot(believes: true, votes: tally(5, 2), replacing: saved, after: nil)
    #expect(PromiseBallot.newest(ballot, server: saved) == tally(5, 2))
  }

  @Test
  func aFreshTallyWinsWhenAnotherVoterChangedTheirAnswer() {
    let ballot = PromiseBallot(believes: true, votes: tally(5, 2), replacing: tally(4, 2), after: nil)
    #expect(PromiseBallot.newest(ballot, server: tally(4, 3)) == tally(4, 3))
  }

  @Test
  func aChangedAnswerStillReplacesEveryTallyBeforeIt() {
    let saved = tally(4, 2)
    let afterFirst = tally(5, 2)
    let first = PromiseBallot(believes: true, votes: afterFirst, replacing: saved, after: nil)
    let second = PromiseBallot(believes: false, votes: tally(4, 3), replacing: afterFirst, after: first)
    #expect(PromiseBallot.newest(second, server: saved) == tally(4, 3))
    #expect(PromiseBallot.newest(second, server: afterFirst) == tally(4, 3))
  }

  @Test
  func aPageMayCarryTheTallyTheVoteReturned() {
    let unchanged = tally(4, 2)
    let ballot = PromiseBallot(believes: true, votes: unchanged, replacing: unchanged, after: nil)
    #expect(ballot.replaced.isEmpty)
  }

  @Test
  func aPromiseNotVotedOnIsLeftAlone() {
    #expect(PromiseBallot.newest(nil, server: tally(1, 1)) == tally(1, 1))
  }

  @Test
  func aFirstAnswerAddsOneVoteAndAChangedOneMovesIt() {
    #expect(tally(4, 2).moving(to: true, from: nil) == tally(5, 2))
    #expect(tally(4, 2).moving(to: false, from: nil) == tally(4, 3))
    #expect(tally(5, 2).moving(to: false, from: true) == tally(4, 3))
    #expect(tally(4, 3).moving(to: true, from: false) == tally(5, 2))
  }

  @Test
  func theShareOfYesIsAWholePercent() {
    #expect(tally(41, 135).yesPercent == 23)
    #expect(tally(1, 2).yesPercent == 33)
    #expect(tally(0, 0).yesPercent == 0)
    #expect(tally(0, 0).total == 0)
  }
}
