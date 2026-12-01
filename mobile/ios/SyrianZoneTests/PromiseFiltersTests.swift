@testable import SyrianZone
import Foundation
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
  var isNational = false
  var governorates = ["damascus"]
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
      isNational: true,
      governorates: [],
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
    #expect(PromiseFilter(state: .overdue, governorate: "damascus").scoreboardState == nil)
    #expect(PromiseFilter(state: .overdue, tag: "ماء وطاقة").scoreboardState == nil)
    #expect(PromiseFilter(search: "كهرباء", state: .overdue).scoreboardState == nil)
    #expect(PromiseFilter(search: "  ", state: .overdue).scoreboardState == .overdue)
  }

  @Test
  func pickingANumberNarrowsToItsStateAloneAndKeepsTheOrder() {
    let busy = PromiseFilter(search: "كهرباء", state: .open, sector: "energy", sort: .deadline)
    #expect(busy.picking(scoreboard: .overdue) == PromiseFilter(state: .overdue, sort: .deadline))
  }

  @Test
  func theNumberAlreadyShownReturnsToTheWholeList() {
    let overdue = PromiseFilter(state: .overdue, sort: .newest)
    #expect(overdue.picking(scoreboard: .overdue) == PromiseFilter(sort: .newest))
    #expect(overdue.picking(scoreboard: .fulfilled).state == .fulfilled)
  }

  @Test
  func theGovernorateFilterTellsNationalPromisesFromLocalOnes() {
    #expect(numbers(PromiseFilter(governorate: PromiseFilter.national)) == [2])
    #expect(numbers(PromiseFilter(governorate: "damascus")) == [1, 3])
    #expect(numbers(PromiseFilter(governorate: "aleppo")).isEmpty)
    #expect(numbers(PromiseFilter(state: .open, governorate: "damascus")) == [3])
  }

  @Test
  func theTagFilterKeepsThePromisesThatCarryTheTag() {
    #expect(numbers(PromiseFilter(tag: "ماء وطاقة")) == [1, 3])
    #expect(numbers(PromiseFilter(tag: "ماء")).isEmpty)
    #expect(PromiseFilter(governorate: "damascus").hasFilters)
    #expect(PromiseFilter(tag: "ماء وطاقة").hasFilters)
    #expect(!PromiseFilter(search: "ماء", sort: .newest).hasFilters)
  }

  private func filter(_ link: String) throws -> PromiseFilter {
    try PromiseFilter(link: #require(URL(string: "https://syrian.zone\(link)")))
  }

  @Test
  func aWebsiteLinkCarriesEveryFilterAndTheOrder() throws {
    let tag = "%D9%85%D8%A7%D8%A1+%D9%88%D8%B7%D8%A7%D9%82%D8%A9"
    let link = "/promises?state=due_soon&sector=energy&governorate=national&speaker=a&institution=min-health&tag=\(tag)&sort=newest"
    let expected = PromiseFilter(
      state: .dueSoon,
      sector: "energy",
      governorate: "national",
      speaker: "a",
      institution: "min-health",
      tag: "ماء وطاقة",
      sort: .newest
    )
    #expect(try filter(link) == expected)
    #expect(try filter("/promises?governorate=aleppo&state=overdue") == PromiseFilter(state: .overdue, governorate: "aleppo"))
  }

  @Test
  func aLinkWithoutFiltersOrWithUnknownOnesOpensTheWholeList() throws {
    #expect(try filter("/promises") == PromiseFilter())
    #expect(try filter("/promises?q=%D9%84%D9%8A%D8%B3%D8%A7&view=charts") == PromiseFilter())
    #expect(try filter("/promises?state=all&sort=bad") == PromiseFilter())
  }

  @Test
  func aLinkWithSeveralValuesKeepsTheFirstOneTheAppKnows() throws {
    #expect(try filter("/promises?state%5B0%5D=overdue&state%5B1%5D=broken").state == .overdue)
    #expect(try filter("/promises?sector%5B%5D=energy&sector%5B%5D=health").sector == "energy")
    #expect(try filter("/promises?state[]=all&state[]=broken").state == .broken)
  }

  @Test
  func theListsAddressCarriesTheFiltersAndNeverTheSearch() {
    #expect(PromiseFilter().path == "/promises")
    #expect(PromiseFilter(search: "كهرباء").path == "/promises")
    #expect(PromiseFilter(sort: .deadline).path == "/promises?sort=deadline")
    #expect(PromiseFilter(state: .dueSoon, governorate: "aleppo").path == "/promises?state=due_soon&governorate=aleppo")
  }

  @Test
  func aFilterSurvivesTheRoundTripThroughItsAddress() throws {
    let busy = PromiseFilter(
      state: .other,
      sector: "energy",
      governorate: "national",
      speaker: "a",
      institution: "min-health",
      tag: "ماء + طاقة & نور",
      sort: .newest
    )
    #expect(try filter(busy.path) == busy)
  }
}
