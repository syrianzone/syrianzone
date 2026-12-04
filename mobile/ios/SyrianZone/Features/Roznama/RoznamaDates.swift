import Foundation

// The Roznama's date rules, Foundation only so they can be tested off a Mac.

// MARK: - Bundled data

/// What the web bundles for the Roznama, exported by
/// scripts/export-roznama-data.ts to `Resources/roznama.json`: the reviewed
/// variable holiday dates, the expected Ramadan dates, the prayer methods and
/// the Arabic weather labels.
struct RoznamaData: Decodable, Sendable {
  struct MonthDay: Decodable, Equatable, Sendable {
    let month: Int
    let day: Int
  }

  struct Ramadan: Decodable, Sendable {
    let hijriYear: Int
    let start: String
    let end: String
  }

  struct PrayerMethod: Decodable, Identifiable, Sendable {
    let id: Int
    let name: String
    /// `فجر 18° / عشاء 17°`, the angles the method uses.
    let detail: String
  }

  struct Prayer: Decodable, Sendable {
    let defaultMethod: Int
    let methods: [PrayerMethod]
  }

  struct WeatherLabels: Decodable, Sendable {
    /// WMO code → short Arabic label.
    let codes: [String: String]
    /// Lowercased English description → Arabic.
    let descriptions: [String: String]

    /// The Arabic for the server's English description, else the English
    /// itself, as the web's `weatherDescriptionAr` shows it. Nil when empty.
    func text(for description: String) -> String? {
      let trimmed = description.trimmingCharacters(in: .whitespaces)
      return descriptions[trimmed.lowercased()] ?? (trimmed.isEmpty ? nil : trimmed)
    }
  }

  /// Year → holiday id → the announced dates: the web's reviewed table.
  /// `VariableHolidays` computes the years it lacks.
  let holidays: [String: [String: [MonthDay]]]
  let ramadan: [Ramadan]
  let prayer: Prayer
  let weather: WeatherLabels

  static let shared: RoznamaData = {
    guard
      let url = Bundle.main.url(forResource: "roznama", withExtension: "json"),
      let data = try? Data(contentsOf: url),
      let decoded = try? JSONDecoder().decode(RoznamaData.self, from: data)
    else {
      fatalError("Resources/roznama.json is missing or unreadable; run scripts/generate.sh.")
    }
    return decoded
  }()

  func methodName(_ id: Int) -> String? {
    prayer.methods.first { $0.id == id }?.name
  }
}

// MARK: - Variable holidays

/// The lunar and Easter holidays of a Gregorian year (the web's
/// `variableHolidays.ts`). The reviewed table wins where it has the year,
/// because the announced dates follow the moon sighting. Other years come
/// from the Umm al-Qura calendar and the computus.
enum VariableHolidays {
  typealias MonthDay = RoznamaData.MonthDay

  /// The Hijri month and day of each lunar holiday.
  private static let lunar: [(id: String, month: Int, day: Int)] = [
    ("eid-fitr", 10, 1),
    ("eid-adha", 12, 10),
    ("hijri-new-year", 1, 1),
    ("mawlid", 3, 12)
  ]

  private static let utc: Calendar = {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = .gmt
    return calendar
  }()

  /// Holiday id → every date it falls on in `year`.
  static func dates(_ year: Int, reviewed: [String: [MonthDay]]?) -> [String: [MonthDay]] {
    if let reviewed {
      return reviewed
    }
    var dates = lunarDates(year)
    dates["western-easter"] = [westernEaster(year)]
    dates["eastern-easter"] = [easternEaster(year)]
    return dates
  }

  /// Every date in `year` on which each lunar holiday falls. A Gregorian year
  /// can hold the same Hijri date twice, as 1 Muharram did in 2008.
  static func lunarDates(_ year: Int) -> [String: [MonthDay]] {
    var hijri = Calendar(identifier: .islamicUmmAlQura)
    hijri.timeZone = .gmt
    var found: [String: [MonthDay]] = [:]
    // Noon, as the web reads each day.
    var day = utc.date(from: DateComponents(year: year, month: 1, day: 1, hour: 12))
    while let date = day, utc.component(.year, from: date) == year {
      let parts = hijri.dateComponents([.month, .day], from: date)
      for holiday in lunar where holiday.month == parts.month && holiday.day == parts.day {
        found[holiday.id, default: []].append(monthDay(date))
      }
      day = utc.date(byAdding: .day, value: 1, to: date)
    }
    return found
  }

