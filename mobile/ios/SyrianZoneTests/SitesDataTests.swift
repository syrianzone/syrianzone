@testable import SyrianZone
import Foundation
import Testing

/// The website's rules for the Syrian websites directory. The search and
/// filter cases are the website's `useDirectory.test.ts` rows, with the
/// type and tag facets the sites page gives it.
struct SitesDataTests {
  private struct Row {
    let id: String
    let name: String
    var url = "https://example.sy"
    let type: String?
    var tags: [String] = []
  }

  private let rows = [
    Row(id: "a", name: "أحمد", type: "مدونة شخصية", tags: ["برمجة"]),
    Row(id: "b", name: "احمد", url: "https://ahmad.sy", type: "مدونة شخصية"),
    Row(id: "c", name: "مؤسسة", type: "منظمة غير حكومية", tags: ["إغاثة", "برمجة"]),
    Row(id: "d", name: "زميل", type: nil)
  ]

  private func ids(query: String = "", type: String? = nil, tag: String? = nil) -> [String] {
    let filter = SiteFilter(query: query, type: type, tag: tag)
    return rows.filter { row in
      filter.admits(text: SiteRules.searchText(name: row.name, description: nil, url: row.url, tags: row.tags), type: row.type, tags: row.tags)
    }
    .map(\.id)
  }

  @Test
  func theSearchFoldsArabicSpellingAndReadsTheLinkAndTags() {
    #expect(ids(query: "أحمد") == ["a", "b"])
    #expect(ids(query: "احمد") == ["a", "b"])
    #expect(ids(query: "مؤسسة") == ["c"])
    #expect(ids(query: "ahmad.sy") == ["b"])
    #expect(ids(query: "اغاثة") == ["c"])
  }

  @Test
  func theTypeAndTheTagAreAndedWithTheQuery() {
    #expect(ids(type: "مدونة شخصية") == ["a", "b"])
    #expect(ids(tag: "برمجة") == ["a", "c"])
    #expect(ids(type: "مدونة شخصية", tag: "برمجة") == ["a"])
    #expect(ids(query: "زميل", type: "مدونة شخصية") == [])
  }

  @Test
  func typesGoByTheWebsitesNames() {
    #expect(SiteRules.typeName("مدونة شخصية") == "المدونات الشخصية")
    #expect(SiteRules.typeName("شركة خدمية") == "المواقع التعريفية")
    #expect(SiteRules.typeName("مبادرة مجتمعية") == "المواقع التعريفية")
    #expect(SiteRules.typeName("مجلة ثقافية") == "المدونات والمواقع الإخبارية")
    #expect(SiteRules.typeName("موقع إخباري") == "المدونات والمواقع الإخبارية")
    #expect(SiteRules.typeName("جامعة") == "جامعة")
  }

  @Test
  func theFiltersOfferEachTypeAndTagOnceInOrder() {
    #expect(SiteRules.types([nil, "جامعة", "", "أرشيف وجمع", "جامعة"]) == ["أرشيف وجمع", "جامعة"])
    #expect(SiteRules.tags([" طب ", "طب", "", "برمجة"]) == ["برمجة", "طب"])
  }

  @Test
  func theCountReadsAsTheWebsiteWritesIt() {
    let counts = [1, 2, 3, 10, 11, 100, 102, 103, 256].map(SiteRules.total)
    #expect(counts == ["موقع واحد", "موقعين", "3 مواقع", "10 مواقع", "11 موقعاً", "100 موقع", "102 موقع", "103 مواقع", "256 موقعاً"])
  }

  @Test
  func onlyHttpAndHttpsLinksOpen() {
    #expect(SiteRules.safeURL("https://aramlab.info/")?.absoluteString == "https://aramlab.info/")
    #expect(SiteRules.safeURL("HTTP://example.sy") != nil)
    #expect(SiteRules.safeURL(" https://example.sy ")?.absoluteString == "https://example.sy")
    #expect(SiteRules.safeURL("javascript:alert(1)") == nil)
    #expect(SiteRules.safeURL("ftp://example.sy") == nil)
    #expect(SiteRules.safeURL("aramlab.info") == nil)
    #expect(SiteRules.safeURL("") == nil)
    #expect(SiteRules.safeURL(nil) == nil)
  }

  @Test
  func theIconIsTheSitesOwnElseItsFavicon() {
    let own = SiteRules.iconURL(iconUrl: "https://cdn.example.sy/icon.png", url: "https://example.sy")
    #expect(own?.absoluteString == "https://cdn.example.sy/icon.png")
    let favicon = SiteRules.iconURL(iconUrl: "javascript:alert(1)", url: "https://www.aramlab.info/")
    #expect(favicon?.absoluteString == "https://www.google.com/s2/favicons?domain=www.aramlab.info&sz=64")
    #expect(SiteRules.iconURL(iconUrl: nil, url: "not a link") == nil)
  }
}
