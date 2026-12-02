import Foundation

/// A promise's public state: the editors' status, or the derived `overdue`.
/// Its colour is in `PromisesViews.swift`.
enum PromiseState {
  /// The label of resources/data/promises.json. A state the app does not
  /// know shows as the server sent it.
  static func label(_ state: String) -> String {
    switch state {
    case "pending": "قيد الانتظار"
    case "in_progress": "قيد التنفيذ"
    case "overdue": "متأخر"
    case "fulfilled": "تحقق"
    case "partially_fulfilled": "تحقق جزئياً"
    case "broken": "لم يتحقق"
    case "postponed": "أُجّل"
    case "retracted": "سُحب"
    default: state
    }
  }

  /// Still awaiting a verdict. An overdue promise is late, not ruled on.
  static func isOpen(_ state: String) -> Bool {
    ["pending", "in_progress", "overdue"].contains(state)
  }
}

/// The tracker's wording, as the website writes it
/// (`resources/js/Domain/promises/format.ts` and `status.ts`).
enum PromiseText {
  // MARK: - Labels

  /// Where a statement was made or reported. A promise's venue and a
  /// source's type share their keys and labels.
  static func medium(_ key: String) -> String {
    switch key {
    case "x_post": "منشور على إكس"
    case "facebook_post": "منشور على فيسبوك"
    case "telegram_post": "منشور على تلغرام"
    case "tv_interview": "مقابلة تلفزيونية"
    case "news_interview": "مقابلة صحفية"
    case "press_conference": "مؤتمر صحفي"
    case "official_statement": "بيان رسمي"
    case "speech": "خطاب"
    case "news_article": "خبر صحفي"
    case "video": "فيديو"
    case "other": "أخرى"
    default: key
    }
  }

  static func updateType(_ key: String) -> String {
    switch key {
    case "progress": "تقدّم"
    case "status_change": "تغيّر الحالة"
    case "official_response": "ردّ رسمي"
    case "note": "ملاحظة"
    case "deadline_change": "تأجيل الموعد"
    default: key
    }
  }

  /// The server's reason when it is in Arabic, and `fallback` otherwise. The
  /// tracker writes its own refusals in Arabic. The framework's (a throttle,
  /// a record that is gone) are in English.
  static func arabic(_ message: String, or fallback: String) -> String {
    message.unicodeScalars.contains { (0x0600...0x06FF).contains($0.value) } ? message : fallback
  }

  // MARK: - Dates and numbers

  /// `31 آب 2026` from an ISO date, read as written: no time zone can move it.
  static func date(_ iso: String?) -> String {
    guard let day = PromiseDay(iso) else { return iso ?? "" }
    return "\(day.day) \(SyriaCalendar.months[day.month - 1]) \(day.year)"
  }

  /// `1,250` or `12.5`: a target or a progress reading.
  static func number(_ value: Double) -> String {
    value.formatted(.number.precision(.fractionLength(0...2)).locale(Locale(identifier: "en_US")))
  }

  /// A whole-number share; 0 when there is nothing to divide.
  static func percent(_ count: Int, of total: Int) -> Int {
    total > 0 ? Int((Double(count) / Double(total) * 100).rounded()) : 0
  }

  // MARK: - Counted nouns

  fileprivate struct Noun {
    /// After 1 and after whole hundreds (مئة يوم، 101 يوم).
    let one: String
    /// Exactly 2, said without the numeral.
    let two: String
    /// 3 to 10, and any number ending in 03 to 10.
    let few: String
    /// 11 to 99, and any number ending in 11 to 99.
    let many: String
  }

  fileprivate static let day = Noun(one: "يوم", two: "يومان", few: "أيام", many: "يوماً")
  fileprivate static let month = Noun(one: "شهر", two: "شهران", few: "أشهر", many: "شهراً")
  fileprivate static let year = Noun(one: "سنة", two: "سنتان", few: "سنوات", many: "سنة")
  private static let vote = Noun(one: "صوت", two: "صوتان", few: "أصوات", many: "صوتاً")