  /// Western (Gregorian) Easter Sunday: the anonymous Gregorian computus.
  static func westernEaster(_ year: Int) -> MonthDay {
    let a = year % 19
    let b = year / 100
    let c = year % 100
    let d = b / 4
    let e = b % 4
    let f = (b + 8) / 25
    let g = (b - f + 1) / 3
    let h = (19 * a + b - d - g + 15) % 30
    let i = c / 4
    let k = c % 4
    let l = (32 + 2 * e + 2 * i - h - k) % 7
    let m = (a + 11 * h + 22 * l) / 451
    return MonthDay(month: (h + l - 7 * m + 114) / 31, day: (h + l - 7 * m + 114) % 31 + 1)
  }

  /// Eastern (Orthodox) Easter Sunday on the Gregorian calendar: the Julian
  /// computus plus the Julian to Gregorian offset (13 days for 1900 to 2099).
  static func easternEaster(_ year: Int) -> MonthDay {
    let a = year % 4
    let b = year % 7
    let c = year % 19
    let d = (19 * c + 15) % 30
    let e = (2 * a + 4 * b - d + 34) % 7
    let julianMonth = (d + e + 114) / 31
    let julianDay = (d + e + 114) % 31 + 1
    let offset = year / 100 - year / 400 - 2
    guard
      let first = utc.date(from: DateComponents(year: year, month: julianMonth, day: 1)),
      let date = utc.date(byAdding: .day, value: julianDay - 1 + offset, to: first)
    else { return MonthDay(month: julianMonth, day: julianDay) }
    return monthDay(date)
  }

  private static func monthDay(_ date: Date) -> MonthDay {
    let parts = utc.dateComponents([.month, .day], from: date)
    return MonthDay(month: parts.month ?? 1, day: parts.day ?? 1)
  }
}

// MARK: - Holidays

struct Holiday: Equatable, Identifiable, Sendable {
  let name: String
  let date: Date
  let detail: String
  var isNew = false

  var id: String {
    "\(name)|\(SyriaCalendar.isoDay(date))"
  }
}

enum Holidays {
  /// The variable holidays, in the web's order and wording.
  private static let variable: [(id: String, name: String, detail: String)] = [
    ("eid-fitr", "عيد الفطر السعيد", "عطلة عيد الفطر السعيد (3 أيام)."),
    ("eid-adha", "عيد الأضحى المبارك", "عطلة عيد الأضحى المبارك (4 أيام)."),
    ("hijri-new-year", "رأس السنة الهجرية", "رأس السنة الهجرية الجديدة."),
    ("mawlid", "المولد النبوي الشريف", "ذكرى المولد النبوي الشريف."),
    ("western-easter", "عيد الفصح المجيد (غربي)", "عيد الفصح المجيد (التقويم الغربي)."),
    ("eastern-easter", "عيد الفصح المجيد (شرقي)", "عيد الفصح المجيد (التقويم الشرقي).")
  ]

