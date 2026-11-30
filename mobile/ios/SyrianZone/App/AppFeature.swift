import ComposableArchitecture
import SwiftUI

/// The root: three tabs, each with its own navigation stack, and the one
/// place every link in the app goes through (`openURL`).
@Reducer
struct AppFeature: Sendable {
  enum Tab: Hashable, Sendable {
    case home
    case sections
    case search
  }

  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient
  @Dependency(\.date.now) private var now
  @Dependency(\.openURL) private var openSystemURL

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var selectedTab: Tab = .home
    var home = HomeFeature.State()
    var sections = SectionsFeature.State()
    var search = SearchFeature.State()
    @Presents var web: WebFeature.State?

    @Shared(.siteNavigation) var navigation
    @Shared(.siteNavigationFetchedAt) var navigationFetchedAt
    @Shared(.recentSectionIDs) var recents

    /// Pushes a screen onto the tab the person is looking at.
    mutating func push(_ route: Route.State) {
      switch selectedTab {
      case .home: home.path.append(route)
      case .sections: sections.path.append(route)
      case .search: search.path.append(route)
      }
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case navigationLoaded(SiteNavigation)
    case openURL(URL)
    /// A website page in the web sheet, even when the app has a native screen
    /// for its path (a page's map, which the native screen doesn't draw).
    case openWebPage(URL)
    /// A link from outside the app (`syrianzone://…`, another app, a widget).
    case deepLink(URL)
    case home(HomeFeature.Action)
    case sections(SectionsFeature.Action)
    case search(SearchFeature.Action)
    case web(PresentationAction<WebFeature.Action>)
  }

  // MARK: - Logic

  /// The site navigation changes rarely; refetching it daily keeps the
  /// catalogue fresh without spending data on every launch.
  static let navigationMaxAge: TimeInterval = 24 * 60 * 60

  var body: some ReducerOf<Self> {
    BindingReducer()
    Scope(state: \.home, action: \.home) { HomeFeature() }
    Scope(state: \.sections, action: \.sections) { SectionsFeature() }
    Scope(state: \.search, action: \.search) { SearchFeature() }
    Reduce<State, Action> { state, action in
      switch action {
      case .binding, .home, .sections, .search, .web:
        return .none

      case .task:
        guard now.timeIntervalSince1970 - state.navigationFetchedAt > Self.navigationMaxAge else { return .none }
        return .run { [apiClient] send in
          try await send(.navigationLoaded(apiClient.navigation()))
        } catch: { _, _ in
          // Keep the stored (or bundled) navigation; try again next launch.
        }

      case .navigationLoaded(let navigation):
        state.$navigation.withLock { $0 = navigation }
        state.$navigationFetchedAt.withLock { $0 = now.timeIntervalSince1970 }
        return .none

      case .openURL(let url):
        return open(url, in: &state)

      case .openWebPage(let url):
        state.web = WebFeature.State(url: url, style: .webView)
        return .none

      case .deepLink(let url):
        // Land somewhere predictable: Home, with the linked screen on top of
        // it, whatever tab or search was open before.
        guard let route = Route.State(url: url) else { return open(url, in: &state) }
        state.web = nil
        state.selectedTab = .home
        state.home.path = StackState([route])
        if let id = route.sectionID {
          state.$recents.withLock { Recents.record(id, in: &$0) }
        }
        return .none
      }
    }
    .ifLet(\.$web, action: \.web) { WebFeature() }
  }

  /// Native screen if the app has one, the system for calls, messages and
  /// store links, and the in-app web sheet for everything else.
  private func open(_ url: URL, in state: inout State) -> Effect<Action> {
    // An app link without a native screen is the same page on the website.
    if url.scheme == "syrianzone", Route.State(url: url) == nil, let page = Site.url(appLink: url) {
      return open(page, in: &state)
    }
    if let route = Route.State(url: url) {
      state.web = nil
      state.push(route)
      if let id = route.sectionID {
        state.$recents.withLock { Recents.record(id, in: &$0) }
      }
      return .none
    }

    guard
      let scheme = url.scheme?.lowercased(),
      scheme == "http" || scheme == "https",
      !Self.systemHosts.contains(url.host()?.lowercased() ?? "")
    else {
      return .run { [openSystemURL] _ in _ = await openSystemURL(url) }
    }

    // A website section the app doesn't have natively opens with its title.
    let section = SectionCatalog(navigation: state.navigation).sections.first { $0.webURL == url }
    if let section {
      state.$recents.withLock { Recents.record(section.id, in: &$0) }
    }
    state.web = WebFeature.State(
      url: url,
      title: section?.title,
      style: section.map { _ in .webView } ?? .safariController
    )
    return .none
  }

  /// Links the system handles better than a web page: stores and WhatsApp.
  private static let systemHosts: Set<String> = [
    "apps.apple.com",
    "itunes.apple.com",
    "play.google.com",
    "wa.me",
    "api.whatsapp.com"
  ]
}

struct AppView: View {
  @Bindable var store: StoreOf<AppFeature>

  var body: some View {
    TabView(selection: $store.selectedTab) {
      Tab("الرئيسية", systemImage: "house.fill", value: AppFeature.Tab.home) {
        HomeView(store: store.scope(state: \.home, action: \.home))
      }
      Tab("الأقسام", systemImage: "square.grid.2x2.fill", value: AppFeature.Tab.sections) {
        SectionsView(store: store.scope(state: \.sections, action: \.sections))
      }
      Tab("البحث", systemImage: "magnifyingglass", value: AppFeature.Tab.search, role: .search) {
        SearchView(store: store.scope(state: \.search, action: \.search))
      }
    }
    .tabViewStyle(.sidebarAdaptable)
    .sheet(item: $store.scope(state: \.web, action: \.web)) { store in
      WebSheet(store: store)
    }
    // Every `Link` and `openURL` in the app lands here instead of Safari.
    .environment(\.openWebPage, OpenWebPageAction { url in store.send(.openWebPage(url)) })
    .environment(\.openURL, OpenURLAction { url in
      store.send(.openURL(url))
      return .handled
    })
    .onOpenURL { store.send(.deepLink($0)) }
    .task { await store.send(.task).finish() }
  }
}

/// Opens a website page in the in-app web sheet, skipping native routing.
struct OpenWebPageAction: Sendable {
  let handler: @MainActor @Sendable (URL) -> Void

  @MainActor
  func callAsFunction(_ url: URL) {
    handler(url)
  }
}

extension EnvironmentValues {
  @Entry var openWebPage = OpenWebPageAction { _ in }
}
