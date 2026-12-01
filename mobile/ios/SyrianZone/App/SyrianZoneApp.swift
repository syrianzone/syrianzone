import ComposableArchitecture
import Nuke
import SwiftUI

@main
struct SyrianZoneApp: App {
  init() {
    // Images survive relaunches in Nuke's disk cache: on a slow, expensive
    // connection a portrait or icon is downloaded once.
    ImagePipeline.shared = ImagePipeline(configuration: .withDataCache)
  }

  var body: some Scene {
    WindowGroup {
      WindowRoot()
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
