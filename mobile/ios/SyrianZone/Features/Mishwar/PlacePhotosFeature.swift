import ComposableArchitecture
import NukeUI
import SwiftUI

/// Mishwar's photo wall: every place's photos, newest first, as a grid of
/// thumbnails; a photo opens its place.
@Reducer
struct PlacePhotosFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var photos: [PlacePhoto] = []
    var page = 1
    var lastPage = 1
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

  static let cacheKey = "places/photos?page=1"

  // MARK: - Action

  enum Action {
    case task
    case refresh
    case reachedEnd
    case refreshFinished
    case loaded(PlacePhotosPage)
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
          try await send(.loaded(apiClient.placePhotos(page)))
        } catch: { error, send in
          guard !(error is CancellationError) else { return }
          await send(.failed)
        }
        .cancellable(id: CancelID.more, cancelInFlight: true)

      case .loaded(let response):
        let pagination = response.meta.pagination
        if pagination.currentPage <= 1 {
          state.photos = response.data
        } else {
          let known = Set(state.photos.map(\.id))
          state.photos += response.data.filter { !known.contains($0.id) }
        }
        state.page = pagination.currentPage
        state.lastPage = pagination.lastPage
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
    return .merge(.cancel(id: CancelID.more), refresh(force: force))
  }

  private func refresh(force: Bool) -> Effect<Action> {
    Effect.cached(Self.cacheKey, policy: .hourly, force: force) { [apiClient] in
      try await apiClient.placePhotos(1)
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

struct PlacePhotosView: View {
  let store: StoreOf<PlacePhotosFeature>
  private let columns = [GridItem(.adaptive(minimum: 110), spacing: 2)]

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: !store.hasLoaded) {
      store.send(.refresh)
    } content: {
      ScrollView {
        LazyVGrid(columns: columns, spacing: 2) {
          ForEach(store.photos, id: \.id) { photo in
            RouteLink(state: .place(PlaceDetailFeature.State(id: photo.place.id, name: photo.place.name))) {
              Color(.secondarySystemFill)
                .aspectRatio(1, contentMode: .fit)
                .overlay {
                  LazyImage(url: URL(string: photo.thumbUrl)) { state in
                    if let image = state.image {
                      image.resizable().scaledToFill()
                    }
                  }
                }
                .clipped()
                .contentShape(.rect)
                .accessibilityLabel(photo.place.name)
            }
            .buttonStyle(.plain)
          }
        }
        if store.hasMore {
          ProgressView()
            .padding()
            // Also once the refresh holding it back is done.
            .task(id: store.refreshing) { store.send(.reachedEnd) }
        }
      }
      .refreshable { await store.send(.refresh).finish() }
    }
    .navigationTitle("صور مشوار")
    .navigationBarTitleDisplayMode(.inline)
    .freshness(PlacePhotosFeature.cacheKey)
    .task { await store.send(.task).finish() }
  }
}
