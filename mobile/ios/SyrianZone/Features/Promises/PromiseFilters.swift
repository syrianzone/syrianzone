import Foundation

/// A choice in a filter: a sector, a governorate, a speaker, an institution
/// or a tag.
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
  /// About the whole country. Otherwise `governorates` says where.
  var isNational: Bool { get }
  var governorates: [String] { get }
  var tags: [String] { get }
  var sectorOption: PromiseOption? { get }
  var institutionOption: PromiseOption? { get }
  /// The main speaker, then the co-speakers.
  var speakerOptions: [PromiseOption] { get }
}

/// The website's state filters (`Pages/Promises/_lib/filters.ts`), under the
/// names its links carry. All but `dueSoon` are also the scoreboard's groups:
/// every promise is in exactly one.
enum PromiseStateFilter: String, CaseIterable, Identifiable, Sendable {
  case overdue
  case dueSoon = "due_soon"
  case open, fulfilled, partial, broken, other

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
  /// The governorate choice for promises about the whole country.
  static let national = "national"

  var search = ""
  var state: PromiseStateFilter?
  var sector: String?
  var governorate: String?
  var speaker: String?
  var institution: String?
  var tag: String?
  var sort = PromiseSort.urgency

  /// Every filter but the state, under the website's name for it.
  private var choices: [(String, String?)] {
    [("sector", sector), ("governorate", governorate), ("speaker", speaker), ("institution", institution), ("tag", tag)]
  }

  /// Whether a filter (not the search) narrows the list.
  var hasFilters: Bool {
    state != nil || choices.contains { $0.1 != nil }
  }

  /// The promises every filter but the state keeps: the set the state
  /// counts are taken over.
  func base<Promise: PromiseRecord>(_ promises: [Promise]) -> [Promise] {
    promises.filter { promise in
      if let sector, promise.sectorOption?.id != sector {
        return false
      }
      if let governorate, !(governorate == Self.national ? promise.isNational : promise.governorates.contains(governorate)) {
        return false
      }
      if let speaker, !promise.speakerOptions.contains(where: { $0.id == speaker }) {
        return false
      }
      if let institution, promise.institutionOption?.id != institution {
        return false
      }
      if let tag, !promise.tags.contains(tag) {
        return false
      }
      return promise.searchText.matches(search)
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
    choices.allSatisfy { $0.1 == nil } && search.normalizedArabic.isEmpty ? state : nil
  }

  /// The scoreboard's totals do not follow the filters, so picking a number
  /// narrows the list to its state alone and keeps only the order: the list
  /// then matches the number. The number already shown returns to the whole
  /// list.
  func picking(scoreboard state: PromiseStateFilter) -> PromiseFilter {
    PromiseFilter(state: state == scoreboardState ? nil : state, sort: sort)
  }

  /// The list's address on the website. As there, it carries the filters and
  /// the order and never the search text, so a filtered list can be shared.
  var path: String {
    let pairs = [("state", state?.rawValue)] + choices + [("sort", sort == .urgency ? nil : sort.rawValue)]
    let items = pairs.compactMap { pair in pair.1.map { URLQueryItem(name: pair.0, value: $0) } }
    var components = URLComponents()
    components.path = "/promises"
    components.queryItems = items.isEmpty ? nil : items
    // Left as it is, a `+` in a tag would be read back as a space.
    components.percentEncodedQuery = components.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
    return components.string ?? "/promises"
  }
}

extension PromiseFilter {
  /// The filters and the order a website link carries
  /// (`/promises?governorate=aleppo&state=overdue`), read as the website's
  /// `readPromiseFilters` reads them. A state or an order it does not know
  /// is left out.
  ///
  /// NOTE: the website lets a filter hold several values and shows a promise
  /// that matches any of them. A filter here holds one, so of several values
  /// the first is kept and the list is narrower than the website's.
  init(link: URL) {
    self.init()
    // The website writes the query form-encoded, so `+` is a space.
    let query = URLComponents(url: link, resolvingAgainstBaseURL: false)?.percentEncodedQuery?
      .replacingOccurrences(of: "+", with: "%20")
    let items = query.flatMap { URLComponents(string: "?\($0)") }?.queryItems ?? []
    // `sector`, and the two forms a list of values takes: `sector[]`, `sector[0]`.
    func values(_ name: String) -> [String] {
      items.filter { item in
        item.name == name
          || (item.name.hasPrefix("\(name)[") && item.name.hasSuffix("]") && item.name.dropFirst(name.count + 1).dropLast().allSatisfy(\.isNumber))
      }
      .compactMap(\.value)
    }
    state = values("state").compactMap(PromiseStateFilter.init(rawValue:)).first
    sector = values("sector").first
    governorate = values("governorate").first
    speaker = values("speaker").first
    institution = values("institution").first
    tag = values("tag").first
    sort = values("sort").compactMap(PromiseSort.init(rawValue:)).first ?? .urgency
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
