@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

struct SitesFeatureTests {
  private static let now = Date(timeIntervalSince1970: 1_800_000_000)

  /// Two sites as the build before this one saved them under "sites": the
  /// generated type's own JSON keys, nil values left out.
  private static let savedList = """
  [
    {"id": 2, "slug": "creative-memory", "name": "ذاكرة إبداعية للثورة السورية", "url": "https://creativememory.org/",
     "category": "أرشيف وجمع", "type": "أرشيف وجمع", "tags": ["أرشفة"], "sort_order": 2},
    {"id": 1, "slug": "aramlab", "name": "Syrian Startup Ecosystem Map", "description": "The first map",
     "url": "https://aramlab.info/", "category": "شركة خدمية", "type": "شركة خدمية", "tags": [], "sort_order": 1}
  ]
  """

  private static let savedSite = """
  {"id": 1, "slug": "aramlab", "name": "Syrian Startup Ecosystem Map", "url": "https://aramlab.info/",
   "category": "شركة خدمية", "tags": [], "sort_order": 1}
  """

  private func sites() throws -> [SiteEntry] {
    try JSONDecoder().decode([SiteEntry].self, from: Data(Self.savedList.utf8))
  }

  @Test
  func theListFiltersTheRealSites() throws {
    var state = SitesFeature.State()
    state.sites = try sites()
    #expect(state.categories == ["أرشيف وجمع", "شركة خدمية"])
    #expect(state.tags == ["أرشفة"])
    state.query = "aramlab"
    #expect(state.matching.map { $0.slug } == ["aramlab"])
    state.query = ""
    state.category = "أرشيف وجمع"
    #expect(state.matching.map { $0.slug } == ["creative-memory"])
    state.tag = "أرشفة"
    #expect(state.matching.map { $0.slug } == ["creative-memory"])
    state.category = "شركة خدمية"
    #expect(state.matching.isEmpty)
  }

  @MainActor
  @Test
  func theFiltersAndTheLayoutChangeAndClear() async {
    let store = TestStore(initialState: SitesFeature.State()) { SitesFeature() }
    await store.send(.categorySelected("جامعة")) { $0.category = "جامعة" }
    await store.send(.binding(.set(\.tag, "طب"))) { $0.tag = "طب" }
    await store.send(.binding(.set(\.query, "دمشق"))) { $0.query = "دمشق" }
    await store.send(.layoutToggled) { $0.showsGrid = false }
    await store.send(.clearTapped) {
      $0.query = ""
      $0.category = nil
      $0.tag = nil
    }
  }

  @MainActor
  @Test
  func aListSavedByTheLastBuildStillOpens() async {
    let saved = Data(Self.savedList.utf8)
    let store = TestStore(initialState: SitesFeature.State()) { SitesFeature() } withDependencies: {
      $0.date.now = Self.now
      $0.responseCache.load = { key in key == "sites" ? ResponseCache.Entry(data: saved, savedAt: Self.now) : nil }
      $0.apiClient.sites = { [] }
    }
    store.exhaustivity = .off
    await store.send(.task)
    await store.receive(\.loaded)
    #expect(store.state.sites.map { $0.slug } == ["aramlab", "creative-memory"])
    #expect(store.state.loading == .idle)
  }

  @MainActor
  @Test
  func aSitePageSavedByTheLastBuildStillOpens() async {
    let saved = Data(Self.savedSite.utf8)
    let store = TestStore(initialState: SiteDetailFeature.State(slug: "aramlab")) { SiteDetailFeature() } withDependencies: {
      $0.date.now = Self.now
      $0.responseCache.load = { key in key == "sites/aramlab" ? ResponseCache.Entry(data: saved, savedAt: Self.now) : nil }
      $0.apiClient.site = { _ in throw URLError(.notConnectedToInternet) }
    }
    store.exhaustivity = .off
    await store.send(.task)
    await store.receive(\.loaded)
    #expect(store.state.name == "Syrian Startup Ecosystem Map")
    #expect(store.state.site?.url == "https://aramlab.info/")
  }
}