  /// Arabic number agreement: the noun follows the last two digits, except
  /// that exactly 2 takes the dual.
  fileprivate static func counted(_ count: Int, _ noun: Noun) -> String {
    if abs(count) == 2 {
      return noun.two
    }
    switch abs(count) % 100 {
    case 3...10: return noun.few
    case 11...: return noun.many
    default: return noun.one
    }
  }

  /// One and two are said without the numeral, as Arabic does.
  private static func phrase(_ count: Int, _ noun: Noun, one: String) -> String {
    switch abs(count) {
    case 1: one
    case 2: noun.two
    default: "\(abs(count)) \(counted(count, noun))"
    }
  }

  /// The noun under a big numeral: 47 gives يوماً, 5 gives أيام.
  static func dayWord(_ count: Int) -> String {
    counted(count, day)
  }

  /// `يوم واحد`, `يومان`, `5 أيام`, `30 يوماً`.
  static func days(_ count: Int) -> String {
    phrase(count, day, one: "يوم واحد")
  }

  /// `صوت واحد`, `صوتان`, `7 أصوات`, `131 صوتاً`.
  static func votes(_ count: Int) -> String {
    phrase(count, vote, one: "صوت واحد")
  }
}

// MARK: - Counter

/// The big number on a promise. The server counts it (`Promise::counter`), so
/// every surface agrees: an open promise counts down, or up once it is late,
/// and a closed one stops on the day of its verdict.
struct PromiseCounter: Equatable, Sendable {
  enum Mode: String, Sendable {
    case left, today, overdue, since, early, ontime, late, took, closed
  }

  var mode: Mode
  var value: Int?
  var state: String

  init(mode: String, value: Int?, state: String) {
    self.mode = Mode(rawValue: mode) ?? .closed
    self.value = value
    self.state = state
  }

  /// The number as shown: a late promise counts up with a plus sign.
  var numeral: String? {
    value.map { mode == .overdue ? "+\($0)" : "\($0)" }
  }

  /// The words under the number.
  var caption: String {
    let word = PromiseText.dayWord(value ?? 0)
    return switch mode {
    case .left: "\(word) حتى الموعد"
    case .today: "الموعد اليوم"
    case .overdue: "\(word) من التأخير"
    case .since: "\(word) منذ إطلاق الوعد"
    case .early: "\(word) قبل الموعد"
    case .ontime: "في يوم الموعد"
    case .late: "\(word) بعد الموعد"
    case .took: "\(word) بعد إطلاقه"
    case .closed: PromiseState.label(state)
    }
  }

  /// The count as one sentence: a list row, and what VoiceOver reads.
  var sentence: String {
    let days = PromiseText.days(value ?? 0)
    let verdict = state == "broken" ? "حُكم بأنه لم يتحقق" : PromiseState.label(state)
    return switch mode {
    case .left: "بقي \(days) حتى الموعد"
    case .today: "الموعد اليوم"
    case .overdue: "تجاوز الموعد بـ\(days)"
    case .since: "مضى \(days) منذ إطلاق الوعد"
    case .early: "\(verdict) قبل الموعد بـ\(days)"
    case .ontime: "\(verdict) في يوم الموعد"
    case .late: "\(verdict) بعد الموعد بـ\(days)"
    case .took: "\(verdict) بعد \(days) من إطلاقه"
    case .closed: verdict
    }
  }

