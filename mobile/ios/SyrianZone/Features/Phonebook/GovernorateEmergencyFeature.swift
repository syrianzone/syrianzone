import ComposableArchitecture
import SwiftUI

/// A governorate's emergency numbers, as its website page shows them
/// (`/governorates/<id>#phonebook`): the national short codes, then the
/// governorate's own numbers. The phonebook's governorate chips open it.
@Reducer
struct GovernorateEmergencyFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    let id: String
    let name: String
    var detail: GovernorateDetail?
    var loading = LoadingState.idle
  }

  // MARK: - Action

  enum Action {
    case task
    case retryTapped
    case loaded(GovernorateDetail)
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.detail == nil, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let detail):
        state.loading = .idle
        state.detail = detail
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  /// The governorate screen's own request and saved copy.
  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("governorates/\(state.id)", policy: .daily, force: force) { [apiClient, id = state.id] in
      try await apiClient.governorate(id)
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

// MARK: - View

struct GovernorateEmergencyView: View {
  let store: StoreOf<GovernorateEmergencyFeature>
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    NavigationStack {
      LoadingContainer(state: store.loading, isEmpty: store.detail == nil) {
        store.send(.retryTapped)
      } content: {
        List {
          if let detail = store.detail {
            if !detail.nationalEmergency.isEmpty {
              Section("أرقام الطوارئ والشكاوى السريعة الموحّدة") {
                ForEach(detail.nationalEmergency, id: \.id) { PhonebookRow(entry: $0) }
              }
            }
            if !detail.phonebook.isEmpty {
              Section("أرقام الأمن العام والدفاع المدني والجهات الخدمية في \(store.name)") {
                ForEach(detail.phonebook, id: \.id) { PhonebookRow(entry: $0) }
              }
            }
          }
        }
        .refreshable { await store.send(.retryTapped).finish() }
      }
      .navigationTitle("طوارئ \(store.name)")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .confirmationAction) {
          Button("تم") { dismiss() }
        }
      }
      .task { await store.send(.task).finish() }
    }
    .presentationDetents([.medium, .large])
    .presentationDragIndicator(.visible)
  }
}
