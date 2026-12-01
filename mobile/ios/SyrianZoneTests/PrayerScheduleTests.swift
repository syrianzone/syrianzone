@testable import SyrianZone
import Foundation
import Testing

/// The website's `nextPrayer.test.ts` cases, plus the edges of the Damascus
/// day. Every instant is built in UTC, so the device's own zone can't matter.
struct PrayerScheduleTests {
  static let timings = [
    "Fajr": "05:00",
    "Sunrise": "06:20",
    "Dhuhr": "12:15",
    "Asr": "15:35",
    "Maghrib": "18:20",
    "Isha": "19:45"
  ]

  /// 12 November 2026 on the Damascus clock (UTC+3).
  static func at(_ hour: Int, _ minute: Int, _ second: Int = 0) -> Date {
    utc(day: 12, hour: hour - 3, minute: minute, second: second)
  }

  static func utc(day: Int, hour: Int, minute: Int = 0, second: Int = 0) -> Date {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = .gmt
    return calendar.date(from: DateComponents(year: 2026, month: 11, day: day, hour: hour, minute: minute, second: second)) ?? .distantPast
  }

  static func schedule(_ now: Date, prayersOnly: Bool = false) -> (active: PrayerMoment?, next: PrayerMoment?) {
    let moments = PrayerSchedule.moments(timings, on: now).filter { !prayersOnly || $0.isPrayer }
    return (PrayerSchedule.active(in: moments, at: now), PrayerSchedule.next(in: moments, after: now))
  }

  @Test
  func beforeFajrTheNextIsTodaysFajrAndLastNightsIshaIsActive() {
    let now = Self.at(4, 0)
    let schedule = Self.schedule(now)
    #expect(schedule.next?.key == "Fajr")
    #expect(schedule.next?.date == Self.at(5, 0))
    #expect(schedule.active?.key == "Isha")
    #expect(schedule.active?.date == Self.utc(day: 11, hour: 16, minute: 45))
  }

  @Test
  func betweenPrayersTheNextFollowsTheOneThatBegan() {
    let schedule = Self.schedule(Self.at(13, 0))
    #expect(schedule.next?.key == "Asr")
    #expect(schedule.next?.time == "15:35")
    #expect(schedule.active?.key == "Dhuhr")
  }

  @Test
  func afterIshaTheNextIsTomorrowsFajr() {
    let now = Self.at(20, 0)
    let schedule = Self.schedule(now)
    #expect(schedule.next?.key == "Fajr")
    #expect(schedule.next?.date == Self.utc(day: 13, hour: 2))
    #expect(schedule.active?.key == "Isha")
    #expect(PrayerSchedule.countdown(from: now, to: schedule.next?.date ?? now) == "09:00:00")
  }

  @Test
  func aPrayerStartingNowIsActiveAndTheCountdownTargetsTheFollowingOne() {
    let now = Self.at(12, 15)
    let schedule = Self.schedule(now)
    #expect(schedule.active?.key == "Dhuhr")
    #expect(schedule.next?.key == "Asr")
    #expect(PrayerSchedule.countdown(from: now, to: schedule.next?.date ?? now) == "03:20:00")
    let fajr = Self.schedule(Self.at(5, 0))
    #expect(fajr.active?.key == "Fajr")
    #expect(fajr.next?.key == "Sunrise")
  }

  @Test
  func sunriseIsOnTheTimelineButIsNotAPrayer() {
    let next = Self.schedule(Self.at(5, 30)).next
    #expect(next?.key == "Sunrise")
    #expect(next?.name == "الشروق")
    #expect(next?.isPrayer == false)
  }

  @Test
  func aScreenListingOnlyTheFivePrayersSkipsSunrise() {
    #expect(Self.schedule(Self.at(5, 30), prayersOnly: true).next?.key == "Dhuhr")
    #expect(Self.schedule(Self.at(13, 0), prayersOnly: true).next?.key == "Asr")
    #expect(Self.schedule(Self.at(20, 0), prayersOnly: true).next?.key == "Fajr")
  }

  @Test
  func unusableTimingsGiveNoSchedule() {
    let now = Self.at(13, 0)
    #expect(PrayerSchedule.moments([:], on: now).isEmpty)
    #expect(PrayerSchedule.moments(["Fajr": "--:--"], on: now).isEmpty)
    #expect(PrayerSchedule.next(in: [], after: now) == nil)
    #expect(PrayerSchedule.active(in: [], at: now) == nil)
  }

  @Test
  func aSecondBeforeFajrStillCountsDownToIt() {
    let now = Self.at(4, 59, 59)
    let schedule = Self.schedule(now)
    #expect(schedule.next?.key == "Fajr")
    #expect(schedule.active?.key == "Isha")
    #expect(PrayerSchedule.countdown(from: now, to: schedule.next?.date ?? now) == "00:00:01")
  }

  @Test
  func aSecondAfterIshaCountsDownToTomorrowsFajr() {
    let now = Self.at(19, 45, 1)
    let schedule = Self.schedule(now)
    #expect(schedule.active?.key == "Isha")
    #expect(schedule.active?.date == Self.at(19, 45))
    #expect(schedule.next?.key == "Fajr")
    #expect(PrayerSchedule.countdown(from: now, to: schedule.next?.date ?? now) == "09:14:59")
  }

  @Test
  func theDayTurnsAtDamascusMidnightAndTheCountdownDoesNotJump() {
    // 21:00 UTC is midnight in Damascus: the 12th ends there, not at UTC midnight.
    let before = Self.utc(day: 12, hour: 20, minute: 59, second: 59)
    let midnight = Self.utc(day: 12, hour: 21)
    #expect(SyriaCalendar.isoDay(before) == "2026-11-12")
    #expect(SyriaCalendar.isoDay(midnight) == "2026-11-13")
    // Either side of midnight the next prayer is the same Fajr, at 05:00 on the 13th.
    let fajr = Self.utc(day: 13, hour: 2)
    #expect(Self.schedule(before).next?.date == fajr)
    #expect(Self.schedule(midnight).next?.date == fajr)
    #expect(Self.schedule(midnight).active?.key == "Isha")
    #expect(Self.schedule(midnight).active?.date == Self.at(19, 45))
    #expect(PrayerSchedule.countdown(from: midnight, to: fajr) == "05:00:00")
  }

  @Test
  func theCountdownIsNeverNegative() {
    let now = Self.at(13, 0)
    #expect(PrayerSchedule.countdown(from: now, to: now.addingTimeInterval(-5)) == "00:00:00")
    #expect(PrayerSchedule.countdown(from: now, to: now.addingTimeInterval(100 * 3600 + 61)) == "100:01:01")
  }
}
