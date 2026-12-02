import ComposableArchitecture
import SwiftUI

/// The places saved on the account (`/dashboard?tab=saved`), newest save
/// first, as the website lists them. Each opens its place.
@Reducer
struct SavedPlacesFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.myAccountClient) private var client

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    @Shared(.account) var account
    var places: [SavedPlace] = []
    /// The account the list was loaded for.
    var loadedFor: Int?
    var page = 0
    var lastPage = 1
    var loading = LoadingState.idle
    var loadingMore = false
  }

  // MARK: - Action

  enum Action {
    case task
    case retryTapped
    case loadMoreTapped
    case loaded(SavedPlacesPage, accountID: Int)
    case failed(AccountError)
  }

  private enum CancelID { case load }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        // Another account signed in since the list loaded: forget its list.
        if state.loadedFor != state.account?.id {
          state.places = []
          state.page = 0
          state.lastPage = 1
          state.loadedFor = nil
        }
        guard state.places.isEmpty else { return .none }
        state.loading = .loading
        return load(page: 1, &state)

      case .retryTapped:
        state.loading = .loading
        state.loadingMore = false
        return load(page: 1, &state)

      case .loadMoreTapped:
        guard state.page < state.lastPage, !state.loadingMore, state.loading != .loading else { return .none }
        state.loadingMore = true
        return load(page: state.page + 1, &state)

      case .loaded(let page, let accountID):
        // An answer for an account that signed out, or was replaced, is dropped.
        guard state.account?.id == accountID else { return .none }
        state.loadedFor = accountID
        let pagination = page.meta.pagination
        state.places = pagination.currentPage == 1 ? page.data : state.places + page.data
        state.page = pagination.currentPage
        state.lastPage = pagination.lastPage
        state.loading = .idle
        state.loadingMore = false
        return .none

      case .failed(let error):
        state.loading = state.loadingMore ? .idle : .failed
        state.loadingMore = false
        if error == .signedOut || error == .banned {
          state.$account.withLock { $0 = nil }
          state.places = []
          state.loading = .idle
        }
        return .none
      }
    }
  }

  private func load(page: Int, _ state: inout State) -> Effect<Action> {
    guard let account = state.account else {
      state.loading = .idle
      return .none
    }
    return .run { [client, id = account.id] send in
      try await send(.loaded(client.savedPlaces(page), accountID: id))
    } catch: { error, send in
      await send(.failed(error as? AccountError ?? .failed("تعذّر تحميل المحفوظات.")))
    }
    .cancellable(id: CancelID.load, cancelInFlight: true)
  }
}

// MARK: - View

struct SavedPlacesView: View {
  let store: StoreOf<SavedPlacesFeature>

  var body: some View {
    Group {
      if store.account == nil {
        AccountSignedOut(
          title: "الأماكن المحفوظة",
          systemImage: "bookmark",
          unlocks: "حين تسجّل الدخول تجد هنا الأماكن التي حفظتها في حسابك، على الموقع وعلى أجهزتك."
        )
      } else {
        LoadingContainer(
          state: store.loading,
          isEmpty: store.places.isEmpty,
          emptyTitle: "لا توجد أماكن محفوظة حالياً.",
          retry: { store.send(.retryTapped) }
        ) {
          List {
            ForEach(store.places, id: \.id) { place in
              let category = PlaceCategory(rawValue: place.category)
              RouteLink(state: .place(PlaceDetailFeature.State(id: place.id))) {
                ItemRow(
                  title: place.name,
                  subtitle: category?.labelAr,
                  detail: place.description,
                  imageURL: place.thumbUrl.flatMap(URL.init(string:)),
                  systemImage: category?.systemImage ?? "mappin"
                )
              }
            }
            if store.page < store.lastPage {
              Button {
                store.send(.loadMoreTapped)
              } label: {
                HStack {
                  Text("عرض المزيد")
                  Spacer()
                  if store.loadingMore {
                    ProgressView()
                  }
                }
              }
              .disabled(store.loadingMore)
            }
          }
        }
        .refreshable { await store.send(.retryTapped).finish() }
      }
    }
    .navigationTitle("الأماكن المحفوظة")
    .navigationBarTitleDisplayMode(.inline)
    .task(id: store.account?.id) { await store.send(.task).finish() }
  }
}
