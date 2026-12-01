import ComposableArchitecture
import SafariServices
import SwiftUI
import WebKit

/// A web page in a sheet, so links never throw people out of the app.
/// Website sections the app doesn't have natively yet open here with a title;
/// other links open in Safari's view controller (reader mode, sharing, and the
/// person's Safari settings).
@Reducer
struct WebFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.dismiss) private var dismiss

  // MARK: - Style

  enum Style: Hashable, Sendable {
    case webView
    case safariController
  }

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    let url: URL
    let title: String?
    var style: Style
    /// Safari's view controller takes its tint from UIKit, not SwiftUI.
    @Shared(.appAccent) var accent

    init(url: URL, title: String? = nil, style: Style = .safariController) {
      self.url = url
      self.title = title
      self.style = style
    }
  }

  // MARK: - Action

  enum Action {
    case dismissTapped
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { _, action in
      switch action {
      case .dismissTapped:
        .run { [dismiss] _ in await dismiss() }
      }
    }
  }
}

struct WebSheet: View {
  let store: StoreOf<WebFeature>

  var body: some View {
    switch store.style {
    case .safariController:
      SafariView(url: store.url, tint: store.accent.color)
        .ignoresSafeArea()
        // A website needs the room: a page-sized sheet on iPad, not a form.
        .presentationSizing(.page)
    case .webView:
      NavigationStack {
        WebPageContent(url: store.url)
          .presentationSizing(.page)
          .navigationTitle(store.title ?? "")
          .toolbarTitleDisplayMode(.inline)
          .toolbar {
            ToolbarItem(placement: .cancellationAction) {
              Button("إغلاق", systemImage: "xmark") { store.send(.dismissTapped) }
                .keyboardShortcut(.cancelAction)
            }
            ToolbarItem(placement: .primaryAction) {
              ShareLink(item: store.url) {
                Label("مشاركة", systemImage: "square.and.arrow.up")
              }
            }
          }
      }
    }
  }
}

/// A website page in the app's own web view. The sheet shows it with a close
/// button; on a wide screen a web-only section shows it in its sidebar tab.
struct WebPageContent: View {
  let url: URL

  /// SwiftUI's `WebView` ships with the iOS 26 SDK (Xcode 26, Swift 6.2);
  /// older toolchains and systems use the UIKit web view.
  var body: some View {
    #if compiler(>=6.2)
    if #available(iOS 26.0, *) {
      WebKit.WebView(url: url)
    } else {
      LegacyWebView(url: url)
    }
    #else
    LegacyWebView(url: url)
    #endif
  }
}

private struct SafariView: UIViewControllerRepresentable {
  let url: URL
  let tint: Color

  func makeUIViewController(context: Context) -> SFSafariViewController {
    let controller = SFSafariViewController(url: url)
    controller.preferredControlTintColor = UIColor(tint)
    return controller
  }

  func updateUIViewController(_ controller: SFSafariViewController, context: Context) {}
}

private struct LegacyWebView: UIViewRepresentable {
  let url: URL

  func makeUIView(context: Context) -> WKWebView {
    let webView = WKWebView()
    webView.load(URLRequest(url: url))
    return webView
  }

  func updateUIView(_ webView: WKWebView, context: Context) {}
}
