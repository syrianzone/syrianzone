import ComposableArchitecture
import SwiftUI

/// التطبيقات الحكومية: official government apps and where to get them safely.
@Reducer
struct GovAppsFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var apps: [GovApp] = []
    var loading: LoadingState = .idle
    var query = ""
    var platforms: Set<GovAppPlatform> = []

    var filtered: [GovApp] {
      GovAppRules.results(apps, query: query, platforms: platforms, text: \.searchText) { $0.platformLinks.map(\.platform) }
    }
  }

  static let cacheKey = "govapps"

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case retryTapped
    /// A platform chip toggles that platform; "الكل" (nil) clears them.
    case platformTapped(GovAppPlatform?)
    case clearTapped
    case loaded([GovApp])
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding:
        return .none

      case .task:
        guard state.apps.isEmpty, state.loading != .loading else { return .none }
        return load(&state, force: false)

      case .retryTapped:
        return load(&state, force: true)

      case .platformTapped(let platform):
        if let platform {
          if state.platforms.remove(platform) == nil {
            state.platforms.insert(platform)
          }
        } else {
          state.platforms = []
        }
        return .none

      case .clearTapped:
        state.query = ""
        state.platforms = []
        return .none

      case .loaded(let apps):
        state.loading = .idle
        state.apps = apps
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool) -> Effect<Action> {
    state.loading = .loading
    return .cached(Self.cacheKey, policy: .daily, force: force, fetch: apiClient.govApps) { .loaded($0) } failed: { .failed }
  }
}

extension GovApp {
  var searchText: String {
    GovAppRules.searchText(name: name, description: description)
  }

  var platformLinks: [GovAppLink] {
    GovAppPlatform.links(android: links.android, apple: links.apple, official: links.official)
  }
}

// MARK: - View

struct GovAppsView: View {
  @Bindable var store: StoreOf<GovAppsFeature>
  @Environment(\.openWebPage) private var openWebPage

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.apps.isEmpty, emptyTitle: "لا توجد تطبيقات متاحة حالياً") {
      store.send(.retryTapped)
    } content: {
      List {
        Section {
          ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
              CategoryChip(title: "الكل", selected: store.platforms.isEmpty) {
                store.send(.platformTapped(nil))
              }
              ForEach(GovAppPlatform.allCases, id: \.self) { platform in
                CategoryChip(title: platform.label, selected: store.platforms.contains(platform)) {
                  store.send(.platformTapped(platform))
                }
              }
            }
            .padding(.vertical, 4)
          }
        }
        .chipRowSection()

        Section {
          ForEach(store.filtered, id: \.id) { app in
            GovAppRow(app: app)
          }
        }

        if let url = Site.url("/govapps?suggest=1") {
          Section {
            // Safari's view: the form needs the website's Google sign-in, which
            // Google refuses inside the app's own web view.
            Button("اقتراح تطبيق", systemImage: "plus.bubble") { openWebPage(url, style: .safariController) }
          }
        }
      }
      .overlay {
        if store.filtered.isEmpty {
          ContentUnavailableView {
            Label("لا توجد تطبيقات تطابق البحث والتصفية", systemImage: "magnifyingglass")
          } actions: {
            Button("مسح التصفية") { store.send(.clearTapped) }
              .buttonStyle(.bordered)
          }
        }
      }
      .sensoryFeedback(.selection, trigger: store.platforms)
      .searchable(text: $store.query, prompt: "ابحث في التطبيقات")
      .refreshable { await store.send(.retryTapped).finish() }
    }
    .navigationTitle("التطبيقات الحكومية")
    .freshness(GovAppsFeature.cacheKey)
    .task { await store.send(.task).finish() }
  }
}

/// One app as the website's card shows it: the icon and name open its page,
/// the description opens in place, and each store link opens directly.
private struct GovAppRow: View {
  let app: GovApp
  @State private var expanded = false
  @Environment(\.openURL) private var openURL
  @Environment(\.routeLinkBeside) private var beside

  private var route: Route.State {
    .govApp(GovAppDetailFeature.State(id: app.id, name: app.name))
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      RouteLink(state: route) {
        HStack(spacing: 12) {
          RemoteImage(url: GovAppRules.iconURL(app.icon), size: 52, cornerRadius: 12, systemImage: "app.fill")
            .accessibilityHidden(true)
          VStack(alignment: .leading, spacing: 2) {
            Text(app.name).font(.headline).lineLimit(2)
            if let publisher = app.publisherName.nonEmpty {
              Text(publisher).font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
            }
          }
        }
        .accessibilityElement(children: .combine)
      }

      if let description = app.description.nonEmpty {
        Button {
          expanded.toggle()
        } label: {
          Text(description)
            .font(.subheadline)
            .foregroundStyle(expanded ? .primary : .secondary)
            .lineLimit(expanded ? nil : 2)
            .multilineTextAlignment(.leading)
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(.rect)
        }
        // Plain, not borderless: a borderless button tints its text, and the
        // description must not read as a link.
        .buttonStyle(.plain)
        .accessibilityHint(expanded ? "قلّص النص" : "أظهر النص كاملاً")
      }

      let links = app.platformLinks
      if !links.isEmpty {
        // Buttons that do not fit move to a new line, as on the website,
        // instead of breaking their titles at large text sizes.
        FlowLayout(spacing: 8) {
          ForEach(links, id: \.platform) { link in
            Button(link.platform == .official ? "الموقع" : link.platform.label, systemImage: link.platform.systemImage) {
              openURL(link.url)
            }
            .accessibilityLabel(link.platform.linkLabel(app.name))
          }
        }
        .font(.subheadline)
        .labelStyle(.titleAndIcon)
        .buttonStyle(.bordered)
        .buttonBorderShape(.capsule)
        .controlSize(.large)
      }
    }
    .padding(.vertical, 4)
    // The List reads row marks only from the row's root, and RouteLink is
    // one part of this row: the whole row shows the open app and its menu.
    .listRowBackground(beside?.isSelected(route) == true ? Color.accentColor.opacity(0.18) : nil)
    .contextMenu { RouteLinkMenu(route: route) }
  }
}
