import ComposableArchitecture
import SwiftUI

/// The root, and the one place every link in the app goes through
/// (`openURL`, `openSection`).
///
/// A narrow window (iPhone, a folded iPhone Duo, a slim iPad window) shows
/// three tabs: Home, every section, and Search, each with its own stack. A
/// wide one (iPad, an unfolded iPhone Duo) shows a sidebar with Home, Search
/// and every section, grouped as the website groups them; each section is its
/// own tab, with its list beside its details. When the window changes width,
/// the open section moves between the two layouts so nobody loses their place.
@Reducer
struct AppFeature: Sendable {
  enum Tab: Hashable, Sendable {
    case home
    /// Every section, as one list: narrow windows only.
    case sections
    case search
    /// One section in the sidebar: wide windows only.
    case section(String)
  }

  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient
  @Dependency(\.date.now) private var now
  @Dependency(\.openURL) private var openSystemURL
  @Dependency(\.uuid) private var uuid

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var selectedTab: Tab = .home
    var home = HomeFeature.State()
    var sections = SectionsFeature.State()
    var search = SearchFeature.State()
    /// Sections opened from the sidebar, kept while the window stays wide so
    /// each one remembers where the person was.
    var sectionTabs: IdentifiedArrayOf<SectionTab.State> = []
    /// The window is wide enough for the sidebar (regular width).
    var usesSidebar = false
    @Presents var web: WebFeature.State?

    @Shared(.siteNavigation) var navigation
    @Shared(.siteNavigationFetchedAt) var navigationFetchedAt
    @Shared(.recentSectionIDs) var recents
    @Shared(.appAppearance) var appearance
    @Shared(.appAccent) var accent

    var catalog: SectionCatalog {
      SectionCatalog(navigation: navigation)
    }

    /// Pushes a screen onto the tab the person is looking at.
    mutating func push(_ route: Route.State) {
      switch selectedTab {
      case .home: home.path.append(route)
      case .sections: sections.path.append(route)
      case .search: search.path.append(route)
      case .section(let id): sectionTabs[id: id]?.path.append(route)
      }
    }

    /// Shows a section in its sidebar tab, creating the tab the first time.
    mutating func selectSectionTab(_ section: AppSection) {
      if sectionTabs[id: section.id] == nil {
        sectionTabs.append(SectionTab.State(section: section))
      }
      web = nil
      selectedTab = .section(section.id)
      $recents.withLock { Recents.record(section.id, in: &$0) }
    }

    /// Shows a screen inside its section's sidebar tab: a section root
    /// replaces the tab's screen, a detail opens beside (or over) its list.
    mutating func show(_ route: Route.State, inSectionTab section: AppSection, detailID: UUID) {
      selectSectionTab(section)
      guard var tab = sectionTabs[id: section.id] else { return }
      if route.sectionID == section.id {
        tab.root = route
        tab.detail = nil
        tab.path = StackState()
      } else if tab.root?.showsDetailsBeside == true {
        tab.detail = RouteDetail.State(id: detailID, route: route)
        tab.path = StackState()
      } else {
        tab.path = StackState([route])
      }
      sectionTabs[id: section.id] = tab
    }

    /// Narrow → wide: a section open in the Sections tab moves to its own
    /// sidebar tab, with whatever it had pushed.
    mutating func moveToSidebar(detailID: UUID) {
      // Search keeps its stack; its first screen goes beside the results.
      if let first = search.path.first {
        search.detail = RouteDetail.State(id: detailID, route: first.abandoningInFlightWork())
        search.path = StackState(search.path.dropFirst().map { $0.abandoningInFlightWork() })
      }
      guard selectedTab == .sections else { return }
      guard
        let first = sections.path.first,
        let id = first.sectionID,
        let section = catalog.section(id)
      else {
        // The Sections tab isn't in the sidebar: the sidebar lists them.
        selectedTab = .home
        return
      }
      // Moving cancels their requests: whatever was loading starts again.
      let root = first.abandoningInFlightWork()
      var rest = sections.path.dropFirst().map { $0.abandoningInFlightWork() }
      var detail: RouteDetail.State?
      if root.showsDetailsBeside, !rest.isEmpty {
        detail = RouteDetail.State(id: detailID, route: rest.removeFirst())
      }
      sectionTabs[id: id] = SectionTab.State(
        id: id,
        title: section.title,
        root: root,
        webURL: section.webURL,
        detail: detail,
        path: StackState(rest)
      )
      sections.path = StackState()
      selectedTab = .section(id)
    }

