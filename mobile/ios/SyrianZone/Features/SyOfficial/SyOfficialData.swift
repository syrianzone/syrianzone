import Foundation

/// An entity of the official accounts directory, with the fields the website
/// searches and groups by (resources/js/Pages/SyOfficial/Index.tsx).
protocol OfficialDirectoryEntry {
  var name: String { get }
  var nameAr: String { get }
  var description: String { get }
  var descriptionAr: String { get }
  var category: String { get }
}

extension OfficialDirectoryEntry {
  /// The web's `entitySearchText`: both names and both descriptions, in its order.
  var searchText: String {
    [name, nameAr, description, descriptionAr].filter { !$0.isEmpty }.joined(separator: " ")
  }

  /// The Arabic description, else the English one, as the web's card shows it.
  var summary: String? {
    [descriptionAr, description].first { !$0.isEmpty }
  }
}

/// A ministry of the website's ministries directory, with the fields that
/// tie it to an official account.
protocol OfficialMinistry {
  var officialEntityId: String? { get }
  var status: String { get }
}

enum OfficialDirectory {
  /// The web's `isFiltered` (useDirectory). A query that `matches` reads as
  /// empty, such as spaces only, filters nothing.
  static func isFiltered(query: String, categoryID: String?) -> Bool {
    !query.normalizedArabic.isEmpty || categoryID != nil
  }

  /// The entries that match the query and the chosen category, grouped under
  /// their categories in the given order. Each group keeps the server's order,
  /// and an entry of a category not in the list is not shown, as on the web.
  static func grouped<Category, Entry: OfficialDirectoryEntry>(
    _ entries: [Entry],
    in categories: [Category],
    id: (Category) -> String,
    categoryID: String?,
    query: String
  ) -> [(category: Category, entries: [Entry])] {
    let matching = entries.filter { entry in
      (categoryID == nil || entry.category == categoryID) && entry.searchText.matches(query)
    }
    let byCategory = Dictionary(grouping: matching, by: \.category)
    return categories.compactMap { category in
      byCategory[id(category)].map { (category, $0) }
    }
  }

  /// The ministry whose profile an account links to, as the website's
  /// `ministrySlugsByEntityId` (SyOfficialController) picks it: one that
  /// names the account, the current one when a past one names it too.
  static func ministry<Ministry: OfficialMinistry>(of accountID: String, in ministries: [Ministry]) -> Ministry? {
    let naming = ministries.filter { $0.officialEntityId == accountID }
    return naming.last { $0.status == "current" } ?? naming.first
  }
}
