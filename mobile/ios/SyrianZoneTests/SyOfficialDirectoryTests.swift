@testable import SyrianZone
import Testing

/// The website's search and grouping of /syofficial. The expected values are
/// what `useDirectory` with the page's `entitySearchText` and category order
/// gives for the same entries.
struct SyOfficialDirectoryTests {
  private struct Entry: OfficialDirectoryEntry {
    let id: String
    var name = ""
    var nameAr = ""
    var description = ""
    var descriptionAr = ""
    let category: String
  }

  private static let categories = ["presidency_sovereign", "ministries", "governorates"]

  private static let entries = [
    Entry(id: "health", name: "Ministry of Health", nameAr: "وزارة الصحة", descriptionAr: "الحساب الرسمي لوزارة الصحة", category: "ministries"),
    Entry(id: "damascus", name: "Damascus Governorate", nameAr: "محافظة دمشق", category: "governorates"),
    Entry(id: "presidency", name: "Presidency", nameAr: "رئاسة الجمهورية", description: "Office of the President", category: "presidency_sovereign"),
    Entry(id: "foreign", name: "Ministry of Foreign Affairs", nameAr: "وزارة الخارجية والمغتربين", category: "ministries"),
    Entry(id: "security", name: "General Security", nameAr: "الأمن العام", category: "presidency_sovereign"),
    Entry(id: "orphan", name: "Unlisted", nameAr: "جهة بلا تصنيف", category: "retired")
  ]

  private func ids(category: String? = nil, query: String = "") -> [[String]] {
    OfficialDirectory.grouped(Self.entries, in: Self.categories, id: { $0 }, categoryID: category, query: query)
      .map { $0.entries.map(\.id) }
  }

  @Test
  func everythingIsGroupedInCategoryOrder() {
    #expect(ids() == [["presidency", "security"], ["health", "foreign"], ["damascus"]])
  }

  @Test
  func arabicSpellingsMatchEachOther() {
    #expect(ids(query: "وزاره") == [["health", "foreign"]])
    #expect(ids(query: "الامن") == [["security"]])
    #expect(ids(query: "  دمشق ") == [["damascus"]])
  }

  @Test
  func englishNamesAndDescriptionsMatch() {
    #expect(ids(query: "ministry of") == [["health", "foreign"]])
    #expect(ids(query: "PRESIDENT") == [["presidency"]])
  }

  /// The fields join in the web's order: English name before Arabic name.
  @Test
  func aQueryCanSpanTheJoinedFields() {
    #expect(ids(query: "health وزارة") == [["health"]])
  }

  /// The lists and the ministries banner move below the results only while
  /// something filters them. A query of spaces does not.
  @Test
  func onlyAQueryWithTextOrACategoryFilters() {
    #expect(!OfficialDirectory.isFiltered(query: "", categoryID: nil))
    #expect(!OfficialDirectory.isFiltered(query: "  ", categoryID: nil))
    #expect(OfficialDirectory.isFiltered(query: " وزارة ", categoryID: nil))
    #expect(OfficialDirectory.isFiltered(query: " ", categoryID: "ministries"))
  }

  private struct Ministry: OfficialMinistry {
    let slug: String
    let officialEntityId: String?
    let status: String
  }

  /// SyOfficialController's `ministrySlugsByEntityId`: a current ministry
  /// wins over a past one with the same account, else the first one wins.
  @Test
  func anAccountLinksToTheMinistryThatNamesIt() {
    let ministries = [
      Ministry(slug: "economy-2024", officialEntityId: "min-economy", status: "merged"),
      Ministry(slug: "economy", officialEntityId: "min-economy", status: "current"),
      Ministry(slug: "trade-2024", officialEntityId: "min-trade", status: "merged"),
      Ministry(slug: "trade-2025", officialEntityId: "min-trade", status: "dissolved"),
      Ministry(slug: "presidency", officialEntityId: nil, status: "current")
    ]
    #expect(OfficialDirectory.ministry(of: "min-economy", in: ministries)?.slug == "economy")
    #expect(OfficialDirectory.ministry(of: "min-trade", in: ministries)?.slug == "trade-2024")
    #expect(OfficialDirectory.ministry(of: "damascus", in: ministries) == nil)
  }

  @Test
  func theCategoryNarrowsTheSearch() {
    #expect(ids(category: "ministries", query: "الخارجيه") == [["foreign"]])
    #expect(ids(category: "governorates", query: "health").isEmpty)
    #expect(ids(category: "ministries") == [["health", "foreign"]])
  }

  @Test
  func theSummaryFallsBackToEnglish() {
    #expect(Self.entries[0].summary == "الحساب الرسمي لوزارة الصحة")
    #expect(Self.entries[2].summary == "Office of the President")
    #expect(Self.entries[1].summary == nil)
  }
}
