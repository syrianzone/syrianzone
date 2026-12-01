import ComposableArchitecture
import SwiftUI

/// دليل المواقع — Syrian websites, platforms and digital initiatives, by
/// category, searchable (the web's /sites).
@Reducer
struct SitesFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var sites: [SiteEntry] = []
    var loading: LoadingState = .idle
    var query = ""
    var category: String?

    /// Categories by size, so the busiest come first in the chips.
    var categories: [String] {
      Dictionary(grouping: sites.compactMap(\.category), by: { $0 })
        .sorted { ($0.value.count, $1.key) > ($1.value.count, $0.key) }
        .map(\.key)
    }

    var matching: [SiteEntry] {
      sites.filter { site in
        (category == nil || site.category == category)
          && (site.name.matches(query) || site.description.nonEmpty?.matches(query) == true
            || site.url.matches(query) || site.tags.contains { $0.matches(query) })
      }
    }
  }

  static let cacheKey = "sites"

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case refresh
    case categorySelected(String?)
    case loaded([SiteEntry])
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
        guard state.sites.isEmpty, state.loading != .loading else { return .none }
        return load(&state, force: false)

      case .refresh:
        return load(&state, force: true)

      case .categorySelected(let category):
        state.category = category
        return .none

      case .loaded(let sites):
        state.loading = .idle
        state.sites = sites.sorted { $0.sortOrder < $1.sortOrder }
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool) -> Effect<Action> {
    state.loading = .loading
    return .cached(Self.cacheKey, policy: .daily, force: force, fetch: apiClient.sites) { .loaded($0) } failed: { .failed }
  }
}

extension SiteEntry {
  /// `example.sy`, without the scheme or `www.`.
  var host: String {
    let host = URL(string: url)?.host() ?? url
    return host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
  }
}

// MARK: - View

struct SitesView: View {
  @Bindable var store: StoreOf<SitesFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.sites.isEmpty) {
      store.send(.refresh)
    } content: {
      List {
        Section {
          ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
              CategoryChip(title: "الكل", selected: store.category == nil) {
                store.send(.categorySelected(nil))
              }
              ForEach(store.categories, id: \.self) { category in
                CategoryChip(title: category, selected: store.category == category) {
                  store.send(.categorySelected(store.category == category ? nil : category))
                }
              }
            }
            .padding(.vertical, 4)
          }
        }
        .chipRowSection()

        Section("\(store.matching.count) موقعاً") {
          ForEach(store.matching, id: \.id) { site in
            RouteLink(state: .site(SiteDetailFeature.State(site: site))) {
              ItemRow(
                title: site.name,
                subtitle: site.host,
                detail: site.description,
                imageURL: site.iconUrl.flatMap(URL.init(string:)),
                systemImage: "globe"
              )
            }
          }
        }
      }
      .overlay {
        if store.matching.isEmpty, !store.query.isEmpty {
          ContentUnavailableView.search(text: store.query)
        }
      }
      .searchable(text: $store.query, placement: .navigationBarDrawer(displayMode: .always), prompt: "ابحث عن موقع أو منصة")
      .refreshable { await store.send(.refresh).finish() }
    }
    .navigationTitle("دليل المواقع")
    .freshness(SitesFeature.cacheKey)
    .task { await store.send(.task).finish() }
  }
}
