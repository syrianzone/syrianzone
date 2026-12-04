import ComposableArchitecture
import SwiftUI

/// One site from the directory: what it is, its type and tags, and a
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
            HStack(spacing: 16) {
              SiteIcon(site: site, size: 56)
              VStack(alignment: .leading, spacing: 4) {
                Text(site.name).font(.title3.bold())
                Text(site.host)
                  .font(.subheadline)
                  .foregroundStyle(.secondary)
                  .environment(\.layoutDirection, .leftToRight)
              }
            }
            .padding(.vertical, 4)
            .accessibilityElement(children: .combine)
            if let description = site.description.nonEmpty {
              Text(description)
            }
            // NOTE: The directory comes from an outside sheet. A link that is
            // not http or https gets no button, as on the website.
            if let url = SiteRules.safeURL(site.url) {
              Button {
                openWebPage(url)
              } label: {
                Label("زيارة الموقع", systemImage: "safari")
                  .frame(maxWidth: .infinity)
              }
              .buttonStyle(.borderedProminent)
              .labelStyle(.titleAndIcon)
              .listRowInsets(EdgeInsets(top: 8, leading: 16, bottom: 8, trailing: 16))
            }
          }
          Section {
            InfoRow("النوع", site.category.nonEmpty.map(SiteRules.typeName))
            if !site.tags.isEmpty {
              VStack(alignment: .leading, spacing: 6) {
                Text("الوسوم").font(.subheadline).foregroundStyle(.secondary)
                FlowTags(tags: site.tags)
              }
            }
          }
          if let url = Site.url("/sites?suggest=1&suggest_target=\(site.slug)") {
            Section {
              // Safari's view: the form needs the website's Google sign-in,
              // which Google refuses inside the app's own web view.
              Button("اقتراح تعديل", systemImage: "pencil.line") { openWebPage(url, style: .safariController) }
            }
          }
        }
        .refreshable { await store.send(.refresh).finish() }
      }
    }
    .navigationTitle(store.name)
    .navigationBarTitleDisplayMode(.inline)
    .freshness(store.cacheKey)
    .task { await store.send(.task).finish() }
  }
}
