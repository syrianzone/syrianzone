@testable import SyrianZone
import Testing

/// The website's cases (`resources/js/Pages/Promises/_lib/charts.test.ts`).
struct PromiseChartsTests {
  private let allStates = ["pending", "in_progress", "overdue", "fulfilled", "partially_fulfilled", "broken", "postponed", "retracted"]

  @Test
  func everyPromiseIsInExactlyOneGroupSoTheGroupsAddUp() {
    let promises = allStates.map { PromiseCard(state: $0) }
    let counts = PromiseCharts.counts(promises)
    #expect(counts == [.fulfilled: 1, .partial: 1, .open: 2, .other: 2, .overdue: 1, .broken: 1])
    #expect(counts.values.reduce(0, +) == promises.count)
  }

  @Test
  func eachGroupCountsWhatItsListFilterShows() {
    let promises = allStates.map { PromiseCard(state: $0) }
    let counts = PromiseCharts.counts(promises)
    for group in PromiseCharts.groups {
      #expect(promises.filter { group.matches($0, dueSoonDays: 30) }.count == counts[group])
    }
  }

  @Test
  func countsAreDescribedFromKeptToNotKept() {
    #expect(PromiseCharts.describe([.broken: 1, .fulfilled: 3]) == "تحقق: 3، لم يتحقق: 1")
    #expect(PromiseCharts.describe([:]).isEmpty)
  }

  @Test
  func sectorsAreRankedBySizeAndPromisesWithoutOneAreSkipped() {
    let rows = PromiseCharts.bySector([
      PromiseCard(state: "broken"),
      PromiseCard(state: "fulfilled"),
      PromiseCard(sectorOption: PromiseOption(id: "health", label: "الصحة")),
      PromiseCard(sectorOption: nil)
    ])
    #expect(rows.map(\.id) == ["energy", "health"])
    #expect(rows.map(\.total) == [2, 1])
    #expect(rows[0].counts == [.broken: 1, .fulfilled: 1])
  }

  @Test
  func aJointPromiseCountsOnceForEachSpeaker() {
    let first = PromiseOption(id: "a", label: "أحمد")
    let second = PromiseOption(id: "b", label: "باسل")
    let rows = PromiseCharts.bySpeaker([
      PromiseCard(speakerOptions: [first, second, second]),
      PromiseCard(speakerOptions: [second]),
      PromiseCard(speakerOptions: [PromiseOption(id: "", label: "")])
    ])
    #expect(rows.map(\.id) == ["b", "a"])
    #expect(rows.map(\.total) == [2, 1])
  }

  @Test
  func equalRowsAreInAlphabeticalOrder() {
    let rows = PromiseCharts.bySpeaker([
      PromiseCard(speakerOptions: [PromiseOption(id: "1", label: "ياسر")]),
      PromiseCard(speakerOptions: [PromiseOption(id: "2", label: "أحمد")])
    ])
    #expect(rows.map(\.label) == ["أحمد", "ياسر"])
  }

  @Test
  func todayIsRecoveredFromTheDaysTheServerCounted() {
    #expect(PromiseCharts.today([PromiseCard(daysSince: 3, statementDate: "2025-12-30")]) == PromiseDay("2026-01-02"))
    #expect(PromiseCharts.today([PromiseCard]()) == nil)
  }

  private let trending = [
    PromiseCard(state: "fulfilled", statementDate: "2024-12-10", resolvedAt: "2025-02-03"),
    PromiseCard(state: "broken", statementDate: "2025-02-01", resolvedAt: "2025-02-20"),
    PromiseCard(state: "pending", statementDate: "2025-02-20"),
    PromiseCard(state: "in_progress", statementDate: "2025-02-21", resolvedAt: "2025-02-25")
  ]

  @Test
  func theTrendRunsUnbrokenFromTheFirstStatementToTheCurrentMonth() {
    let points = PromiseCharts.trend(trending, today: PromiseDay("2025-03-15"))
    #expect(points.map(\.year) == [2024, 2025, 2025, 2025])
    #expect(points.map(\.month) == [12, 1, 2, 3])
    #expect(points.map(\.made) == [1, 1, 4, 4])
    #expect(points.map(\.settled) == [0, 0, 2, 2])
  }

  @Test
  func theTrendNeverCountsMoreVerdictsThanPromises() {
    let points = PromiseCharts.trend(trending, today: PromiseDay("2025-03-15"))
    #expect(points.allSatisfy { $0.settled <= $0.made })
  }

  @Test
  func anEmptyTrackerHasNoTrend() {
    #expect(PromiseCharts.trend([PromiseCard](), today: PromiseDay("2025-03-15")).isEmpty)
  }
}