    /// Wide → narrow: the section open in the sidebar moves onto the
    /// Sections tab's stack (a website section into the web sheet).
    mutating func moveToTabBar() {
      // Search's chosen result goes back onto its stack.
      if let detail = search.detail {
        search.path = StackState(([detail.route] + Array(search.path)).map { $0.abandoningInFlightWork() })
        search.detail = nil
      }
      guard case .section(let id) = selectedTab, let tab = sectionTabs[id: id] else { return }
      sectionTabs.remove(id: id)
      selectedTab = .sections
      if tab.root != nil {
        sections.path = StackState(tab.stack.map { $0.abandoningInFlightWork() })
      } else if let url = tab.webPageURL ?? tab.webURL {
        // The page the person reached, not the section's first page.
        sections.path = StackState()
        web = WebFeature.State(url: url, title: tab.title, style: .webView)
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
    case sectionTabs(IdentifiedActionOf<SectionTab>)
    case web(PresentationAction<WebFeature.Action>)
    /// A section chosen anywhere in the app (a Home tile, a row in a list of
    /// sections): its sidebar tab on a wide window, pushed on a narrow one.
    case openSection(String)
    /// The window's horizontal size class changed (rotation, Stage Manager,
    /// Split View, folding or unfolding an iPhone Duo).
    case widthChanged(usesSidebar: Bool)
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
      case .binding(\.selectedTab):
        // Picked in the sidebar: make sure the section's tab exists.
        if case .section(let id) = state.selectedTab, let section = state.catalog.section(id) {
          state.selectSectionTab(section)
        }
        return .none

      case .home(.searchTapped):
        // The entry on Home opens a search field ready to type, as the
        // website's palette does, not the screen a past result pushed.
        state.selectedTab = .search
        state.search.path = StackState()
        state.search.detail = nil
        state.search.isSearching = true
        return .none

      case .binding, .home, .sections, .search, .sectionTabs, .web:
        return .none

      case .openSection(let id):
        guard let section = state.catalog.section(id) else { return .none }
        if state.usesSidebar {
          state.selectSectionTab(section)
          return .none
        }
        state.$recents.withLock { Recents.record(id, in: &$0) }
        if let route = section.route {
          state.web = nil
          state.push(route)
        } else if let url = section.webURL {
          state.web = WebFeature.State(url: url, title: section.title, style: .webView)
        }
        return .none

      case .widthChanged(let usesSidebar):
        guard usesSidebar != state.usesSidebar else { return .none }
        state.usesSidebar = usesSidebar
        if usesSidebar {
          state.moveToSidebar(detailID: uuid())
        } else {
          state.moveToTabBar()
        }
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
        // Land somewhere predictable, whatever tab or search was open before:
        // on a wide window the linked screen's section, with the screen in
        // it; otherwise Home with the screen on top.
        guard let route = Route.State(url: url) else { return open(url, in: &state) }
        state.web = nil
        if
          state.usesSidebar,
          let id = route.sectionID ?? route.parentSectionID,
          let section = state.catalog.section(id) {
          state.show(route, inSectionTab: section, detailID: uuid())
          return .none
        }
        state.selectedTab = .home
        state.home.path = StackState([route])
        if let id = route.sectionID {
          state.$recents.withLock { Recents.record(id, in: &$0) }
        }
        return .none
      }
    }
    .forEach(\.sectionTabs, action: \.sectionTabs) { SectionTab() }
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
      // On a wide window a section's own page is its sidebar tab; a detail
      // pushes where the person is, as on iPhone.
      if state.usesSidebar, let id = route.sectionID, let section = state.catalog.section(id) {
        state.show(route, inSectionTab: section, detailID: uuid())
        return .none
      }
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

    // A website section the app doesn't have natively opens with its title,
    // in its sidebar tab on a wide window.
    let section = state.catalog.sections.first { $0.webURL == url }
    if let section, state.usesSidebar {
      state.selectSectionTab(section)
      return .none
    }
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
  @Environment(\.horizontalSizeClass) private var horizontalSizeClass
  /// Which sections someone dragged into the iPad tab bar, or hid.
  @AppStorage("tabCustomization") private var customization: TabViewCustomization

