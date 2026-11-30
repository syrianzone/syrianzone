import ComposableArchitecture
import SwiftUI

/// The six tiers, best first, as the web names and colours them
/// (resources/js/Domain/polls/tiers.ts).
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

  var color: Color {
    switch self {
    case .s: Color(red: 0.882, green: 0.114, blue: 0.282) // rose-600
    case .a: Color(red: 0.706, green: 0.325, blue: 0.035) // amber-700
    case .b: Color(red: 0.016, green: 0.471, blue: 0.341) // emerald-700
    case .c: Color(red: 0.012, green: 0.412, blue: 0.631) // sky-700
    case .d: Color(red: 0.486, green: 0.227, blue: 0.929) // violet-600
    case .f: Color(red: 0.122, green: 0.161, blue: 0.216) // gray-800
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
}

extension SharedKey where Self == AppStorageKey<String>.Default {
  /// A random id for this install, so a guest's ballot counts once a day.
  static var deviceID: Self {
    Self[.appStorage("deviceID"), default: ""]
  }

  /// The vote day of this device's last accepted ballot.
  static var tierListVotedDay: Self {
    Self[.appStorage("tierListVotedDay"), default: ""]
  }
}

/// A candidate's round portrait.
struct CandidateAvatar: View {
  let url: String?
  var size: CGFloat = 52

  var body: some View {
    RemoteImage(url: url.flatMap(URL.init(string:)), size: size, cornerRadius: size / 2, systemImage: "person.fill")
  }
}
