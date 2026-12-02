import ComposableArchitecture
import SwiftUI

/// Home: the person's pinned sections, what they opened last, and the items
/// they saved. Everything someone checks often is one tap from launch.
@Reducer
struct HomeFeature: Sendable {
  // MARK: - Destination

  @Reducer
  enum Destination {
    case editFavorites(EditFavoritesFeature)
    case settings(SettingsFeature)
  }

  // MARK: - Dependencies

  @Dependency(\.announcementClient) private var announcementClient
  @Dependency(\.continuousClock) private var clock

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var path = StackState<Route.State>()
    @Presents var destination: Destination.State?
    /// The website's popup as last fetched; nil before the first answer.
    var announcement: SiteAnnouncement?
    @Shared(.dismissedNotices) var dismissedNotices

    @Shared(.siteNavigation) var navigation
    @Shared(.favoriteSectionIDs) var favoriteIDs
    @Shared(.recentSectionIDs) var recents
    @Shared(.savedItems) var savedItems

    var catalog: SectionCatalog {
      SectionCatalog(navigation: navigation)
    }

    var favorites: [AppSection] {
      let catalog = catalog
      return (favoriteIDs ?? catalog.defaultFavoriteIDs).compactMap(catalog.section)
    }

    /// The announcement, while it is on and this version isn't closed.
    var shownAnnouncement: SiteAnnouncement? {
      guard
        let announcement,
        AnnouncementRule.isShown(enabled: announcement.enabled, version: announcement.version, dismissed: dismissedNotices)
      else { return nil }
      return announcement
    }

    /// Recently opened sections that aren't already pinned.
    var recentSections: [AppSection] {
      let catalog = catalog
      let pinned = Set(favoriteIDs ?? catalog.defaultFavoriteIDs)
      return recents.filter { !pinned.contains($0) }.compactMap(catalog.section)
    }
  }

  // MARK: - Action

  enum Action {
    case path(StackActionOf<Route>)
    case destination(PresentationAction<Destination.Action>)
    case task
    /// The app came back to the front.
    case becameActive
    case announcementLoaded(SiteAnnouncement)
    case editFavoritesTapped
    case settingsTapped
    case removeFavorite(String)
    case removeSavedItems(IndexSet)
  }

  // MARK: - Logic

  private enum CancelID { case announcement, announcementNow }

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        // Asked again once the saved copy is ten minutes old: an admin who
        // turns the popup off or corrects its link must reach the app about
        // as fast as the website, which takes five. Home can stay on screen
        // for hours, so it asks again every ten minutes while it is there.
        // The saved copy still shows at once, so the notice is there offline.
        return .run { [announcementClient, clock] send in
          while true {
            await Self.loadAnnouncement(announcementClient, send: send)
            try await clock.sleep(for: .seconds(CachePolicy.live.maxAge))
          }
        }
        .cancellable(id: CancelID.announcement, cancelInFlight: true)

      case .becameActive:
        // Back from the background, the notice on screen can be hours old.
        // The cache's age check spares the request when it is not.
        return .run { [announcementClient] send in
          await Self.loadAnnouncement(announcementClient, send: send)
        }
        .cancellable(id: CancelID.announcementNow, cancelInFlight: true)

      case .announcementLoaded(let announcement):
        state.announcement = announcement
        return .none

      case .path(.push(_, let route)):
        state.$recents.recordSection(of: route)
        return .none

      case .destination(.presented(.settings(.pageTapped(let route)))):
        state.destination = nil
        state.path.append(route)
        return .none

      case .path, .destination:
        return .none

      case .editFavoritesTapped:
        state.destination = .editFavorites(EditFavoritesFeature.State())
        return .none

      case .settingsTapped:
        state.destination = .settings(SettingsFeature.State())
        return .none

      case .removeFavorite(let id):
        let current = state.favorites.map(\.id)
        state.$favoriteIDs.withLock { $0 = current.filter { $0 != id } }
        return .none

      case .removeSavedItems(let offsets):
        state.$savedItems.withLock { $0.remove(atOffsets: offsets) }
        return .none
      }
    }
    .forEach(\.path, action: \.path)
    .ifLet(\.$destination, action: \.destination)
  }
}

extension HomeFeature {
  /// The saved announcement, then the server's when the saved one is due.
  fileprivate static func loadAnnouncement(_ client: AnnouncementClient, send: Send<Action>) async {
    do {
      for try await announcement in CachedLoad.values("announcement", policy: .live, fetch: client.current) {
        await send(.announcementLoaded(announcement))
      }
    } catch {
      // Without an answer Home shows no announcement: nothing to report.
    }
  }
}

extension HomeFeature.Destination.State: Equatable {}

struct HomeView: View {
  @Bindable var store: StoreOf<HomeFeature>
  @Environment(\.openSection) private var openSection
  @Environment(\.scenePhase) private var scenePhase

  private let columns = [GridItem(.adaptive(minimum: 84, maximum: 120), spacing: 12)]

