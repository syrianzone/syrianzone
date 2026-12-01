import Foundation

/// A choice in a filter: a sector, an institution or a speaker.
struct PromiseOption: Equatable, Identifiable, Sendable {
  var id: String
  var label: String
}

/// What the list's search, filters, sorts and charts read from a promise.
/// The generated list item conforms in `PromisesClient.swift`.
protocol PromiseRecord {
  var number: Int? { get }
  var title: String { get }
  var state: String { get }
  var daysLeft: Int? { get }
  var daysSince: Int { get }
  var statementDate: String { get }
  var deadlineDate: String? { get }
  var resolvedAt: String? { get }
  var tags: [String] { get }
  var sectorOption: PromiseOption? { get }
  var institutionOption: PromiseOption? { get }
  /// The main speaker, then the co-speakers.
  var speakerOptions: [PromiseOption] { get }
}

/// The website's state filters (`Pages/Promises/_lib/filters.ts`). All but
/// `dueSoon` are also the scoreboard's groups: every promise is in exactly one.
enum PromiseStateFilter: String, CaseIterable, Identifiable, Sendable {
  case overdue, dueSoon, open, fulfilled, partial, broken, other

  var id: Self {
    self
  }

  /// As a filter, said of promises.
  var label: String {
    switch self {
    case .overdue: "متأخرة"
    case .dueSoon: "تقترب مواعيدها"
    case .open: "لم تُحسم بعد"
    case .fulfilled: "تحققت"
    case .partial: "تحققت جزئياً"
    case .broken: "لم تتحقق"
    case .other: "أُجّلت أو سُحبت"
    }
  }

  /// As a count on the scoreboard, said of one promise.
  var groupLabel: String {
    switch self {
    case .overdue: "متأخر"
    case .dueSoon: label
    case .open: "لم يُحسم بعد"
    case .fulfilled: "تحقق"
    case .partial: "تحقق جزئياً"
    case .broken: "لم يتحقق"
    case .other: "أُجّل أو سُحب"
    }
  }

  func matches(_ promise: some PromiseRecord, dueSoonDays: Int) -> Bool {
    let awaiting = promise.state == "pending" || promise.state == "in_progress"
    return switch self {
    case .overdue: promise.state == "overdue"
    case .dueSoon: awaiting && promise.daysLeft.map { $0 <= dueSoonDays } == true
    case .open: awaiting
    case .fulfilled: promise.state == "fulfilled"
    case .partial: promise.state == "partially_fulfilled"
    case .broken: promise.state == "broken"
    case .other: promise.state == "postponed" || promise.state == "retracted"
    }
  }
}

enum PromiseSort: String, CaseIterable, Identifiable, Sendable {
  /// The server's order: most overdue, then soonest deadline, then promises
  /// with no deadline, then the settled ones.
  case urgency
  case deadline
  case newest

  var id: Self {
    self
  }

  var label: String {
    switch self {
    case .urgency: "الأكثر إلحاحاً"
    case .deadline: "الأقرب موعداً"
    case .newest: "الأحدث تصريحاً"
    }
  }
}

/// What the list shows: the search text, one choice per filter, and the order.
struct PromiseFilter: Equatable, Sendable {
  var search = ""
  var state: PromiseStateFilter?
  var sector: String?
  var speaker: String?
  var institution: String?
  var sort = PromiseSort.urgency

  /// Whether a filter (not the search) narrows the list.
  var hasFilters: Bool {
    state != nil || sector != nil || speaker != nil || institution != nil
  }

  /// The promises every filter but the state keeps: the set the state
  /// counts are taken over.
  func base<Promise: PromiseRecord>(_ promises: [Promise]) -> [Promise] {
    promises.filter { promise in
      (sector == nil || promise.sectorOption?.id == sector)
        && (institution == nil || promise.institutionOption?.id == institution)
        && (speaker == nil || promise.speakerOptions.contains { $0.id == speaker })
        && promise.searchText.matches(search)
    }
  }

  /// `base` narrowed to the state, in the chosen order.
  func visible<Promise: PromiseRecord>(_ base: [Promise], dueSoonDays: Int) -> [Promise] {
    let list = base.filter { promise in state?.matches(promise, dueSoonDays: dueSoonDays) ?? true }
    // Ties keep the server's order, as the website's sort does.
    func sorted(_ comesFirst: (Promise, Promise) -> Bool) -> [Promise] {
      list.enumerated()
        .sorted { comesFirst($0.element, $1.element) || (!comesFirst($1.element, $0.element) && $0.offset < $1.offset) }
        .map(\.element)
    }
    switch sort {
    case .urgency: return list
    case .deadline: return sorted { ($0.deadlineDate ?? "9999") < ($1.deadlineDate ?? "9999") }
    case .newest: return sorted { $0.statementDate > $1.statementDate }
    }
  }

  /// The scoreboard number the list shows exactly: one state and nothing
  /// else. Nil for the whole list and for any other combination.
  var scoreboardState: PromiseStateFilter? {
    sector == nil && speaker == nil && institution == nil && search.normalizedArabic.isEmpty ? state : nil
  }

  /// The scoreboard's totals do not follow the filters, so picking a number
  /// narrows the list to its state alone and keeps only the order: the list
  /// then matches the number. The total (nil), or the number already shown,
  /// returns to the whole list.
  func picking(scoreboard state: PromiseStateFilter?) -> PromiseFilter {
    PromiseFilter(state: state == scoreboardState ? nil : state, sort: sort)
  }
}

extension PromiseRecord {
  /// What the search field looks through: the title, the number, the sector,
  /// the institution, the tags and every speaker.
  var searchText: String {
    let facts = [title, number.map { "\($0)" }, sectorOption?.label, institutionOption?.label].compactMap(\.self)
    return (facts + tags + speakerOptions.map(\.label)).joined(separator: " ")
  }
}
