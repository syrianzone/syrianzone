import Foundation

// MARK: - Calendar

/// Dates as Syria lives them: the Damascus day boundary and the Levantine
/// month names (كانون الثاني، شباط…), whatever the device's own zone is.
enum SyriaCalendar {
  static let timeZone = TimeZone(identifier: "Asia/Damascus") ?? .current

  static let gregorian: Calendar = {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = timeZone
    return calendar
  }()

  static let months = [
    "كانون الثاني",
    "شباط",
    "آذار",
    "نيسان",
    "أيار",
    "حزيران",
    "تموز",
    "آب",
    "أيلول",
    "تشرين الأول",
    "تشرين الثاني",
    "كانون الأول"
  ]

  /// Indexed by `Calendar.component(.weekday)` - 1 (Sunday first).
  static let weekdays = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"]

  static func date(year: Int, month: Int, day: Int, hour: Int = 0, minute: Int = 0) -> Date? {
    gregorian.date(from: DateComponents(year: year, month: month, day: day, hour: hour, minute: minute))
  }

  static func startOfDay(_ date: Date) -> Date {
    gregorian.startOfDay(for: date)
  }

  static func year(_ date: Date) -> Int {
    gregorian.component(.year, from: date)
  }

  /// Whole days from `from`'s day to `to`'s day.
  static func days(from: Date, to: Date) -> Int {
    gregorian.dateComponents([.day], from: startOfDay(from), to: startOfDay(to)).day ?? 0
  }

  /// `30 تشرين الثاني 2026`, optionally with the weekday first.
  static func label(_ date: Date, weekday: Bool = false, year: Bool = true) -> String {
    let parts = gregorian.dateComponents([.year, .month, .day, .weekday], from: date)
    var text = "\(parts.day ?? 1) \(months[(parts.month ?? 1) - 1])"
    if year {
      text += " \(parts.year ?? 0)"
    }
    if weekday, let index = parts.weekday {
      text = "\(weekdays[index - 1])، " + text
    }
    return text
  }

  /// `2026-11-30`, the API's calendar-day format.
  static func isoDay(_ date: Date) -> String {
    let parts = gregorian.dateComponents([.year, .month, .day], from: date)
    return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
  }

  static func parseISODay(_ text: String) -> Date? {
    let parts = text.prefix(10).split(separator: "-").compactMap { Int($0) }
    guard parts.count == 3 else { return nil }
    return date(year: parts[0], month: parts[1], day: parts[2])
  }

  /// `12:54:38 ص`, the time in Damascus.
  static func clock(_ date: Date) -> String {
    clockFormatter.string(from: date)
  }

  private static let clockFormatter: DateFormatter = {
    let formatter = DateFormatter()
    formatter.timeZone = timeZone
    formatter.locale = Locale(identifier: "ar@numbers=latn")
    formatter.dateFormat = "h:mm:ss a"
    return formatter
  }()

  /// The Umm al-Qura date, for when the prayer times (which carry the
  /// announced Hijri date) haven't loaded.
  static func hijriLabel(_ date: Date) -> String {
    var calendar = Calendar(identifier: .islamicUmmAlQura)
    calendar.timeZone = timeZone
    let formatter = DateFormatter()
    formatter.calendar = calendar
    formatter.timeZone = timeZone
    formatter.locale = Locale(identifier: "ar@numbers=latn")
    formatter.dateFormat = "d MMMM y"
    return formatter.string(from: date) + " هـ"
  }
}

// MARK: - Prayer times

struct PrayerMoment: Equatable, Identifiable {
  let key: String
  let name: String
  /// `05:53` on the place's own clock, as the API sent it.
  let time: String
  let date: Date
  var id: String {
    key
  }

  /// Sunrise is on the timeline but isn't a prayer.
  var isPrayer: Bool {
    key != "Sunrise"
  }
}

enum PrayerSchedule {
  static let keys = ["Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha"]
  static let names = [
    "Fajr": "الفجر",
    "Sunrise": "الشروق",
    "Dhuhr": "الظهر",
    "Asr": "العصر",
    "Maghrib": "المغرب",
    "Isha": "العشاء"
  ]

  /// The day's timings (`HH:mm` on the clock of the place they are for) as
  /// instants on `day`. `calendar` carries that place's zone: Damascus, unless
  /// the timings are for a point elsewhere.
  static func moments(_ timings: [String: String], on day: Date, calendar: Calendar = SyriaCalendar.gregorian) -> [PrayerMoment] {
    var parts = calendar.dateComponents([.year, .month, .day], from: day)
    return keys.compactMap { key in
      let clock = (timings[key] ?? "").prefix(5).split(separator: ":").compactMap { Int($0) }
      guard clock.count == 2 else { return nil }
      parts.hour = clock[0]
      parts.minute = clock[1]
      guard let date = calendar.date(from: parts) else { return nil }
      return PrayerMoment(key: key, name: names[key] ?? key, time: String(format: "%02d:%02d", clock[0], clock[1]), date: date)
    }
  }

  /// The next moment after `now`; after Isha, tomorrow's Fajr (today's time
  /// plus a day, as the web does until tomorrow's timings load).
  static func next(in moments: [PrayerMoment], after now: Date, calendar: Calendar = SyriaCalendar.gregorian) -> PrayerMoment? {
    // By time, not by name: for a point far from Syria, Isha can fall after midnight.
    let moments = moments.sorted { $0.date < $1.date }
    if let upcoming = moments.first(where: { $0.date > now }) {
      return upcoming
    }
    guard let first = moments.first, let tomorrow = calendar.date(byAdding: .day, value: 1, to: first.date) else {
      return nil
    }
    return PrayerMoment(key: first.key, name: first.name, time: first.time, date: tomorrow)
  }

  /// The moment that began most recently: one starting exactly at `now` has
  /// begun, and before Fajr it is last night's Isha.
  static func active(in moments: [PrayerMoment], at now: Date, calendar: Calendar = SyriaCalendar.gregorian) -> PrayerMoment? {
    let moments = moments.sorted { $0.date < $1.date }
    if let begun = moments.last(where: { $0.date <= now }) {
      return begun
    }
    guard let last = moments.last, let yesterday = calendar.date(byAdding: .day, value: -1, to: last.date) else {
      return nil
    }
    return PrayerMoment(key: last.key, name: last.name, time: last.time, date: yesterday)
  }

  /// `02:35:10` from `now` until `date`, never negative (the web's `formatDuration`).
  static func countdown(from now: Date, to date: Date) -> String {
    let seconds = max(0, Int(date.timeIntervalSince(now)))
    return String(format: "%02d:%02d:%02d", seconds / 3600, seconds / 60 % 60, seconds % 60)
  }
}
