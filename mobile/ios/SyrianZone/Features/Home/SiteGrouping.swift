import Foundation

/// Where the website puts a section on its home and in its menus
/// (`groupSiteLinks` in `resources/js/Lib/siteLinks.ts`): in its own group,
/// in `external` when it is an outside project with no group, and otherwise
/// in a last group, أدوات أخرى. A group that the navigation does not list
/// counts as no group.
enum SiteGrouping {
  static let otherID = "other"
  static let otherTitle = "أدوات أخرى"

  static func groupID(group: String?, isInternal: Bool, known: Set<String>) -> String {
    let id = group ?? (isInternal ? nil : "external")
    return id.flatMap { known.contains($0) ? $0 : nil } ?? otherID
  }
}