  var body: some View {
    NavigationStack(path: $store.scope(state: \.path, action: \.path)) {
      List {
        if let announcement = store.shownAnnouncement {
          Section {
            AnnouncementNotice(announcement: announcement)
              .listRowInsets(EdgeInsets())
              .listRowBackground(Color.clear)
          }
        }
        favoritesSection
        if !store.recentSections.isEmpty {
          Section("آخر ما زرت") {
            ForEach(store.recentSections) { section in
              SectionLink(section: section) { SectionRow(section: section) }
            }
          }
        }
        if !store.savedItems.isEmpty {
          Section("المحفوظات") {
            ForEach(store.savedItems) { item in
              SavedItemRow(item: item)
            }
            .onDelete { store.send(.removeSavedItems($0)) }
          }
        }
      }
      .readableWidth()
      .task { await store.send(.task).finish() }
      .onChange(of: scenePhase) { _, phase in
        if phase == .active {
          store.send(.becameActive)
        }
      }
      .navigationTitle("المساحة السورية")
      .toolbar {
        ToolbarItem(placement: .primaryAction) {
          Button("تعديل المفضلة", systemImage: "slider.horizontal.3") {
            store.send(.editFavoritesTapped)
          }
        }
        ToolbarItem(placement: .primaryAction) {
          Button("الإعدادات", systemImage: "gearshape") {
            store.send(.settingsTapped)
          }
          .keyboardShortcut(",", modifiers: .command)
        }
      }
      .sheet(item: $store.scope(state: \.destination?.editFavorites, action: \.destination.editFavorites)) { store in
        EditFavoritesView(store: store)
      }
      .sheet(item: $store.scope(state: \.destination?.settings, action: \.destination.settings)) { store in
        SettingsView(store: store)
      }
    } destination: { store in
      RouteView(store: store)
    }
  }

  private var favoritesSection: some View {
    Section {
      if store.favorites.isEmpty {
        Text("ثبّت الأقسام التي تستخدمها كثيراً بزر النجمة ☆ لتظهر هنا.")
          .font(.subheadline)
          .foregroundStyle(.secondary)
      } else {
        LazyVGrid(columns: columns, spacing: 16) {
          ForEach(store.favorites) { section in
            Button {
              openSection(section.id)
            } label: {
              SectionTile(section: section)
            }
            .buttonStyle(.plain)
            .hoverEffect(.highlight)
            .contextMenu {
              Button("إزالة من المفضلة", systemImage: "star.slash", role: .destructive) {
                store.send(.removeFavorite(section.id))
              }
            }
          }
        }
        .padding(.vertical, 8)
      }
    } header: {
      Text("المفضلة")
    }
  }
}

private struct SavedItemRow: View {
  let item: SavedItem

  var body: some View {
    if let route = item.route {
      NavigationLink(state: route) { label }
    } else if case .phone(let entry) = item.kind, let url = entry.callURL {
      Link(destination: url) { label }
        .foregroundStyle(.primary)
        .accessibilityHint(entry.isWhatsapp ? "مراسلة عبر واتساب" : "اتصال")
    }
  }

  private var label: some View {
    Label {
      VStack(alignment: .leading, spacing: 2) {
        Text(item.title)
        if case .phone(let entry) = item.kind {
          Text(entry.number)
            .font(.caption.monospacedDigit())
            .foregroundStyle(.secondary)
            .environment(\.layoutDirection, .leftToRight)
        } else if let subtitle = item.subtitle {
          Text(subtitle).font(.caption).foregroundStyle(.secondary)
        }
      }
    } icon: {
      Image(systemName: item.systemImage).foregroundStyle(.tint)
    }
  }
}

// MARK: - Edit favorites

/// Reorder, remove and add pinned sections.
@Reducer
struct EditFavoritesFeature: Sendable {
  @Dependency(\.dismiss) private var dismiss

  @ObservableState
  struct State: Equatable {
    @Shared(.siteNavigation) var navigation
    @Shared(.favoriteSectionIDs) var favoriteIDs

    var catalog: SectionCatalog {
      SectionCatalog(navigation: navigation)
    }

    var ids: [String] {
      favoriteIDs ?? catalog.defaultFavoriteIDs
    }

    var favorites: [AppSection] {
      ids.compactMap(catalog.section)
    }

    var others: [SectionCatalog.Group] {
      let pinned = Set(ids)
      return catalog.groups.compactMap { group in
        let sections = group.sections.filter { !pinned.contains($0.id) }
        return sections.isEmpty ? nil : .init(id: group.id, title: group.title, sections: sections)
      }
    }
  }

  enum Action {
    case move(IndexSet, Int)
    case delete(IndexSet)
    case add(String)
    case doneTapped
  }

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .move(let offsets, let destination):
        var ids = state.favorites.map(\.id)
        ids.move(fromOffsets: offsets, toOffset: destination)
        state.$favoriteIDs.withLock { $0 = ids }
        return .none

      case .delete(let offsets):
        var ids = state.favorites.map(\.id)
        ids.remove(atOffsets: offsets)
        state.$favoriteIDs.withLock { $0 = ids }
        return .none

      case .add(let id):
        let ids = state.favorites.map(\.id) + [id]
        state.$favoriteIDs.withLock { $0 = ids }
        return .none

      case .doneTapped:
        return .run { [dismiss] _ in await dismiss() }
      }
    }
  }
}

struct EditFavoritesView: View {
  let store: StoreOf<EditFavoritesFeature>

  var body: some View {
    NavigationStack {
      List {
        Section {
          ForEach(store.favorites) { section in
            SectionRow(section: section)
          }
          .onMove { store.send(.move($0, $1)) }
          .onDelete { store.send(.delete($0)) }
        } header: {
          Text("المفضلة")
        } footer: {
          Text("اسحب لإعادة الترتيب.")
        }

        ForEach(store.others) { group in
          Section(group.title) {
            ForEach(group.sections) { section in
              Button {
                store.send(.add(section.id))
              } label: {
                HStack {
                  SectionRow(section: section)
                  Spacer()
                  Image(systemName: "plus.circle.fill").foregroundStyle(.green)
                }
              }
              .foregroundStyle(.primary)
              .accessibilityLabel("أضف \(section.title) إلى المفضلة")
            }
          }
        }
      }
      .environment(\.editMode, .constant(.active))
      .navigationTitle("تعديل المفضلة")
      .toolbarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .confirmationAction) {
          Button("تم") { store.send(.doneTapped) }
            .keyboardShortcut(.defaultAction)
        }
      }
    }
  }
}
