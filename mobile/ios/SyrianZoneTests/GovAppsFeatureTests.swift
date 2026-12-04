@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

struct GovAppsFeatureTests {
  private let civic = GovApp(
    id: "civic",
    name: "تطبيق الشؤون المدنية",
    nameEn: "Civil Affairs",
    description: "حجز المواعيد والوثائق",
    images: [],
    links: .init(android: "https://play.google.com/store/apps/details?id=x", apple: "https://apps.apple.com/app/id1"),
    hasRichGuide: true
  )
  private let anjez = GovApp(
    id: "anjez",
    name: "تطبيق أنجز",
    nameEn: "تطبيق أنجز",
    images: [],
    links: .init(official: "https://anjez.gov.sy"),
    hasRichGuide: true
  )

  @Test
  func theListFiltersTheRealAppsByTextAndPlatform() {
    var state = GovAppsFeature.State()
    state.apps = [civic, anjez]
    #expect(state.filtered.map { $0.id } == ["civic", "anjez"])
    state.query = "المواعيد"
    #expect(state.filtered.map { $0.id } == ["civic"])
    state.query = ""
    state.platforms = [.official]
    #expect(state.filtered.map { $0.id } == ["anjez"])
  }

  @MainActor
  @Test
  func chipsToggleTheirPlatformAndClearEmptiesTheSearch() async {
    let store = TestStore(initialState: GovAppsFeature.State()) { GovAppsFeature() }
    await store.send(.platformTapped(.android)) { $0.platforms = [.android] }
    await store.send(.platformTapped(.apple)) { $0.platforms = [.android, .apple] }
    await store.send(.platformTapped(.android)) { $0.platforms = [.apple] }
    await store.send(.platformTapped(nil)) { $0.platforms = [] }
    await store.send(.binding(.set(\.query, "شام"))) { $0.query = "شام" }
    await store.send(.platformTapped(.official)) { $0.platforms = [.official] }
    await store.send(.clearTapped) {
      $0.query = ""
      $0.platforms = []
    }
  }

  @MainActor
  @Test
  func theListLoadsThroughTheCache() async {
    let apps = [civic, anjez]
    let store = TestStore(initialState: GovAppsFeature.State()) { GovAppsFeature() } withDependencies: {
      $0.date.now = Date(timeIntervalSince1970: 1_800_000_000)
      $0.apiClient.govApps = { apps }
    }
    await store.send(.task) { $0.loading = .loading }
    await store.receive(\.loaded) {
      $0.loading = .idle
      $0.apps = apps
    }
  }
}
