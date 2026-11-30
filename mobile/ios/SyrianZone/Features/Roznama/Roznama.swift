import ComposableArchitecture
import Foundation

// MARK: - Governorates

/// The fourteen governorates, in the API's slugs and the web picker's order
/// (`resources/data/governorates.json`). The Roznama's prayer times, weather
/// and events are all asked for by governorate.
enum SyrianGovernorate: String, CaseIterable, Codable, Identifiable, Sendable {
  case damascus
  case ruralDamascus = "rural-damascus"
  case aleppo
  case homs
  case hama
  case latakia
  case tartus
  case deirEzZor = "deir-ez-zor"
  case idlib
  case daraa
  case quneitra
  case sweida
  case hasakah
  case raqqa

  var id: String {
    rawValue
  }

  var nameAr: String {
    switch self {
    case .damascus: "دمشق"
    case .ruralDamascus: "ريف دمشق"
    case .aleppo: "حلب"
    case .homs: "حمص"
    case .hama: "حماة"
    case .latakia: "اللاذقية"
    case .tartus: "طرطوس"
    case .idlib: "إدلب"
    case .deirEzZor: "دير الزور"
    case .raqqa: "الرقة"
    case .hasakah: "الحسكة"
    case .daraa: "درعا"
    case .sweida: "السويداء"
    case .quneitra: "القنيطرة"
    }
  }

  /// The Arabic name for an event's F3alia province code (`LATTAKIA`).
  static func nameAr(forEventProvince province: String) -> String? {
    let codes: [String: SyrianGovernorate] = [
      "DAMASCUS": .damascus,
      "ALEPPO": .aleppo,
      "HOMS": .homs,
      "HAMA": .hama,
      "LATTAKIA": .latakia,
      "TARTOUS": .tartus,
      "DEIR_EZ_ZOR": .deirEzZor,
      "IDLIB": .idlib,
      "DARAA": .daraa,
      "QUNEITRA": .quneitra,
      "AS_SUWAYDA": .sweida,
      "HASAKEH": .hasakah,
      "RAQQA": .raqqa
    ]
    return codes[province]?.nameAr
  }
}

extension SharedKey where Self == AppStorageKey<SyrianGovernorate>.Default {
  /// The governorate the Roznama shows prayer times, weather and events for.
  static var roznamaGovernorate: Self {
    Self[.appStorage("roznamaGovernorate"), default: .damascus]
  }
}

extension SharedKey where Self == AppStorageKey<Int>.Default {
  /// The prayer calculation method: a fiqh choice the person makes, never a
  /// silent default (the web's rule too).
  static var prayerMethod: Self {
    Self[.appStorage("prayerMethod"), default: RoznamaData.shared.prayer.defaultMethod]
  }
}

extension SharedKey where Self == AppStorageKey<Bool>.Default {
  static var hidePassedHolidays: Self {
    Self[.appStorage("hidePassedHolidays"), default: false]
  }
}

// MARK: - Bundled data

/// What the web bundles for the Roznama, exported by scripts/generate.sh to
/// `Resources/roznama.json`: the variable holiday dates, the expected Ramadan
/// dates, the prayer methods and the Arabic weather labels.
struct RoznamaData: Decodable, Sendable {
  struct MonthDay: Decodable, Sendable {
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
  }

  /// Year → holiday id → the dates it falls on that year.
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
  /// from the web's Roznama page) and the variable ones the export carries.
  static func forYear(_ year: Int, data: RoznamaData = .shared) -> [Holiday] {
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
    let dates = data.holidays[String(year)] ?? [:]
    for holiday in variable {
      for day in dates[holiday.id] ?? [] {
        list.append(Holiday(name: holiday.name, date: on(day.month, day.day), detail: holiday.detail))
      }
    }
    return list.sorted { $0.date < $1.date }
  }

  /// The first holiday on or after `today`, looking into next year when this
  /// year's are over.
  static func next(onOrAfter today: Date) -> Holiday? {
    let day = SyriaCalendar.startOfDay(today)
    let year = SyriaCalendar.year(today)
    return forYear(year).first { $0.date >= day } ?? forYear(year + 1).first
  }
}

