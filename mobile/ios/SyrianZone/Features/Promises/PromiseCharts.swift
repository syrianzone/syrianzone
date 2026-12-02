import Foundation

/// The numbers behind the charts view (the web's
/// `Pages/Promises/_lib/charts.ts`). They are counted over the promises the
/// list is showing, so the charts need no request of their own and always
/// agree with the filters and the counts beside them.
enum PromiseCharts {
  /// The scoreboard's six groups, from kept to not kept, so a stacked bar
  /// reads as a spectrum.
  static let groups: [PromiseStateFilter] = [.fulfilled, .partial, .open, .other, .overdue, .broken]

  static func group(_ state: String) -> PromiseStateFilter {
    switch state {
    case "fulfilled": .fulfilled
    case "partially_fulfilled": .partial
    case "broken": .broken
    case "overdue": .overdue
    case "postponed", "retracted": .other
    default: .open
    }
  }

  static func counts(_ promises: [some PromiseRecord]) -> [PromiseStateFilter: Int] {
    Dictionary(promises.map { (group($0.state), 1) }, uniquingKeysWith: +)
  }

  /// `تحقق: 3، متأخر: 1`: what a chart shows, for VoiceOver.
  static func describe(_ counts: [PromiseStateFilter: Int]) -> String {
    groups.compactMap { group in counts[group].map { "\(group.groupLabel): \($0)" } }.joined(separator: "، ")
  }

  // MARK: - Breakdowns

  /// How many promises a sector or an official has, by group.
  struct Row: Equatable, Identifiable, Sendable {
    var id: String
    var label: String
    var total = 0
    var counts: [PromiseStateFilter: Int] = [:]
  }

  /// Promises per sector, largest first. A promise without a sector is left out.
  static func bySector(_ promises: [some PromiseRecord]) -> [Row] {
    breakdown(promises) { $0.sectorOption.map { [$0] } ?? [] }
  }

  /// Promises per official, largest first. A joint promise counts once for
  /// each of its speakers, as the speaker filter lists it.
  static func bySpeaker(_ promises: [some PromiseRecord]) -> [Row] {
    breakdown(promises) { promise in
      var seen = Set<String>()
      return promise.speakerOptions.filter { seen.insert($0.id).inserted }
    }
  }

  private static func breakdown<Promise: PromiseRecord>(_ promises: [Promise], by options: (Promise) -> [PromiseOption]) -> [Row] {
    var rows: [String: Row] = [:]
    for promise in promises {
      for option in options(promise) where !option.id.isEmpty && !option.label.isEmpty {
        rows[option.id, default: Row(id: option.id, label: option.label)].total += 1
        rows[option.id]?.counts[group(promise.state), default: 0] += 1
      }
    }
    return rows.values.sorted { lhs, rhs in
      if lhs.total != rhs.total {
        return lhs.total > rhs.total
      }
      let order = lhs.label.compare(rhs.label, locale: Locale(identifier: "ar"))
      return order == .orderedSame ? lhs.id < rhs.id : order == .orderedAscending
    }
  }

  // MARK: - Trend

  /// Today in Syria, recovered from the days the server counted on a promise
  /// (its statement date plus the days since), so the charts and the counters
  /// share one today without reading the device's clock.
  static func today(_ promises: [some PromiseRecord]) -> PromiseDay? {
    promises.lazy.compactMap { promise in
      PromiseDay(promise.statementDate).map { PromiseDay(number: $0.number + promise.daysSince) }
    }.first
  }

  struct TrendPoint: Equatable, Identifiable, Sendable {
    var year: Int
    /// 1 to 12.
    var month: Int
    /// Promises made up to the end of this month.
    var made: Int
    /// Of those, how many had a verdict by the end of this month.
    var settled: Int

    var id: Int {
      year * 12 + month
    }
  }

  /// Running totals by month, from the first statement to the current month:
  /// promises made, and promises that reached a verdict. The gap between the
  /// two is what was still awaiting one.
  static func trend(_ promises: [some PromiseRecord], today: PromiseDay?) -> [TrendPoint] {
    func month(_ iso: String?) -> Int? {
      PromiseDay(iso).map { $0.year * 12 + $0.month - 1 }
    }
    let made = promises.compactMap { month($0.statementDate) }
    // A verdict date left on a promise that is open again is not a verdict.
    let settled = promises.compactMap { PromiseState.isOpen($0.state) ? nil : month($0.resolvedAt) }
    let months = made + settled + (today.map { [$0.year * 12 + $0.month - 1] } ?? [])
    guard !made.isEmpty, let first = months.min(), let last = months.max() else { return [] }
    return (first...last).map { month in
      TrendPoint(
        year: month / 12,
        month: month % 12 + 1,
        made: made.filter { $0 <= month }.count,
        settled: settled.filter { $0 <= month }.count
      )
    }
  }
}
