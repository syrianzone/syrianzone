@testable import SyrianZone
import Foundation
import Testing

struct HolidaysTests {
  @Test
  func holidaysThatShareADayAreNamedTogether() throws {
    let today = try #require(SyriaCalendar.date(year: 2027, month: 3, day: 19))
    let next = try #require(Holidays.next(onOrAfter: today))
    #expect(next.name == "عيد النوروز وعيد الأم")
    #expect(next.date == SyriaCalendar.date(year: 2027, month: 3, day: 21))
  }

  @Test
  func looksIntoNextYearOnceThisYearIsOver() throws {
    let today = try #require(SyriaCalendar.date(year: 2026, month: 12, day: 26))
    #expect(Holidays.next(onOrAfter: today)?.date == SyriaCalendar.date(year: 2027, month: 1, day: 1))
  }
}
