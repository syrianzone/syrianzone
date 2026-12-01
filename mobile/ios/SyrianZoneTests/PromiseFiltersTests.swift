@testable import SyrianZone
import Testing

/// A promise as the list logic sees it, for the filter and chart tests.
struct PromiseCard: PromiseRecord {
  var number: Int?
  var title = "تحسين الكهرباء"
  var state = "overdue"
  var daysLeft: Int? = -1
  var daysSince = 1
  var statementDate = "2025-01-01"
  var deadlineDate: String? = "2026-11-01"
  var resolvedAt: String?
  var tags = ["ماء وطاقة"]
  var sectorOption: PromiseOption? = PromiseOption(id: "energy", label: "الكهرباء والطاقة")
  var institutionOption: PromiseOption?
  var speakerOptions = [PromiseOption(id: "speaker", label: "أحمد")]
}

/// The website's cases (`resources/js/Pages/Promises/_lib/filters.test.ts`)
/// with one choice per filter, and the wider search the app has.
struct PromiseFiltersTests {
  private let promises = [
    PromiseCard(number: 1),
    PromiseCard(
      number: 2,
      title: "تحسين المشافي",
      state: "fulfilled",
      statementDate: "2025-02-01",
      deadlineDate: "2026-10-01",
      tags: [],
      sectorOption: PromiseOption(id: "health", label: "الصحة"),
      institutionOption: PromiseOption(id: "min-health", label: "وزارة الصحة")
    ),
    PromiseCard(
      number: 3,
      state: "in_progress",
      daysLeft: 10,
      deadlineDate: nil,
      speakerOptions: [PromiseOption(id: "speaker", label: "أحمد"), PromiseOption(id: "other", label: "باسل")]
    )
  ]

  private func numbers(_ filter: PromiseFilter) -> [Int?] {
    filter.visible(filter.base(promises), dueSoonDays: 30).map(\.number)
  }

  @Test
  func everyFilterMustMatch() {
    #expect(numbers(PromiseFilter(sector: "energy")) == [1, 3])
    #expect(numbers(PromiseFilter(state: .open, sector: "energy")) == [3])
    #expect(numbers(PromiseFilter(state: .fulfilled, sector: "energy")).isEmpty)
    #expect(numbers(PromiseFilter(institution: "min-health")) == [2])
  }

  @Test
  func theSpeakerFilterFindsCoSpeakersToo() {
    #expect(numbers(PromiseFilter(speaker: "speaker")) == [1, 2, 3])
    #expect(numbers(PromiseFilter(speaker: "other")) == [3])
  }

  @Test
  func searchIsArabicNormalisedAndWorksBesideTheFilters() {
    #expect(numbers(PromiseFilter(search: "احمد", sector: "energy")) == [1, 3])
  }

  @Test
  func searchAlsoReadsTheNumberSectorInstitutionTagsAndEverySpeaker() {
    #expect(numbers(PromiseFilter(search: "2")) == [2])
    #expect(numbers(PromiseFilter(search: "الصحه")) == [2])
    #expect(numbers(PromiseFilter(search: "وزارة الصحة")) == [2])
    #expect(numbers(PromiseFilter(search: "طاقة")) == [1, 3])
    #expect(numbers(PromiseFilter(search: "باسل")) == [3])
    #expect(numbers(PromiseFilter(search: "لا شيء")).isEmpty)
  }

  @Test
  func statesAreLeftOutOfTheBaseSetSoEachCanBeCountedOverIt() {
    let dueSoon = PromiseFilter(state: .dueSoon)
    #expect(dueSoon.base(promises).count == 3)
    #expect(numbers(dueSoon) == [3])
    #expect(!PromiseStateFilter.dueSoon.matches(promises[0], dueSoonDays: 30))
    #expect(!PromiseStateFilter.dueSoon.matches(promises[2], dueSoonDays: 9))
  }

  @Test
  func theServerOrderIsKeptAndTheOtherSortsPutMissingDeadlinesLast() {
    #expect(numbers(PromiseFilter()) == [1, 2, 3])
    #expect(numbers(PromiseFilter(sort: .deadline)) == [2, 1, 3])
    #expect(numbers(PromiseFilter(sort: .newest)) == [2, 1, 3])
  }

  @Test
  func everyStateBelongsToExactlyOneScoreboardGroup() {
    let groups = PromiseStateFilter.allCases.filter { $0 != .dueSoon }
    for state in ["pending", "in_progress", "overdue", "fulfilled", "partially_fulfilled", "broken", "postponed", "retracted"] {
      let promise = PromiseCard(state: state)
      #expect(groups.filter { $0.matches(promise, dueSoonDays: 30) }.count == 1)
    }
  }

  @Test
  func aScoreboardNumberIsShownOnlyWhenTheListIsExactlyItsState() {
    #expect(PromiseFilter().scoreboardState == nil)
    #expect(PromiseFilter(state: .overdue).scoreboardState == .overdue)
    #expect(PromiseFilter(state: .overdue, sector: "energy").scoreboardState == nil)
    #expect(PromiseFilter(search: "كهرباء", state: .overdue).scoreboardState == nil)
    #expect(PromiseFilter(search: "  ", state: .overdue).scoreboardState == .overdue)
  }

  @Test
  func pickingANumberNarrowsToItsStateAloneAndKeepsTheOrder() {
    let busy = PromiseFilter(search: "كهرباء", state: .open, sector: "energy", sort: .deadline)
    #expect(busy.picking(scoreboard: .overdue) == PromiseFilter(state: .overdue, sort: .deadline))
  }

  @Test
  func theTotalOrTheNumberAlreadyShownReturnsToTheWholeList() {
    let overdue = PromiseFilter(state: .overdue, sort: .newest)
    #expect(overdue.picking(scoreboard: .overdue) == PromiseFilter(sort: .newest))
    #expect(overdue.picking(scoreboard: nil) == PromiseFilter(sort: .newest))
    #expect(overdue.picking(scoreboard: .fulfilled).state == .fulfilled)
  }
}
