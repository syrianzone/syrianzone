import ComposableArchitecture
import SwiftUI

/// One site from the directory: what it is, its category and tags, and a
/// button that opens it in the in-app browser. Opened from the list it shows
/// the list's record at once; from a link it loads the record by slug.
@Reducer
struct SiteDetailFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    let slug: String
    var name: String
    var site: SiteEntry?
    var loading: LoadingState = .idle

    init(slug: String, name: String = "") {
      self.slug = slug
      self.name = name
    }

    init(site: SiteEntry) {
      slug = site.slug
      name = site.name
      self.site = site
    }

    var cacheKey: String {
      "sites/\(slug)"
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case refresh
    case loaded(SiteEntry)
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.site == nil, state.loading != .loading else { return .none }
        return load(&state, force: false)

      case .refresh:
        return load(&state, force: true)

      case .loaded(let site):
        state.loading = .idle
        state.site = site
        state.name = site.name
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool) -> Effect<Action> {
    state.loading = .loading
    return .cached(state.cacheKey, policy: .daily, force: force) { [apiClient, slug = state.slug] in
      try await apiClient.site(slug)
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

// MARK: - View

struct SiteDetailView: View {
  let store: StoreOf<SiteDetailFeature>
  @Environment(\.openWebPage) private var openWebPage

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.site == nil) {
      store.send(.refresh)
    } content: {
      if let site = store.site {
        List {
          Section {
            HStack(spacing: 14) {
              RemoteImage(url: site.iconUrl.flatMap(URL.init(string:)), size: 56, cornerRadius: 12, systemImage: "globe")
              VStack(alignment: .leading, spacing: 4) {
                Text(site.name).font(.title3.bold())
                Text(site.host)
                  .font(.subheadline)
                  .foregroundStyle(.secondary)
                  .environment(\.layoutDirection, .leftToRight)
              }
            }
            .padding(.vertical, 4)
            if let description = site.description.nonEmpty {
              Text(description)
            }
            if let url = URL(string: site.url) {
              Button {
                openWebPage(url)
              } label: {
                Label("افتح الموقع", systemImage: "safari")
                  .frame(maxWidth: .infinity)
              }
              .buttonStyle(.borderedProminent)
              .labelStyle(.titleAndIcon)
              .listRowInsets(EdgeInsets(top: 8, leading: 16, bottom: 8, trailing: 16))
            }
          }
          Section {
            InfoRow("التصنيف", site.category)
            if !site.tags.isEmpty {
              VStack(alignment: .leading, spacing: 6) {
                Text("الوسوم").font(.subheadline).foregroundStyle(.secondary)
                FlowTags(tags: site.tags)
              }
            }
          }
        }
      }
    }
    .navigationTitle(store.name)
    .navigationBarTitleDisplayMode(.inline)
    .task { await store.send(.task).finish() }
  }
}