  /// The official holidays of `year`, by date: the fixed national ones (copied
  /// from the web's Roznama page) and the variable ones.
  static func forYear(_ year: Int, reviewed: [String: [String: [RoznamaData.MonthDay]]] = RoznamaData.shared.holidays) -> [Holiday] {
    func on(_ month: Int, _ day: Int) -> Date {
      SyriaCalendar.date(year: year, month: month, day: day) ?? .distantPast
    }
    var list = [
      Holiday(name: "رأس السنة الميلادية", date: on(1, 1), detail: "بداية العام الميلادي الجديد"),
      Holiday(
        name: "عيد الثورة السورية",
        date: on(3, 18),
        detail: "ذكرى انطلاق الثورة السورية عام 2011، اعتمد كعيد وطني رسمي بموجب المرسوم 188 لعام 2025.",
        isNew: true
      ),
      Holiday(name: "عيد الأم", date: on(3, 21), detail: "تكريم للأم ودورها في المجتمع."),
      Holiday(name: "عيد الجلاء", date: on(4, 17), detail: "ذكرى جلاء آخر جندي فرنسي عن الأراضي السورية عام 1946."),
      Holiday(name: "عيد العمال العالمي", date: on(5, 1), detail: "تكريم للعمال وجهودهم."),
      Holiday(
        name: "عيد التحرير الوطني",
        date: on(12, 8),
        detail: "العيد الوطني الجديد المعتمد بموجب المرسوم 188 لعام 2025 احتفاءً بسقوط الاستبداد عام 2024.",
        isNew: true
      ),
      Holiday(name: "عيد الميلاد المجيد", date: on(12, 25), detail: "ذكرى ميلاد السيد المسيح عليه السلام.")
    ]
    let dates = VariableHolidays.dates(year, reviewed: reviewed[String(year)])
    for holiday in variable {
      for day in dates[holiday.id] ?? [] {
        list.append(Holiday(name: holiday.name, date: on(day.month, day.day), detail: holiday.detail))
      }
    }
    return list.sorted { $0.date < $1.date }
  }

  /// The first holiday on or after `today`, looking into next year when this
  /// year's are over.
  static func next(onOrAfter today: Date, reviewed: [String: [String: [RoznamaData.MonthDay]]] = RoznamaData.shared.holidays) -> Holiday? {
    let day = SyriaCalendar.startOfDay(today)
    let year = SyriaCalendar.year(today)
    return forYear(year, reviewed: reviewed).first { $0.date >= day } ?? forYear(year + 1, reviewed: reviewed).first
  }
}

// MARK: - Ramadan

/// Where today sits against the next Ramadan the imsakiya tables cover (the
/// web's server props, `RoznamaToday`).
struct RamadanStatus: Equatable {
  enum Phase: Equatable {
    case upcoming(daysLeft: Int)
    case during
    /// The last table's Ramadan is over.
    case after
  }

  let hijriYear: Int
  /// The expected first day.
  let start: Date
  let phase: Phase

  /// Nil only when no table is bundled.
  static func on(_ today: Date, ramadan: [RoznamaData.Ramadan] = RoznamaData.shared.ramadan) -> RamadanStatus? {
    var last: RamadanStatus?
    for table in ramadan {
      guard
        let start = SyriaCalendar.parseISODay(table.start),
        let end = SyriaCalendar.parseISODay(table.end)
      else { continue }
      let toStart = SyriaCalendar.days(from: today, to: start)
      if toStart > 0 {
        return RamadanStatus(hijriYear: table.hijriYear, start: start, phase: .upcoming(daysLeft: toStart))
      }
      if SyriaCalendar.days(from: today, to: end) >= 0 {
        return RamadanStatus(hijriYear: table.hijriYear, start: start, phase: .during)
      }
      last = RamadanStatus(hijriYear: table.hijriYear, start: start, phase: .after)
    }
    return last
  }
}

// MARK: - Wording

enum RoznamaText {
  /// `يوم واحد`، `يومان`، `3 أيام`، `11 يوماً`.
  static func days(_ count: Int) -> String {
    switch count {
    case 1: "يوم واحد"
    case 2: "يومان"
    case 3...10: "\(count) أيام"
    default: "\(count) يوماً"
    }
  }

  /// The word under a count of days: `اليوم!` for none, as on the web.
  static func dayUnit(_ count: Int) -> String {
    switch count {
    case 0: "اليوم!"
    case 1: "يوم واحد"
    case 2: "يومان"
    case 3...10: "أيام"
    default: "يوماً"
    }
  }

  /// `00:05:09`, the 24-hour time in Damascus, as the web's clock shows it.
  static func clock(_ date: Date) -> String {
    clockFormatter.string(from: date)
  }

  private static let clockFormatter: DateFormatter = {
    let formatter = DateFormatter()
    formatter.timeZone = SyriaCalendar.timeZone
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.dateFormat = "HH:mm:ss"
    return formatter
  }()
}
