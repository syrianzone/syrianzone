@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

/// The assembly's screens: the list's filters, a member's link, the archive's
/// lists, a page moved mid-load, and a member saved by an earlier build.
@MainActor
struct HouseFeatureTests {

  @Test
  func legendTapsCombineAcrossGroupingsAndASecondTapClears() async {
    let store = TestStore(initialState: HouseFeature.State()) { HouseFeature() }
    await store.send(.legendTapped("تعيين")) { $0.filters = [.selection: "تعيين"] }
    await store.send(.binding(.set(\.dimension, .gender))) { $0.dimension = .gender }
    await store.send(.legendTapped("F")) { $0.filters = [.selection: "تعيين", .gender: "F"] }
    await store.send(.legendTapped("F")) { $0.filters = [.selection: "تعيين"] }
    await store.send(.filterChanged(.governorate, "حلب")) { $0.filters = [.selection: "تعيين", .governorate: "حلب"] }
    await store.send(.binding(.set(\.status, "resigned"))) { $0.status = "resigned" }
    await store.send(.binding(.set(\.query, "أحمد"))) { $0.query = "أحمد" }
    await store.send(.clearTapped) {
      $0.filters = [:]
      $0.query = ""
      $0.status = "active"
    }
  }
}
