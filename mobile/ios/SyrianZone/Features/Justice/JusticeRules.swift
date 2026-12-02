import Foundation

/// A name on the regime's list, as the API and the bundled copy give it.
protocol RegimeFigure {
  var name: String { get }
  var role: String? { get }
  var photoUrl: String? { get }
  /// The API sets it as the website does: the name is exactly one of the
  /// announced detainees.
  var detained: Bool { get }
}

/// One group of the regime's list.
protocol RegimeGroup {
  associatedtype Member: RegimeFigure
  var title: String { get }
  var members: [Member] { get set }
}

/// The rules of the website's /justice page
/// (resources/js/Pages/Justice/Index.tsx), apart from the views so they can
/// be tested off a Mac.
enum JusticeRules {
  /// The website's `fmt` (`toLocaleString('en-US')`), so 1438 reads 1,438.
  static func count(_ value: Int) -> String {
    value.formatted(.number.locale(Locale(identifier: "en_US")))
  }

  /// A query that normalises to nothing (spaces, harakat, tatweel) keeps
  /// everyone, so it is no search.
  static func isSearching(_ query: String) -> Bool {
    !query.normalizedArabic.isEmpty
  }

  /// The search keeps a person when the query is in their name or role.
  static func matches(name: String, role: String?, query: String) -> Bool {
    name.matches(query) || role?.matches(query) == true
  }

  /// The groups the filters keep: the chosen group (every group when none
  /// is chosen), each with only the members the search keeps, and no group
  /// left empty.
  static func groups<Group: RegimeGroup>(_ groups: [Group], chosen: String?, query: String) -> [Group] {
    groups.compactMap { group in
      guard chosen == nil || group.title == chosen else { return nil }
      var group = group
      group.members = group.members.filter { matches(name: $0.name, role: $0.role, query: query) }
      return group.members.isEmpty ? nil : group
    }
  }

  /// The website explains the mark only when some name on the list carries it.
  static func anyMarked(root: some RegimeFigure, groups: [some RegimeGroup]) -> Bool {
    root.detained || groups.contains { $0.members.contains(where: \.detained) }
  }
}
