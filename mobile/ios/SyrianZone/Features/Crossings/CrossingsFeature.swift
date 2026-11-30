import ComposableArchitecture
import SwiftUI

/// المنافذ الحدودية — land crossings, airports and seaports, and whether they're open.
@Reducer
struct CrossingsFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var crossings: [Crossing] = []
    var loading: LoadingState = .idle
    var query = ""

    var filtered: [Crossing] {
      crossings
        .filter { $0.nameAr.matches(query) || ($0.country ?? "").matches(query) || ($0.governorate ?? "").matches(query) }
        .sorted { $0.sortOrder < $1.sortOrder }
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case retryTapped
    case loaded([Crossing])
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
        guard state.crossings.isEmpty, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state)

      case .loaded(let crossings):
        state.loading = .idle
        state.crossings = crossings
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
      try await send(.loaded(apiClient.crossings()))
    } catch: { _, send in
      await send(.failed)
    }
  }
}

struct CrossingsView: View {
  @Bindable var store: StoreOf<CrossingsFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.crossings.isEmpty) {
      store.send(.retryTapped)
    } content: {
      List(store.filtered, id: \.slug) { crossing in
        NavigationLink(state: Route.State.crossing(CrossingDetailFeature.State(crossing: crossing))) {
          VStack(alignment: .leading, spacing: 4) {
            Text(crossing.nameAr).font(.body.weight(.medium))
            Text([crossing.typeLabel, crossing.country, crossing.governorate].compactMap(\.self).joined(separator: " · "))
              .font(.subheadline)
              .foregroundStyle(.secondary)
            Pill(text: crossing.statusLabel, color: crossing.statusColor)
          }
          .padding(.vertical, 2)
        }
      }
      .searchable(text: $store.query, prompt: "ابحث عن منفذ أو دولة")
      .refreshable { await store.send(.retryTapped).finish() }
    }
    .navigationTitle("المنافذ الحدودية")
    .task { await store.send(.task).finish() }
  }
}

/// A crossing's details. Everything comes with the list, so there's nothing to load.
@Reducer
struct CrossingDetailFeature: Sendable {
  @ObservableState
  struct State: Equatable {
    let crossing: Crossing
  }

  enum Action {}

  var body: some ReducerOf<Self> {
    EmptyReducer()
  }
}

struct CrossingDetailView: View {
  let store: StoreOf<CrossingDetailFeature>

  var body: some View {
    let crossing = store.crossing
    List {
      Section {
        VStack(alignment: .leading, spacing: 8) {
          Pill(text: crossing.statusLabel, color: crossing.statusColor)
          Text(crossing.nameAr).font(.title3.bold())
          if let message = crossing.override?.message.nonEmpty {
            Text(message).foregroundStyle(.orange)
          }
        }
      }
      Section {
        InfoRow("النوع", crossing.typeLabel)
        InfoRow("الدولة", crossing.country)
        InfoRow("المحافظة", crossing.governorate)
        InfoRow("ساعات العمل", crossing.hoursAr)
        InfoRow("نوع الحركة", crossing.operationType)
      }
      if let notes = crossing.notesAr.nonEmpty {
        Section("ملاحظات") { Text(notes) }
      }
      Section {
        if let phone = crossing.phone.nonEmpty, let url = URL(string: "tel:+\(phone)") {
          Link(destination: url) { Label("اتصال", systemImage: "phone.fill") }
        }
        if let url = crossing.mapsUrl.flatMap(URL.init(string:)) {
          Link(destination: url) { Label("فتح في الخرائط", systemImage: "map.fill") }
        }
      }
    }
    .navigationTitle(crossing.nameAr)
    .navigationBarTitleDisplayMode(.inline)
  }
}

extension Crossing {
  var statusLabel: String {
    switch status {
    case "open": "مفتوح"
    case "opening_soon": "يفتتح قريباً"
    case "closed": "مغلق"
    default: status
    }
  }

  var statusColor: Color {
    switch status {
    case "open": .green
    case "opening_soon": .orange
    default: .red
    }
  }

  var typeLabel: String {
    switch _type {
    case "crossing": "منفذ بري"
    case "airport": "مطار"
    case "seaport", "port": "مرفأ"
    default: _type
    }
  }
}
