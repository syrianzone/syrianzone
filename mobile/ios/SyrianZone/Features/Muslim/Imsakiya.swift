import Foundation

/// One Ramadan's imsakiya as the website ships it (`resources/data/imsakiya`,
/// bundled as `Resources/imsakiya.json`): the expected dates and every
/// governorate's daily rows.
struct Imsakiya: Decodable, Sendable {
  struct Meta: Decodable, Sendable {
    let hijriYear: Int
    /// `2027-02-08`: astronomical, the official sighting may move it a day.
    let expectedStartDate: String
    let expectedEndDate: String
    let daysCount: Int
  }

  struct Day: Decodable, Equatable, Identifiable, Sendable {
    let hijriDay: Int
    let date: String
    let weekdayAr: String
    let imsak: String
    let fajr: String
    let sunrise: String
    let dhuhr: String
    let asr: String
    let maghrib: String
    let isha: String

    var id: Int {
      hijriDay
    }
  }

  enum Phase: Equatable {
    case before
    case during
    case after
  }

  let meta: Meta
  /// A governorate's slug to its rows, one per day of the month.
  let governorates: [String: [Day]]

  static let all: [Imsakiya] = Bundled.load("imsakiya")

  /// The table to show on a Damascus day (`2026-12-01`): the first Ramadan
  /// that isn't over, or the last one as an archive.
  static func current(on day: String, in tables: [Imsakiya] = all) -> Imsakiya? {
    tables.first { $0.meta.expectedEndDate >= day } ?? tables.last
  }

  /// `إمساكية رمضان 1448 هـ / 2027 م`
  var title: String {
    "إمساكية رمضان \(meta.hijriYear) هـ / \(meta.expectedStartDate.prefix(4)) م"
  }

  /// Where a Damascus day sits against the expected dates, both included in
  /// the month, as the website decides it.
  func phase(on day: String) -> Phase {
    if day < meta.expectedStartDate {
      return .before
    }
    return day > meta.expectedEndDate ? .after : .during
  }

  /// A governorate's row for a Damascus day; nil outside the month.
  func row(on day: String, in governorate: String) -> Day? {
    governorates[governorate]?.first { $0.date == day }
  }

  /// The time from `now` to the expected start, midnight in Damascus, as the
  /// website's countdown splits it; zeros once the month has begun.
  func countdown(from now: Date) -> (days: Int, hours: Int, minutes: Int, seconds: Int) {
    let start = SyriaCalendar.parseISODay(meta.expectedStartDate) ?? now
    let left = max(0, Int(start.timeIntervalSince(now)))
    return (left / 86400, left / 3600 % 24, left / 60 % 60, left % 60)
  }
}
