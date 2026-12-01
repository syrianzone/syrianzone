import Foundation

// The website's crossing rules (`resources/js/Domain/crossings/crossings.ts`):
// the live state from the Damascus clock, the hours as text, the groups and
// the shared message. Foundation only, so the tests also run off a Mac.

typealias WorkWindow = Crossing.WindowsPayloadPayload

enum CrossingStatus: Equatable, Sendable {
  case open, closed, opening

  var label: String {
    switch self {
    case .open: "مفتوح الآن"
    case .closed: "مغلق الآن"
    case .opening: "قيد الافتتاح"
    }
  }
}

/// The border a crossing is on. The list groups by it, clockwise from the
/// Turkish border with the ports last.
enum CrossingDirection: String, CaseIterable, Sendable {
  case north, west, east, south, sea

  var label: String {
    switch self {
    case .north: "المنافذ الشمالية"
    case .west: "المنافذ الغربية"
    case .east: "المنافذ الشرقية"
    case .south: "المنافذ الجنوبية"
    case .sea: "المرافئ البحرية"
    }
  }
}

extension SyriaCalendar {
  /// Minutes since midnight in Damascus, what the work windows are read against.
  static func minute(_ now: Date) -> Int {
    let parts = gregorian.dateComponents([.hour, .minute], from: now)
    return (parts.hour ?? 0) * 60 + (parts.minute ?? 0)
  }

  /// The zone's offset as the website writes it, `GMT+3`.
  static func zoneLabel(_ now: Date) -> String {
    let minutes = timeZone.secondsFromGMT(for: now) / 60
    let rest = abs(minutes) % 60
    return "GMT\(minutes < 0 ? "-" : "+")\(abs(minutes) / 60)" + (rest == 0 ? "" : ":" + twoDigits(rest))
  }

  fileprivate static func twoDigits(_ value: Int) -> String {
    value < 10 ? "0\(value)" : "\(value)"
  }
}

extension WorkWindow {
  func isOpen(atMinute minute: Int) -> Bool {
    if h24 == true {
      return true
    }
    guard let start = Self.minutes(start), let end = Self.minutes(end) else { return false }
    if start == end {
      return true
    }
    if start < end {
      return minute >= start && minute < end
    }
    // A window past midnight, 09:00 to 05:00.
    return minute >= start || minute < end
  }

  /// `9:00 ص` and `5:00 م` around the website's en dash, or «على مدار الساعة».
  var hours: String {
    if h24 == true {
      return "على مدار الساعة"
    }
    return [start, end].compactMap(Self.clock).joined(separator: " \u{2013} ")
  }

  private static func minutes(_ time: String?) -> Int? {
    let parts = (time ?? "").split(separator: ":").compactMap { Int($0) }
    return parts.count >= 2 ? parts[0] * 60 + parts[1] : nil
  }

  /// `17:00` as the website writes it, `5:00 م`.
  private static func clock(_ time: String?) -> String? {
    guard let minutes = minutes(time) else { return nil }
    let hour = minutes / 60
    return "\(hour % 12 == 0 ? 12 : hour % 12):\(SyriaCalendar.twoDigits(minutes % 60)) \(hour < 12 ? "ص" : "م")"
  }
}

extension Crossing {
  /// The website's `statusOf`: `openingSoon`, then an editor's override, then
  /// the work windows. The stored `status` is not "open now" (ordinary
  /// crossings are stored open whatever their hours), but it decides two
  /// cases the website's bundled data never has: a crossing an admin stored
  /// as closed, and one stored as open with no hours to check.
  func status(atMinute minute: Int) -> CrossingStatus {
    if openingSoon {
      return .opening
    }
    if let forced = override?.status.nonEmpty {
      return forced == "open" ? .open : .closed
    }
    if status == "closed" {
      return .closed
    }
    if windows.isEmpty {
      return status == "open" ? .open : .closed
    }
    return windows.contains { $0.isOpen(atMinute: minute) } ? .open : .closed
  }

  /// One line of hours for a list row; nil when there are none to state.
  var hoursSummary: String? {
    if openingSoon {
      return nil
    }
    return windows.count > 1 ? "\(windows.count) فترات عمل" : windows.first?.hours
  }

  var isPort: Bool {
    _type == "port" || _type == "seaport"
  }

  var typeLabel: String {
    switch _type {
    case "crossing": "منفذ حدودي برّي"
    case "port", "seaport": "مرفأ بحري"
    case "airport": "مطار"
    default: _type
    }
  }

  /// The website treats a crossing's number as its WhatsApp line.
  var whatsAppURL: URL? {
    phoneDigits.flatMap { URL(string: "https://wa.me/\($0)") }
  }

  /// `963989860267` as the website writes it, `+963 989 860 267`.
  var phoneLabel: String? {
    phoneDigits.map { digits in
      let groups = [digits.prefix(3), digits.dropFirst(3).prefix(3), digits.dropFirst(6).prefix(3), digits.dropFirst(9)]
      return "+" + groups.filter { !$0.isEmpty }.joined(separator: " ")
    }
  }

  private var phoneDigits: String? {
    phone.map { $0.filter(\.isNumber) }.nonEmpty
  }

  /// The website's `buildShareMessage`: the state at `minute`, the hours, the
  /// contact and the links.
  func shareMessage(atMinute minute: Int) -> String {
    let status = status(atMinute: minute)
    var lines = ["🛂 \(nameAr)", "\(status == .open ? "🟢" : status == .closed ? "🔴" : "🟡") \(status.label)"]
    if status != .opening {
      if let operationType = operationType.nonEmpty {
        lines.append("🚦 \(operationType)")
      }
      lines += windows.map { "🕘 \($0.label.nonEmpty ?? "ساعات العمل"): \($0.hours)" }
    }
    if let country = country.nonEmpty {
      lines.append("🌍 الدولة المقابلة: \(country)")
    }
    if let phoneLabel {
      lines.append("📞 واتساب: \(phoneLabel)")
    }
    if let mapsUrl = mapsUrl.nonEmpty {
      lines.append("📍 الموقع: \(mapsUrl)")
    }
    // NOTE: the website links `/crossings?c=<n>`, a number the API does not
    // carry. The crossing's own page is the same crossing by its slug.
    lines += ["", "🔗 التفاصيل: https://syrian.zone/crossings/\(slug)", "عبر المساحة السورية 🇸🇾"]
    return lines.joined(separator: "\n")
  }
}

extension [Crossing] {
  /// The website's groups in its order. A crossing without a known direction
  /// comes last instead of vanishing from the list.
  var byDirection: [(title: String, crossings: [Crossing])] {
    let groups = Dictionary(grouping: self) { CrossingDirection(rawValue: $0.direction ?? "") }
    return (CrossingDirection.allCases.map(Optional.some) + [nil]).compactMap { direction in
      groups[direction].map { (title: direction?.label ?? "منافذ أخرى", crossings: $0) }
    }
  }
}
