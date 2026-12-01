import ComposableArchitecture
import SwiftUI

/// المساهمون — people who contribute to Syrian open-source projects, most
/// contributions first, twenty a page (the web's /syrian-contributors).
@Reducer
struct ContributorsFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var contributors: [Contributor] = []
    var page = 1
    var lastPage = 1
    var total = 0
    var hasLoaded = false
    var loading: LoadingState = .idle
    var loadingMore = false
    /// The first page is still on its way, perhaps after a saved copy was
    /// shown; a later page waits for it, so it can't land after and replace
    /// rows scrolled in meanwhile.
    var refreshing = false

    var hasMore: Bool {
      page < lastPage
    }
  }

  /// Only the first page is kept for offline use: the board's top.
  static let cacheKey = "contributors?page=1"

  // MARK: - Action

  enum Action {
    case task
    case refresh
    case reachedEnd
    case refreshFinished
    case loaded(ContributorsPage)
    case failed
  }

  private enum CancelID {
    /// The first page (a refresh); never cancelled by scrolling.
    case load
    /// The next page.
    case more
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard !state.hasLoaded, state.loading != .loading else { return .none }
        return reload(&state, force: false)

      case .refresh:
        return reload(&state, force: true)

      case .reachedEnd:
        guard state.hasMore, !state.loadingMore, !state.refreshing, state.loading != .loading else { return .none }
        state.loadingMore = true
        return .run { [apiClient, page = state.page + 1] send in
          try await send(.loaded(apiClient.contributors(page)))
        } catch: { error, send in
          guard !(error is CancellationError) else { return }
          await send(.failed)
        }
        .cancellable(id: CancelID.more, cancelInFlight: true)

      case .loaded(let response):
        let pagination = response.meta.pagination
        if pagination.currentPage <= 1 {
          state.contributors = response.data
        } else {
          let known = Set(state.contributors.map(\.id))
          state.contributors += response.data.filter { !known.contains($0.id) }
        }
        state.page = pagination.currentPage
        state.lastPage = pagination.lastPage
        state.total = pagination.total
        state.hasLoaded = true
        state.loading = .idle
        state.loadingMore = false
        return .none

      case .refreshFinished:
        state.refreshing = false
        return .none

      case .failed:
        state.refreshing = false
        if state.loadingMore {
          state.loadingMore = false
        } else {
          state.loading = .failed
        }
        return .none
      }
    }
  }

  private func reload(_ state: inout State, force: Bool) -> Effect<Action> {
    state.loading = .loading
    state.refreshing = true
    state.loadingMore = false
    return .merge(.cancel(id: CancelID.more), refresh(force: force))
  }

  private func refresh(force: Bool) -> Effect<Action> {
    Effect.cached(Self.cacheKey, policy: .daily, force: force) { [apiClient] in
      try await apiClient.contributors(1)
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    } finished: {
      .refreshFinished
    }
    .cancellable(id: CancelID.load, cancelInFlight: true)
  }
}

// MARK: - View

struct ContributorsView: View {
  let store: StoreOf<ContributorsFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: !store.hasLoaded) {
      store.send(.refresh)
    } content: {
      List {
        Section {
          ForEach(Array(store.contributors.enumerated()), id: \.element.id) { index, contributor in
            RouteLink(state: .contributor(ContributorDetailFeature.State(id: contributor.id, name: contributor.name))) {
              ContributorRow(rank: index + 1, contributor: contributor)
            }
          }
          if store.hasMore {
            ProgressView()
              .frame(maxWidth: .infinity)
              // Also once the refresh holding it back is done.
              .task(id: store.refreshing) { store.send(.reachedEnd) }
          }
        } header: {
          Text("\(store.total) مساهماً")
        } footer: {
          Text("مرتّبون حسب عدد المساهمات في المشاريع السورية مفتوحة المصدر.")
        }
      }
      .refreshable { await store.send(.refresh).finish() }
    }
    .navigationTitle("المساهمون")
    .freshness(ContributorsFeature.cacheKey)
    .task { await store.send(.task).finish() }
  }
}

private struct ContributorRow: View {
  let rank: Int
  let contributor: Contributor

  var body: some View {
    HStack(spacing: 12) {
      Text("\(rank)")
        .font(.callout.monospacedDigit().weight(.semibold))
        .foregroundStyle(rank <= 3 ? Color.accentColor : .secondary)
        .frame(minWidth: 28)
      RemoteImage(url: contributor.avatarUrl.flatMap(URL.init(string:)), size: 40, cornerRadius: 20, systemImage: "person.fill")
      VStack(alignment: .leading, spacing: 2) {
        Text(contributor.name)
          .font(.body.weight(.medium))
          .environment(\.layoutDirection, .leftToRight)
        Text("\(contributor.totalContributions.formatted(.number.locale(Locale(identifier: "ar-u-nu-latn")))) مساهمة")
          .font(.caption)
          .foregroundStyle(.secondary)
      }
    }
    .accessibilityElement(children: .combine)
  }
}
