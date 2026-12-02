@testable import SyrianZone
import Foundation
import Testing

/// The tier list's rules that the website defines: the day's order, the
/// moves, the leaderboard's numbers and its chart rows. The chart cases are
/// the retired app's golden cases for the web's `TimeseriesChart`.
struct TierListLogicTests {
  @Test
  func theShuffleOrdersTheBoardAsTheWebsiteDoes() {
    let values = Array(0..<10)
    // Printed by the website's `TierBoard` shuffle in Node.
    #expect(TierList.shuffled(values, seed: "a09dd121-28bf-46ba-a431-418332e3c6c6|2026-11-30T00:00:00+01:00") == [9, 6, 8, 3, 1, 2, 5, 0, 4, 7])
    #expect(TierList.shuffled(values, seed: "تير|2026") == [2, 3, 0, 9, 1, 7, 8, 4, 5, 6])
    let thirty = Array(0..<30)
    #expect(TierList.shuffled(thirty, seed: "poll|day") == TierList.shuffled(thirty, seed: "poll|day"))
    #expect(TierList.shuffled(thirty, seed: "poll|day") != TierList.shuffled(thirty, seed: "poll|nextday"))
    #expect(TierList.shuffled(thirty, seed: "poll|day").sorted() == thirty)
  }

  @Test
  func theVoteDayIsMidnightInThePollsTimeZone() {
    let now = Date(timeIntervalSince1970: 1_796_000_000) // 2026-11-30 00:53 UTC
    #expect(TierList.voteDay(now: now, timeZone: "Europe/Amsterdam") == "2026-11-30T00:00:00+01:00")
    #expect(TierList.voteDay(now: now, timeZone: "UTC") == "2026-11-30T00:00:00+00:00")
  }

  @Test
  func aMoveKeepsEachCandidateInOneTierAndCanReturnItToTheList() {
    var tiers = TierList.moving(["3", "4"], to: .s, in: [:])
    tiers = TierList.moving(["4", "5"], to: .a, in: tiers)
    #expect(tiers == [.s: ["3"], .a: ["4", "5"]])
    tiers = TierList.moving(["3", "5"], to: nil, in: tiers)
    #expect(tiers == [.a: ["4"]])
  }

  @Test
  func aMoveIsAnnouncedAsOnTheWeb() {
    #expect(TierList.moveAnnouncement(names: ["أحمد"], to: .s) == "نُقل أحمد إلى المستوى S (ممتاز)")
    #expect(TierList.moveAnnouncement(names: ["أحمد", "سلمى"], to: nil) == "نُقل 2 مرشحين إلى قائمة المرشحين")
    #expect(TierList.moveAnnouncement(names: [], to: .f) == nil)
  }

  @Test
  func countsAreShortenedAsOnTheWeb() {
    #expect(TierList.compactCount(999) == "999")
    #expect(TierList.compactCount(1000) == "1.0K")
    #expect(TierList.compactCount(161_514) == "161.5K")
    #expect(TierList.compactCount(2_345_678) == "2.3M")
    // Printed by the website's formatNumberKM in Node: toFixed rounds a tie up.
    #expect(TierList.compactCount(1150) == "1.1K")
    #expect(TierList.compactCount(1250) == "1.3K")
    #expect(TierList.compactCount(1750) == "1.8K")
    #expect(TierList.compactCount(10250) == "10.3K")
    #expect(TierList.compactCount(1_150_000) == "1.1M")
    #expect(TierList.compactCount(1_250_000) == "1.3M")
  }

  @Test
  func theResultsSayHowOldTheyAre() throws {
    let counted = "2026-12-02T03:36:04+00:00"
    let at = try #require(ISO8601DateFormatter().date(from: counted))
    #expect(TierList.timeAgo(counted, now: at.addingTimeInterval(30)) == "قبل لحظات")
    #expect(TierList.timeAgo(counted, now: at.addingTimeInterval(5 * 60)) == "قبل 5 د")
    #expect(TierList.timeAgo(counted, now: at.addingTimeInterval(3 * 3600)) == "قبل 3 س")
    #expect(TierList.timeAgo(counted, now: at.addingTimeInterval(2 * 86400)) == "قبل 2 يوم")
    #expect(TierList.timeAgo(counted, now: at.addingTimeInterval(-60)) == "قبل لحظات")
    #expect(TierList.timeAgo("أمس", now: at) == nil)
  }

