@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

/// The directory screen's load.
@MainActor
struct SyOfficialFeatureTests {
  /// An empty answer, for example before the server seeds its datasets, is
  /// a failure with a retry. It is not saved, so it cannot hide the
  /// directory for a day.
  @Test
  func anEmptyDirectoryIsNotKeptAndARetryAsksAgain() async {
    let health = OfficialAccount(
      id: "min-health",
      name: "Ministry of Health",
      nameAr: "وزارة الصحة",
      description: "",
      descriptionAr: "",
      category: "ministries",
      socials: .init()
    )
    let directory = LockIsolated(OfficialAccounts(categories: [], entities: []))
    let saved = LockIsolated(0)
    let store = TestStore(initialState: SyOfficialFeature.State()) {
      SyOfficialFeature()
    } withDependencies: {
      $0.date = .constant(Date(timeIntervalSince1970: 1_796_000_000))
      $0.apiClient.officialAccounts = { directory.value }
      $0.responseCache.save = { _, _, _ in saved.withValue { $0 += 1 } }
    }
    store.exhaustivity = .off

    await store.send(.task)
    await store.receive(\.failed)
    #expect(store.state.loading == .failed)
    #expect(saved.value == 0)

    directory.setValue(OfficialAccounts(categories: [], entities: [health]))
    await store.send(.retryTapped)
    await store.receive(\.loaded)
    #expect(store.state.accounts?.entities == [health])
    #expect(saved.value == 1)
  }
}
