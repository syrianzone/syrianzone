@testable import SyrianZone
import Foundation
import Testing

/// The web's scores.test.ts, case for case. Its storage cases have no
/// counterpart here: the app keeps `GameScores` and each game's save in files
/// through `@Shared`, which gives the default back when a file is missing or
/// does not decode. What can be checked off a Mac is that damaged data does not
/// decode, and that good data comes back as it was.
struct GameScoresTests {
  // MARK: - Best-record games

  @Test
  func keepsTheBiggestScoreForAHigherRecord() {
    var scores = GameScores()
    #expect(scores.record("2048", 100, .higher) == (100, true))
    #expect(scores.record("2048", 50, .higher) == (100, false))
    #expect(scores.record("2048", 200, .higher) == (200, true))
    #expect(scores.record("2048") == 200)
  }

  @Test
  func keepsTheShortestTimeForALowerRecordAndTreatsAnUnsetOneAsBeatable() {
    var scores = GameScores()
    // Nothing yet.
    #expect(scores.record("solitare") == 0)
    #expect(scores.record("solitare", 120, .lower) == (120, true))
    #expect(scores.record("solitare", 200, .lower) == (120, false))
    #expect(scores.record("solitare", 90, .lower) == (90, true))
    #expect(scores.record("solitare") == 90)
    #expect(scores.record("2048") == 0)
  }

  // MARK: - Match tallies

  @Test
  func aTallyStartsEmpty() {
    #expect(GameScores().stats("tarneeb") == GameScores.MatchStats(played: 0, wins: 0, losses: 0, draws: 0))
  }

  @Test
  func countsEachFinishedMatchAndReadsTheTallyBack() {
    var scores = GameScores()
    scores.recordMatch("tarneeb", .win)
    #expect(scores.recordMatch("tarneeb", .loss) == GameScores.MatchStats(played: 2, wins: 1, losses: 1, draws: 0))
    #expect(scores.recordMatch("tarneeb", .draw) == GameScores.MatchStats(played: 3, wins: 1, losses: 1, draws: 1))
    #expect(scores.stats("tarneeb") == GameScores.MatchStats(played: 3, wins: 1, losses: 1, draws: 1))
    #expect(scores.stats("trix") == GameScores.MatchStats())
  }

  // MARK: - Storage

  @Test
  func recordsAndTalliesSurviveBeingSaved() throws {
    var scores = GameScores()
    scores.record("2048", 2048, .higher)
    scores.record("solitare", 95, .lower)
    scores.recordMatch("trix", .win)
    let data = try JSONEncoder().encode(scores)
    #expect(try JSONDecoder().decode(GameScores.self, from: data) == scores)
  }

  /// Valid JSON of the wrong shape, decoded as the app's own type: the test
  /// fails if the type is ever made lenient. Invalid JSON would only test
  /// the decoder.
  @Test(arguments: [
    #"{}"#,
    #"{"records": {"2048": "x"}, "matches": {}}"#,
    #"{"records": [], "matches": {}}"#,
    #"{"records": {}, "matches": {"trix": {"played": "1", "wins": 0, "losses": 0, "draws": 0}}}"#
  ])
  func recordsOfTheWrongShapeDoNotDecode(json: String) {
    #expect((try? JSONDecoder().decode(GameScores.self, from: Data(json.utf8))) == nil)
  }

  @Test(arguments: [
    #"{"deal": 12}"#,
    #"{"deal": {"stock": [], "waste": [], "foundations": [], "tableau": []}, "moves": 0, "elapsed": 0}"#,
    #"{"deal": {"stock": [104], "waste": [], "foundations": [], "tableau": []}, "history": [], "moves": 0, "elapsed": 0}"#
  ])
  func aSolitaireSaveOfTheWrongShapeDoesNotDecode(json: String) {
    #expect((try? JSONDecoder().decode(Solitaire.Game.self, from: Data(json.utf8))) == nil)
  }

  @Test
  func aSolitaireSaveOfTheRightShapeThatIsNotADeckIsNoticed() throws {
    let json = #"{"deal": {"stock": [0, 2], "waste": [], "foundations": [], "tableau": []}, "history": [], "moves": 0, "elapsed": 0}"#
    let game = try JSONDecoder().decode(Solitaire.Game.self, from: Data(json.utf8))
    #expect(game.deal.stock.map(\.id) == ["S1", "S2"])
    #expect(!game.isWhole)
  }
}
