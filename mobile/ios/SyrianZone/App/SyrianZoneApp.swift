import ComposableArchitecture
import Nuke
import SwiftUI

@main
struct SyrianZoneApp: App {
  @MainActor static let store = Store(initialState: AppFeature.State()) {
    AppFeature()
  }

  init() {
    // Images survive relaunches in Nuke's disk cache: on a slow, expensive
    // connection a portrait or icon is downloaded once.
    ImagePipeline.shared = ImagePipeline(configuration: .withDataCache)
  }

  var body: some Scene {
    WindowGroup {
      AppView(store: Self.store)
        .environment(\.layoutDirection, .rightToLeft)
        .environment(\.locale, Locale(identifier: "ar-u-nu-latn"))
    }
  }
}
