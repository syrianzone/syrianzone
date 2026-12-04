@testable import SyrianZone
import Foundation
import Testing

/// The website's grouping rule (`groupSiteLinks`). Before it, a section with
/// no group, or with a group the navigation does not list, was not in the
/// app at all.
struct SiteGroupingTests {
  static let known: Set<String> = ["daily", "maps", "external"]

  @Test
  func aSectionStaysInItsOwnGroup() {
    #expect(SiteGrouping.groupID(group: "daily", isInternal: true, known: Self.known) == "daily")
    #expect(SiteGrouping.groupID(group: "maps", isInternal: false, known: Self.known) == "maps")
  }

  @Test
  func anOutsideProjectWithNoGroupGoesToExternal() {
    #expect(SiteGrouping.groupID(group: nil, isInternal: false, known: Self.known) == "external")
    #expect(SiteGrouping.groupID(group: nil, isInternal: false, known: ["daily"]) == SiteGrouping.otherID)
  }

  @Test
  func everythingElseGoesToTheLastGroup() {
    #expect(SiteGrouping.groupID(group: nil, isInternal: true, known: Self.known) == SiteGrouping.otherID)
    // A named group wins over the external fallback, even when it is unknown.
    #expect(SiteGrouping.groupID(group: "games", isInternal: false, known: Self.known) == SiteGrouping.otherID)
    #expect(SiteGrouping.groupID(group: "", isInternal: true, known: Self.known) == SiteGrouping.otherID)
  }
}
