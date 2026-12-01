import ComposableArchitecture
import Nuke
import SwiftUI

@main
struct SyrianZoneApp: App {
  init() {
    // Images survive relaunches in Nuke's disk cache: on a slow, expensive
    // connection a portrait or icon is downloaded once.
    var configuration = ImagePipeline.Configuration.withDataCache(name: "zone.syrian.images", sizeLimit: 300 << 20)
    // Show what's on disk without asking the server again: portraits, icons
    // and place photos don't change under the same URL.
    configuration.dataCachePolicy = .storeAll
    ImagePipeline.shared = ImagePipeline(configuration: configuration)
  }

  var body: some Scene {
    WindowGroup {
      // The unit tests are hosted by the app. Without this they would start
      // the whole app in the test process and call the production API.
      if !isTesting {
        WindowRoot()
      }
    }
  }
}

/// One store per window: on iPad two windows of the app navigate on their
/// own, while what's stored with `@Shared` (favourites, saved items,
/// settings) stays in step across them.
private struct WindowRoot: View {
  @State private var store = Store(initialState: AppFeature.State()) {
    AppFeature()
  }

  var body: some View {
    AppView(store: store)
      .environment(\.layoutDirection, .rightToLeft)
      .environment(\.locale, Locale(identifier: "ar-u-nu-latn"))
  }
}
