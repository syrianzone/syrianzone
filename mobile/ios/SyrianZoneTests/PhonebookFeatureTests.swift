@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

/// The phonebook's governorate chips open that governorate's emergency
/// numbers, as the website's chips open `/governorates/<id>#phonebook`.
@MainActor
struct PhonebookFeatureTests {
  @Test
  func aGovernorateChipOpensItsEmergencyNumbers() async {
    let store = TestStore(initialState: PhonebookFeature.State()) {
      PhonebookFeature()
    }
    await store.send(.governorateTapped(id: "aleppo", name: "حلب")) {
      $0.emergency = GovernorateEmergencyFeature.State(id: "aleppo", name: "حلب")
    }
  }

  /// The numbers come from the governorate's own record, which holds the
  /// national short codes and the governorate's numbers.
  @Test
  func theEmergencyNumbersAreTheGovernoratesRecord() async {
    let asked = LockIsolated<[String]>([])
    let store = TestStore(initialState: GovernorateEmergencyFeature.State(id: "aleppo", name: "حلب")) {
      GovernorateEmergencyFeature()
    } withDependencies: {
      $0.date = .constant(Date(timeIntervalSince1970: 1_796_000_000))
      $0.apiClient.governorate = { id in
        asked.withValue { $0.append(id) }
        throw URLError(.badServerResponse)
      }
    }
    await store.send(.task) {
      $0.loading = .loading
    }
    await store.receive(\.failed) {
      $0.loading = .failed
    }
    #expect(asked.value == ["aleppo"])
  }
}