  static let history: [String: [TierChart.Point]] = ["a": [
    TierChart.Point(date: "2026-11-02", votes: 2, score: 8),
    TierChart.Point(date: "2026-11-03", votes: 3, score: 9),
    TierChart.Point(date: "2026-11-09", votes: 1, score: 2)
  ]]

  func values(_ metric: TierChart.Metric, _ timeframe: TierChart.Timeframe, _ mode: TierChart.Mode, history: [String: [TierChart.Point]] = TierListLogicTests.history) -> [Int] {
    TierChart.rows(history: history, candidates: ["a"], metric: metric, timeframe: timeframe, mode: mode).map { $0.values["a"] ?? -1 }
  }

  @Test
  func aRunningTotalKeepsThePeriodsLastValueAndAPeriodSumsItsDays() {
    #expect(values(.score, .week, .cumulative) == [17, 19])
    #expect(values(.votes, .week, .periodic) == [5, 1])
    #expect(values(.score, .month, .periodic) == [19])
    #expect(values(.votes, .day, .cumulative) == [2, 5, 6])
    #expect(values(.score, .day, .periodic) == [8, 9, 2])
  }

  @Test
  func eachPeriodStartsOnItsFirstDayAndAWeekOnMonday() {
    let rows = { (timeframe: TierChart.Timeframe) in
      TierChart.rows(history: Self.history, candidates: ["a"], metric: .score, timeframe: timeframe, mode: .periodic).map(\.day)
    }
    #expect(rows(.day) == ["2026-11-02", "2026-11-03", "2026-11-09"])
    #expect(rows(.week) == ["2026-11-02", "2026-11-09"])
    #expect(rows(.month) == ["2026-11-01"])
    #expect(rows(.year) == ["2026-01-01"])
    // 2026-11-08 is a Sunday: it closes the week that starts on the 2nd.
    let sunday = ["a": [TierChart.Point(date: "2026-11-08", votes: 1, score: 1)]]
    #expect(TierChart.rows(history: sunday, candidates: ["a"], metric: .score, timeframe: .week, mode: .periodic).map(\.day) == ["2026-11-02"])
  }

  @Test
  func rowsOfOneDayAddUpAndEveryCandidatesDaysAreOnTheAxis() {
    let history: [String: [TierChart.Point]] = [
      "a": [
        TierChart.Point(date: "2026-11-02 19:00:00", votes: 2, score: 4),
        TierChart.Point(date: "2026-11-02 20:00:00", votes: 3, score: 5)
      ],
      "b": [TierChart.Point(date: "2026-11-05 00:00:00", votes: 1, score: 7)]
    ]
    #expect(values(.score, .day, .periodic, history: history) == [9, 0])
    #expect(values(.votes, .day, .cumulative, history: history) == [5, 5])
  }

  @Test
  func aDayIsPlottedOnThatDayInEveryTimeZone() throws {
    let utcNoon = try #require(TierChart.noon("2026-11-30"))
    #expect(utcNoon.timeIntervalSince1970 == 1_796_040_000)
    var auckland = Calendar(identifier: .gregorian)
    auckland.timeZone = try #require(TimeZone(identifier: "Pacific/Auckland"))
    // Noon UTC is already the next day in Auckland: the chart plots in the
    // device's calendar instead.
    #expect(auckland.component(.day, from: utcNoon) == 1)
    let plotted = try #require(TierChart.noon("2026-11-30", in: auckland))
    #expect(auckland.component(.day, from: plotted) == 30)
    #expect(auckland.component(.month, from: plotted) == 11)
    #expect(TierChart.noon("2026-11") == nil)
  }

  @Test
  func officialsWhoShareANameGetTheirOwnLine() {
    let names = TierChart.seriesNames([("a", "أحمد", 2), ("b", "سلمى", 3), ("c", "أحمد", 7)])
    #expect(names == ["a": "أحمد #2", "b": "سلمى", "c": "أحمد #7"])
  }
}
