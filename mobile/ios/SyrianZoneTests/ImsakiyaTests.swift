@testable import SyrianZone
import Foundation
import Testing

struct ImsakiyaTests {
  static func table(year: Int, start: String, end: String) -> Imsakiya {
    Imsakiya(
      meta: Imsakiya.Meta(hijriYear: year, expectedStartDate: start, expectedEndDate: end, daysCount: 29),
      governorates: [:]
    )
  }

  static let ramadan1448 = table(year: 1448, start: "2027-02-08", end: "2027-03-08")
  static let ramadan1449 = table(year: 1449, start: "2028-01-28", end: "2028-02-26")

  @Test
  func theMonthIncludesItsFirstAndLastDay() {
    let table = Self.ramadan1448
    #expect(table.phase(on: "2026-12-01") == .before)
    #expect(table.phase(on: "2027-02-07") == .before)
    #expect(table.phase(on: "2027-02-08") == .during)
    #expect(table.phase(on: "2027-03-08") == .during)
    #expect(table.phase(on: "2027-03-09") == .after)
  }

  @Test
  func theTableShownIsTheNextRamadanOrTheLastOneAsAnArchive() {
    let tables = [Self.ramadan1448, Self.ramadan1449]
    #expect(Imsakiya.current(on: "2026-12-01", in: tables)?.meta.hijriYear == 1448)
    #expect(Imsakiya.current(on: "2027-03-08", in: tables)?.meta.hijriYear == 1448)
    #expect(Imsakiya.current(on: "2027-03-09", in: tables)?.meta.hijriYear == 1449)
    #expect(Imsakiya.current(on: "2029-01-01", in: tables)?.meta.hijriYear == 1449)
    #expect(Imsakiya.current(on: "2026-12-01", in: []) == nil)
  }

  @Test
  func theTitleNamesBothYears() {
    #expect(Self.ramadan1448.title == "إمساكية رمضان 1448 هـ / 2027 م")
  }

  @Test
  func theCountdownEndsAtDamascusMidnight() throws {
    let formatter = ISO8601DateFormatter()
    // Midnight on 8 February in Damascus is 21:00 UTC on the 7th.
    let secondBefore = try #require(formatter.date(from: "2027-02-07T20:59:59Z"))
    #expect(Self.ramadan1448.countdown(from: secondBefore) == (0, 0, 0, 1))
    let earlier = try #require(formatter.date(from: "2027-02-05T18:58:57Z"))
    #expect(Self.ramadan1448.countdown(from: earlier) == (2, 2, 1, 3))
    let begun = try #require(formatter.date(from: "2027-02-07T21:00:00Z"))
    #expect(Self.ramadan1448.countdown(from: begun) == (0, 0, 0, 0))
    #expect(Self.ramadan1448.countdown(from: begun.addingTimeInterval(3600)) == (0, 0, 0, 0))
  }

  /// The file is decoded at launch, where a mismatch is a crash. Skipped off
  /// a Mac, where no app bundle carries it.
  @Test(.enabled(if: Bundle.main.url(forResource: "imsakiya", withExtension: "json") != nil))
  func theBundledTablesCoverEveryGovernorateForTheWholeMonth() throws {
    let table = try #require(Imsakiya.all.last)
    #expect(table.governorates.count == 14)
    for (governorate, days) in table.governorates {
      #expect(days.count == table.meta.daysCount, "\(governorate)")
      #expect(days.first?.date == table.meta.expectedStartDate, "\(governorate)")
      #expect(days.last?.date == table.meta.expectedEndDate, "\(governorate)")
      #expect(days.map(\.hijriDay) == Array(1...table.meta.daysCount), "\(governorate)")
    }
  }

  @Test(.enabled(if: Bundle.main.url(forResource: "imsakiya", withExtension: "json") != nil))
  func aDayInsideTheBundledMonthHasItsRow() throws {
    let table = try #require(Imsakiya.all.last)
    let second = try #require(table.governorates["damascus"]?.dropFirst().first)
    #expect(second.hijriDay == 2)
    #expect(table.row(on: second.date, in: "damascus") == second)
    // A day outside the month, and a place the table does not have.
    #expect(table.row(on: "2000-01-01", in: "damascus") == nil)
    #expect(table.row(on: second.date, in: "atlantis") == nil)
  }
}