  /// The count in months and years once it reaches a month
  /// (`أكثر من سنة وشهرين من التأخير`), measured on the calendar from the
  /// deadline, or from the statement when there is none.
  func calendarCaption(deadlineDate: String?, statementDate: String?) -> String? {
    guard let value, value > 0, let anchor = PromiseDay(mode == .since || mode == .took ? statementDate : deadlineDate) else { return nil }
    let backwards = mode == .left || mode == .early
    let other = PromiseDay(number: anchor.number + (backwards ? -value : value))
    let (start, end) = backwards ? (other, anchor) : (anchor, other)
    var months = (end.year - start.year) * 12 + end.month - start.month
    if start.adding(months: months) > end {
      months -= 1
    }
    guard months >= 1 else { return nil }

    let remainder = start.adding(months: months) < end
    let oblique = remainder || mode == .early || mode == .took
    func unit(_ count: Int, _ noun: PromiseText.Noun, dual: String) -> String {
      switch count {
      case 1: noun.one
      case 2: oblique ? dual : noun.two
      default: "\(count) \(PromiseText.counted(count, noun))"
      }
    }
    var parts: [String] = []
    if months >= 12 {
      parts.append(unit(months / 12, PromiseText.year, dual: "سنتين"))
    }
    if months % 12 > 0 {
      parts.append(unit(months % 12, PromiseText.month, dual: "شهرين"))
    }
    let duration = (remainder ? "أكثر من " : "") + parts.joined(separator: " و")
    return switch mode {
    case .left: "بقي \(duration) على الموعد"
    case .overdue: "\(duration) من التأخير"
    case .since: "\(duration) منذ إطلاق الوعد"
    case .early: "قبل الموعد ب\(duration)"
    case .late: "\(duration) بعد الموعد"
    case .took: "بعد \(duration) من إطلاقه"
    case .today, .ontime, .closed: nil
    }
  }
}

// MARK: - Days

/// A calendar day as the API writes it (`2026-08-31`). Day arithmetic is done
/// on whole numbers, so no calendar or time zone can shift a date.
struct PromiseDay: Comparable, Sendable {
  var year: Int
  var month: Int
  var day: Int

  /// The day an ISO date or timestamp starts with; nil when it is not a real one.
  init?(_ iso: String?) {
    let parts = (iso ?? "").prefix(10).split(separator: "-").compactMap { Int($0) }
    guard parts.count == 3 else { return nil }
    self.init(year: parts[0], month: parts[1], day: parts[2])
    // 30 February counts on into March: not a date.
    guard self == PromiseDay(number: number) else { return nil }
  }

  init(year: Int, month: Int, day: Int) {
    self.year = year
    self.month = month
    self.day = day
  }

  /// Days since 1 January 1970 (Howard Hinnant's `days_from_civil`, for
  /// years after 0).
  var number: Int {
    // The year starts in March, so a leap day is its last day.
    let marchYear = month <= 2 ? year - 1 : year
    let dayOfYear = (153 * (month > 2 ? month - 3 : month + 9) + 2) / 5 + day - 1
    let yearOfEra = marchYear % 400
    return marchYear / 400 * 146_097 + yearOfEra * 365 + yearOfEra / 4 - yearOfEra / 100 + dayOfYear - 719_468
  }

  /// The inverse of `number` (`civil_from_days`).
  init(number: Int) {
    let shifted = number + 719_468
    let dayOfEra = shifted % 146_097
    let yearOfEra = (dayOfEra - dayOfEra / 1460 + dayOfEra / 36524 - dayOfEra / 146_096) / 365
    let dayOfYear = dayOfEra - (365 * yearOfEra + yearOfEra / 4 - yearOfEra / 100)
    let shiftedMonth = (5 * dayOfYear + 2) / 153
    day = dayOfYear - (153 * shiftedMonth + 2) / 5 + 1
    month = shiftedMonth < 10 ? shiftedMonth + 3 : shiftedMonth - 9
    year = yearOfEra + shifted / 146_097 * 400 + (month <= 2 ? 1 : 0)
  }

  /// The same day `months` later, or that month's last day when it is shorter.
  func adding(months: Int) -> PromiseDay {
    let index = year * 12 + month - 1 + months
    let nextMonth = PromiseDay(year: (index + 1) / 12, month: (index + 1) % 12 + 1, day: 1)
    return PromiseDay(year: index / 12, month: index % 12 + 1, day: min(day, PromiseDay(number: nextMonth.number - 1).day))
  }

  static func < (lhs: PromiseDay, rhs: PromiseDay) -> Bool {
    lhs.number < rhs.number
  }
}
