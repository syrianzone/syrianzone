@testable import SyrianZone
import Foundation
import Testing

/// The rules of the website's /justice page. The page has no tests of its
/// own, so the cases come from what Index.tsx does. The names are made up.
struct JusticeRulesTests {
  private struct Member: RegimeFigure {
    var name: String
    var role: String?
    var photoUrl: String?
    var detained = false
  }

  private struct Unit: RegimeGroup {
    var title: String
    var members: [Member]
  }

  private let units = [
    Unit(title: "الأمن", members: [
      Member(name: "أحمد المثال", role: "رئيس فرع"),
      Member(name: "سامر المثال", role: nil)
    ]),
    Unit(title: "الجيش", members: [Member(name: "خالد المثال", role: "قائد لواء")])
  ]

  @Test func countsUseTheWebsiteGrouping() {
    #expect(JusticeRules.count(5989) == "5,989")
    #expect(JusticeRules.count(1438) == "1,438")
    #expect(JusticeRules.count(55) == "55")
    #expect(JusticeRules.count(0) == "0")
  }

  @Test func searchReadsTheNameAndTheRole() {
    #expect(JusticeRules.matches(name: "أحمد المثال", role: nil, query: ""))
    #expect(JusticeRules.matches(name: "أحمد المثال", role: nil, query: "احمد"))
    #expect(JusticeRules.matches(name: "أحمد المثال", role: "رئيس فرع", query: "فرع"))
    #expect(!JusticeRules.matches(name: "سامر المثال", role: nil, query: "فرع"))
  }

  @Test func aQueryOfOnlySpacesOrMarksIsNoSearch() {
    for blank in ["", " ", "  ", "ـ", "\u{064E}"] {
      #expect(!JusticeRules.isSearching(blank))
      #expect(JusticeRules.matches(name: "علي مملوك", role: nil, query: blank))
    }
    #expect(JusticeRules.isSearching(" مملوك "))
  }

  @Test func noFilterKeepsEveryGroupWhole() {
    let kept = JusticeRules.groups(units, chosen: nil, query: "")
    #expect(kept.map(\.title) == ["الأمن", "الجيش"])
    #expect(kept.map(\.members.count) == [2, 1])
  }

  @Test func aChosenGroupKeepsOnlyThatGroup() {
    #expect(JusticeRules.groups(units, chosen: "الجيش", query: "").map(\.title) == ["الجيش"])
  }

  @Test func searchKeepsMatchingMembersAndDropsEmptyGroups() {
    let kept = JusticeRules.groups(units, chosen: nil, query: "سامر")
    #expect(kept.map(\.title) == ["الأمن"])
    #expect(kept.flatMap(\.members).map(\.name) == ["سامر المثال"])
    #expect(JusticeRules.groups(units, chosen: "الجيش", query: "سامر").isEmpty)
  }

  @Test func markIsExplainedOnlyWhenANameCarriesIt() {
    let root = Member(name: "الرأس", role: nil)
    #expect(!JusticeRules.anyMarked(root: root, groups: units))

    var marked = units
    marked[1].members[0].detained = true
    #expect(JusticeRules.anyMarked(root: root, groups: marked))
    #expect(JusticeRules.anyMarked(root: Member(name: "الرأس", role: nil, detained: true), groups: units))
  }
}
