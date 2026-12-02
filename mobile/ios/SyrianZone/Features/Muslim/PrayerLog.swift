import Foundation

/// The prayer log, in the website's own shape (`sz-muslim-prayer-log`): the
/// Damascus day (`2026-12-01`), then the prayer's key, then whether it was prayed.
typealias PrayerLog = [String: [String: Bool]]

extension PrayerLog {
  /// Flips one prayer of `day` and keeps the last 31 days, as the website does.
  mutating func togglePrayer(_ key: String, on day: String) {
    self[day, default: [:]][key, default: false].toggle()
    for old in keys.sorted().dropLast(31) {
      self[old] = nil
    }
  }
}