  var body: some View {
    TabView(selection: $store.selectedTab) {
      Tab("الرئيسية", systemImage: "house.fill", value: AppFeature.Tab.home) {
        HomeView(store: store.scope(state: \.home, action: \.home))
      }
      .customizationID("home")

      Tab("الأقسام", systemImage: "square.grid.2x2.fill", value: AppFeature.Tab.sections) {
        SectionsView(store: store.scope(state: \.sections, action: \.sections))
      }
      .customizationID("sections")
      // Narrow windows only: the sidebar lists every section itself.
      .hidden(store.usesSidebar)

      Tab("البحث", systemImage: "magnifyingglass", value: AppFeature.Tab.search, role: .search) {
        SearchView(store: store.scope(state: \.search, action: \.search))
      }
      .customizationID("search")

      ForEach(store.catalog.groups) { group in
        TabSection(group.title) {
          ForEach(group.sections) { section in
            Tab(value: AppFeature.Tab.section(section.id)) {
              sectionTab(section)
            } label: {
              // The website's own icon, in its colours.
              Label {
                Text(section.title)
              } icon: {
                if let asset = section.iconAsset {
                  Image(asset).renderingMode(.original)
                } else {
                  Image(systemName: section.systemImage)
                }
              }
            }
            .customizationID("section.\(section.id)")
          }
        }
        .customizationID("group.\(group.id)")
        // Sidebar only (narrow windows reach sections through the Sections
        // tab), and out of the iPad tab bar until someone drags one in.
        .defaultVisibility(.hidden, for: .tabBar)
        .hidden(!store.usesSidebar)
      }
    }
    .tabViewStyle(.sidebarAdaptable)
    .tabViewCustomization($customization)
    // Offline, every screen says it's showing what the device saved.
    .safeAreaInset(edge: .top, spacing: 0) { OfflineBar() }
    .sheet(item: $store.scope(state: \.web, action: \.web)) { store in
      WebSheet(store: store)
    }
    .onChange(of: horizontalSizeClass, initial: true) {
      store.send(.widthChanged(usesSidebar: horizontalSizeClass == .regular))
    }
    // Every section link and Home tile lands here: a sidebar tab on a wide
    // window, a push on a narrow one.
    .environment(\.openSection, OpenSectionAction { id in store.send(.openSection(id)) })
    .environment(\.usesSidebar, store.usesSidebar)
    // Every `Link` and `openURL` in the app lands here instead of Safari.
    .environment(\.openWebPage, OpenWebPageAction { url in store.send(.openWebPage(url)) })
    .environment(\.openURL, OpenURLAction { url in
      store.send(.openURL(url))
      return .handled
    })
    .onOpenURL { store.send(.deepLink($0)) }
    #if DEBUG
    // scripts/screenshots.sh opens a screen at launch with `-link <app link>`:
    // `simctl openurl` asks the person before it opens the app.
    .task {
      guard let text = UserDefaults.standard.string(forKey: "link") else { return }
      // The script can't tell from a picture which screen opened: Home and
      // the website are pictures too. So the app stops, and the run fails,
      // unless the link's screen is now the one on Home. On a wide window
      // the screen is in its section's tab, which this does not check.
      guard let link = URL(string: text), let route = Route.State(url: link) else {
        preconditionFailure("-link \(text) has no native screen")
      }
      store.send(.deepLink(link))
      precondition(store.usesSidebar || store.home.path.last == route, "-link \(text) did not open its screen")
    }
    #endif
    .modifier(SpotlightSync { store.send(.deepLink($0)) })
    .task { await store.send(.task).finish() }
    // Outermost, so the web sheet and every other sheet follow them too.
    .tint(store.accent.color)
    .appAppearance(store.appearance)
  }

  @ViewBuilder
  private func sectionTab(_ section: AppSection) -> some View {
    if let store = store.scope(state: \.sectionTabs[id: section.id], action: \.sectionTabs[id: section.id]) {
      SectionTabView(store: store)
    }
  }
}

/// Opens a section through the root (`AppFeature.openSection`).
struct OpenSectionAction: Sendable {
  let handler: @MainActor @Sendable (String) -> Void

  @MainActor
  func callAsFunction(_ id: String) {
    handler(id)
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
  @Entry var openSection = OpenSectionAction { _ in }
  /// The window shows the sidebar: a section opens in its sidebar tab
  /// rather than being pushed where the link is.
  @Entry var usesSidebar = false
}
