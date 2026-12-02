import Foundation

/// The six tiers, best first, as the web names them
/// (resources/js/Domain/polls/tiers.ts). Their colours are in `Tiers.swift`.
enum TierKey: String, CaseIterable, Identifiable, Sendable {
  case s = "S", a = "A", b = "B", c = "C", d = "D", f = "F"

  var id: String {
    rawValue
  }

  var arabic: String {
    switch self {
    case .s: "ممتاز"
    case .a: "جيد جدًا"
    case .b: "جيد"
    case .c: "مقبول"
    case .d: "ضعيف"
    case .f: "سيئ"
    }
  }
}

enum TierList {
  /// The poll behind the tier list (resources/data/polls.json `core_slug`).
  static let pollSlug = "best-ministers"
  /// A ballot ranking fewer candidates is refused (`min_selections`).
  static let minimumSelections = 3

  /// Midnight today in the poll's timezone, written the way the server writes
  /// `voteDay` (Carbon's `toIso8601String`). It seeds the board's order and
  /// names the day a person has voted.
  static func voteDay(now: Date, timeZone identifier: String) -> String {
    let timeZone = TimeZone(identifier: identifier) ?? TimeZone(identifier: "Europe/Amsterdam")!
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = timeZone
    let formatter = ISO8601DateFormatter()
    formatter.timeZone = timeZone
    formatter.formatOptions = [.withInternetDateTime]
    let string = formatter.string(from: calendar.startOfDay(for: now))
    return string.hasSuffix("Z") ? String(string.dropLast()) + "+00:00" : string
  }

  /// The web board's deterministic shuffle (xmur3 seed + mulberry32), so a
  /// day's board lists candidates in the same order on the web and here.
  static func shuffled<T>(_ items: [T], seed: String) -> [T] {
    var state = xmur3(seed)
    func next() -> Double {
      state &+= 0x6D2B_79F5
      var t = (state ^ (state >> 15)) &* (1 | state)
      t = (t &+ ((t ^ (t >> 7)) &* (61 | t))) ^ t
      return Double(t ^ (t >> 14)) / 4_294_967_296
    }
    var copy = items
    if copy.count > 1 {
      for i in stride(from: copy.count - 1, to: 0, by: -1) {
        let j = Int(next() * Double(i + 1))
        copy.swapAt(i, j)
      }
    }
    return copy
  }

  private static func xmur3(_ string: String) -> UInt32 {
    let units = Array(string.utf16)
    var h = UInt32(1_779_033_703) ^ UInt32(truncatingIfNeeded: units.count)
    for unit in units {
      h = (h ^ UInt32(unit)) &* 3_432_918_353
      h = (h << 13) | (h >> 19)
    }
    h = (h ^ (h >> 16)) &* 2_246_822_507
    h = (h ^ (h >> 13)) &* 3_266_489_909
    h ^= h >> 16
    return h
  }

  /// Takes `ids` out of every tier and appends them, in the given order, to
  /// `target`. A nil target returns them to the list (the web's
  /// `moveCandidatesTo`). Empty tiers are dropped.
  static func moving(_ ids: [String], to target: TierKey?, in placements: [TierKey: [String]]) -> [TierKey: [String]] {
    var result = placements.mapValues { $0.filter { !ids.contains($0) } }
    if let target {
      result[target, default: []] += ids
    }
    return result.filter { !$0.value.isEmpty }
  }

  /// What VoiceOver says after a move (the web's `announceMove`).
  static func moveAnnouncement(names: [String], to target: TierKey?) -> String? {
    guard let first = names.first else { return nil }
    let who = names.count == 1 ? first : "\(names.count) مرشحين"
    let place = target.map { "المستوى \($0.rawValue) (\($0.arabic))" } ?? "قائمة المرشحين"
    return "نُقل \(who) إلى \(place)"
  }

  /// A count as the leaderboard prints it (the web's `formatNumberKM`). The
  /// web's `toFixed(1)` rounds an exact tie (1250 is 1.25) up, and
  /// `String(format:)` rounds it to even, so a tie gets one more unit first.
  static func compactCount(_ count: Int) -> String {
    if count >= 1_000_000 {
      return String(format: "%.1fM", Double(count % 1_000_000 == 250_000 ? count + 1 : count) / 1_000_000)
    }
    if count >= 1000 {
      return String(format: "%.1fK", Double(count % 1000 == 250 ? count + 1 : count) / 1000)
    }
    return "\(count)"
  }

