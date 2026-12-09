@testable import SyrianZone
import Foundation
import Testing

struct PrayerLogTests {
  @Test
  func aTapMarksThePrayerAndASecondTapUnmarksIt() {
    var log: PrayerLog = ["2026-11-30": ["Isha": true]]
    log.togglePrayer("Fajr", on: "2026-12-01")
    #expect(log == ["2026-11-30": ["Isha": true], "2026-12-01": ["Fajr": true]])
    log.togglePrayer("Dhuhr", on: "2026-12-01")
    log.togglePrayer("Fajr", on: "2026-12-01")
    // The website keeps the key with `false`, so the two shapes stay equal.
    #expect(log["2026-12-01"] == ["Fajr": false, "Dhuhr": true])
    #expect(log["2026-11-30"] == ["Isha": true])
  }

  @Test
  func onlyTheLast31DaysAreKept() {
    var log: PrayerLog = [:]
    for day in 1...31 {
      log.togglePrayer("Fajr", on: String(format: "2026-10-%02d", day))
    }
    #expect(log.count == 31)
    log.togglePrayer("Fajr", on: "2026-11-01")
    #expect(log.count == 31)
    #expect(log["2026-10-01"] == nil)
    #expect(log["2026-10-02"] == ["Fajr": true])
    #expect(log["2026-11-01"] == ["Fajr": true])
  }

  @Test
  func theDayOfTheLogIsTheDamascusDay() throws {
    // 22:30 UTC on the 30th is 01:30 on 1 December in Damascus.
    let late = try #require(ISO8601DateFormatter().date(from: "2026-11-30T22:30:00Z"))
    var log: PrayerLog = [:]
    log.togglePrayer("Isha", on: SyriaCalendar.isoDay(late))
    #expect(log == ["2026-12-01": ["Isha": true]])
  }
}