// MARK: - Ramadan

enum RamadanStatus: Equatable {
  case upcoming(hijriYear: Int, start: Date, daysLeft: Int)
  case during(hijriYear: Int, day: Int, daysLeft: Int)

  /// Where `today` sits against the next Ramadan the imsakiya tables cover;
  /// nil once the last one is over.
  static func on(_ today: Date, data: RoznamaData = .shared) -> RamadanStatus? {
    for ramadan in data.ramadan {
      guard
        let start = SyriaCalendar.parseISODay(ramadan.start),
        let end = SyriaCalendar.parseISODay(ramadan.end)
      else { continue }
      let toStart = SyriaCalendar.days(from: today, to: start)
      if toStart > 0 {
        return .upcoming(hijriYear: ramadan.hijriYear, start: start, daysLeft: toStart)
      }
      let toEnd = SyriaCalendar.days(from: today, to: end)
      if toEnd >= 0 {
        return .during(hijriYear: ramadan.hijriYear, day: 1 - toStart, daysLeft: toEnd)
      }
    }
    return nil
  }
}

// MARK: - Prayer times

struct PrayerMoment: Equatable, Identifiable {
  let key: String
  let name: String
  /// `05:53`, Damascus time, as the API sent it.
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

  /// The day's timings (`HH:mm`, Damascus time) as instants on `day`.
  static func moments(_ timings: [String: String], on day: Date) -> [PrayerMoment] {
    let parts = SyriaCalendar.gregorian.dateComponents([.year, .month, .day], from: day)
    return keys.compactMap { key in
      let clock = (timings[key] ?? "").prefix(5).split(separator: ":").compactMap { Int($0) }
      guard
        clock.count == 2,
        let year = parts.year,
        let month = parts.month,
        let dayOfMonth = parts.day,
        let date = SyriaCalendar.date(year: year, month: month, day: dayOfMonth, hour: clock[0], minute: clock[1])
      else { return nil }
      return PrayerMoment(key: key, name: names[key] ?? key, time: String(format: "%02d:%02d", clock[0], clock[1]), date: date)
    }
  }

  /// The next moment after `now`; after Isha, tomorrow's Fajr (today's time
  /// plus a day, as the web does until tomorrow's timings load).
  static func next(in moments: [PrayerMoment], after now: Date) -> PrayerMoment? {
    if let upcoming = moments.first(where: { $0.date > now }) {
      return upcoming
    }
    guard let fajr = moments.first, let tomorrow = SyriaCalendar.gregorian.date(byAdding: .day, value: 1, to: fajr.date) else {
      return nil
    }
    return PrayerMoment(key: fajr.key, name: fajr.name, time: fajr.time, date: tomorrow)
  }
}

// MARK: - Weather

enum WeatherSymbols {
  /// An OpenWeather icon code (`04n`) as an SF Symbol.
  static func current(_ icon: String) -> String {
    let night = icon.hasSuffix("n")
    switch icon.prefix(2) {
    case "01": return night ? "moon.stars.fill" : "sun.max.fill"
    case "02": return night ? "cloud.moon.fill" : "cloud.sun.fill"
    case "03", "04": return "cloud.fill"
    case "09": return "cloud.drizzle.fill"
    case "10": return "cloud.rain.fill"
    case "11": return "cloud.bolt.rain.fill"
    case "13": return "snowflake"
    case "50": return "cloud.fog.fill"
    default: return "cloud.fill"
    }
  }

  /// A WMO weather code (the forecast's) as an SF Symbol.
  static func forecast(_ code: Int) -> String {
    switch code {
    case 0: "sun.max.fill"
    case 1, 2: "cloud.sun.fill"
    case 3: "cloud.fill"
    case 45, 48: "cloud.fog.fill"
    case 51...57: "cloud.drizzle.fill"
    case 61...67: "cloud.rain.fill"
    case 71...77, 85, 86: "cloud.snow.fill"
    case 80...82: "cloud.heavyrain.fill"
    case 95...99: "cloud.bolt.rain.fill"
    default: "cloud.fill"
    }
  }
}