  /// How long ago the server counted the results (the web's `timeAgo`), or
  /// nil when its time does not parse.
  static func timeAgo(_ iso: String, now: Date) -> String? {
    guard let date = ISO8601DateFormatter().date(from: iso) else { return nil }
    let seconds = max(0, Int(now.timeIntervalSince(date)))
    if seconds < 60 {
      return "قبل لحظات"
    }
    let minutes = seconds / 60
    if minutes < 60 {
      return "قبل \(minutes) د"
    }
    let hours = minutes / 60
    if hours < 24 {
      return "قبل \(hours) س"
    }
    return "قبل \(hours / 24) يوم"
  }
}

/// The leaderboard chart's choices and rows (the web's `TimeseriesChart`).
enum TierChart {
  /// One day of a candidate's history, as `/leaderboard` sends it.
  struct Point: Equatable, Sendable {
    var date: String
    var votes: Int
    var score: Int
  }

  enum Mode: CaseIterable, Sendable {
    case cumulative, periodic

    var label: String {
      self == .cumulative ? "تراكمي" : "دوري"
    }
  }

  enum Metric: CaseIterable, Sendable {
    case score, votes

    var label: String {
      self == .score ? "النقاط" : "الأصوات"
    }
  }

  enum Timeframe: CaseIterable, Sendable {
    case day, week, month, year

    var label: String {
      switch self {
      case .day: "يومي"
      case .week: "أسبوعي"
      case .month: "شهري"
      case .year: "سنوي"
      }
    }
  }

  /// One step on the time axis: the first day of its period (`YYYY-MM-DD`)
  /// and each candidate's value.
  struct Row: Equatable, Sendable {
    var day: String
    var values: [String: Int]
  }

  /// The web chart's rows. The days are those of every candidate in
  /// `history`. A running total keeps the period's last value. A periodic
  /// value is the period's sum. Weeks start on Monday.
  static func rows(history: [String: [Point]], candidates: [String], metric: Metric, timeframe: Timeframe, mode: Mode) -> [Row] {
    // The API writes a day as a SQL timestamp and can send one day twice:
    // the rows of one calendar day add up.
    var daily: [String: [String: Int]] = [:]
    var days = Set<String>()
    for (id, points) in history {
      for point in points {
        let day = String(point.date.prefix(10))
        days.insert(day)
        daily[id, default: [:]][day, default: 0] += metric == .score ? point.score : point.votes
      }
    }
    var running: [String: Int] = [:]
    var rows: [Row] = []
    for day in days.sorted() {
      guard let period = period(of: day, timeframe) else { continue }
      if rows.last?.day != period {
        rows.append(Row(day: period, values: [:]))
      }
      for id in candidates {
        let value = daily[id]?[day] ?? 0
        running[id, default: 0] += value
        let periodic = rows[rows.count - 1].values[id, default: 0] + value
        rows[rows.count - 1].values[id] = mode == .cumulative ? running[id, default: 0] : periodic
      }
    }
    return rows
  }

  /// Noon on a `YYYY-MM-DD` day in `calendar`. Weeks are counted in UTC.
  /// The chart plots in the device's calendar, so its axis shows the day in
  /// every time zone: noon UTC is already the next day east of UTC+12.
  static func noon(_ day: String, in calendar: Calendar = utc) -> Date? {
    let parts = day.split(separator: "-").compactMap { Int($0) }
    guard parts.count == 3 else { return nil }
    return calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 12))
  }

  /// Each drawn official's legend name: the name, with the rank added when
  /// two drawn officials share it, so their lines and legend stay apart.
  static func seriesNames(_ officials: [(id: String, name: String, rank: Int)]) -> [String: String] {
    let counts = Dictionary(officials.map { ($0.name, 1) }, uniquingKeysWith: +)
    return Dictionary(
      officials.map { ($0.id, counts[$0.name, default: 0] > 1 ? "\($0.name) #\($0.rank)" : $0.name) },
      uniquingKeysWith: { first, _ in first }
    )
  }

  private static func period(of day: String, _ timeframe: Timeframe) -> String? {
    switch timeframe {
    case .day:
      return day
    case .month:
      return String(day.prefix(7)) + "-01"
    case .year:
      return String(day.prefix(4)) + "-01-01"
    case .week:
      guard let date = noon(day) else { return nil }
      let weekday = utc.component(.weekday, from: date)
      guard let monday = utc.date(byAdding: .day, value: weekday == 1 ? -6 : 2 - weekday, to: date) else { return nil }
      let parts = utc.dateComponents([.year, .month, .day], from: monday)
      return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }
  }

  static let utc: Calendar = {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = TimeZone(identifier: "UTC")!
    return calendar
  }()
}
