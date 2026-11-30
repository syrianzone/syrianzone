import ComposableArchitecture
import SwiftUI

/// التطبيقات الحكومية — official government apps and where to get them safely.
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

    var filtered: [GovApp] {
      apps.filter { $0.name.matches(query) || $0.nameEn.matches(query) || ($0.publisherName ?? "").matches(query) }
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case retryTapped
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
        return load(&state)

      case .retryTapped:
        return load(&state)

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

  private func load(_ state: inout State) -> Effect<Action> {
    state.loading = .loading
    return .run { [apiClient] send in
      try await send(.loaded(apiClient.govApps()))
    } catch: { _, send in
      await send(.failed)
    }
  }
}

struct GovAppsView: View {
  @Bindable var store: StoreOf<GovAppsFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.apps.isEmpty) {
      store.send(.retryTapped)
    } content: {
      List(store.filtered, id: \.id) { app in
        NavigationLink(state: Route.State.govApp(GovAppDetailFeature.State(id: app.id, name: app.name))) {
          ItemRow(
            title: app.name,
            subtitle: app.publisherName,
            detail: app.description,
            imageURL: app.icon.flatMap(URL.init(string:)),
            systemImage: "app.fill"
          )
          .padding(.vertical, 2)
        }
      }
      .searchable(text: $store.query, prompt: "ابحث عن تطبيق أو جهة")
      .refreshable { await store.send(.retryTapped).finish() }
    }
    .navigationTitle("التطبيقات الحكومية")
    .task { await store.send(.task).finish() }
  }
}
