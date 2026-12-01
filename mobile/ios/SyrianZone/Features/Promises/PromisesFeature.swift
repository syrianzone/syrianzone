import ComposableArchitecture
import SwiftUI

/// عداد الوعود — public promises by officials, their deadlines and outcomes.
@Reducer
struct PromisesFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var promises: [PromiseSummary] = []
    var stats: PromiseStats?
    var loading: LoadingState = .idle
    var query = ""
    var stateFilter: String?

    var filtered: [PromiseSummary] {
      promises.filter { promise in
        (stateFilter == nil || promise.state == stateFilter)
          && (promise.title.matches(query) || promise.speaker.name.matches(query))
      }
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case retryTapped
    case loaded(PromisesIndex)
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
        guard state.promises.isEmpty, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let index):
        state.loading = .idle
        state.promises = index.promises
        state.stats = index.stats
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("promises", policy: .hourly, force: force) { [apiClient] in
      try await apiClient.promises()
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

struct PromisesView: View {
  @Bindable var store: StoreOf<PromisesFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.promises.isEmpty) {
      store.send(.retryTapped)
    } content: {
      List {
        if let stats = store.stats {
          Section { PromiseStatsView(stats: stats) }
        }
        Section {
          ForEach(store.filtered, id: \.id) { promise in
            PromiseRow(promise: promise)
          }
        }
      }
      .searchable(text: $store.query, prompt: "ابحث في الوعود أو المسؤولين")
      .refreshable { await store.send(.retryTapped).finish() }
    }
    .navigationTitle("عداد الوعود")
    .freshness("promises")
    .toolbar {
      Menu {
        Picker("الحالة", selection: $store.stateFilter) {
          Text("كل الوعود").tag(String?.none)
          ForEach(PromiseState.filterable, id: \.self) { state in
            Text(PromiseState.label(state)).tag(Optional(state))
          }
        }
      } label: {
        Label("تصفية", systemImage: "line.3.horizontal.decrease.circle")
      }
    }
    .task { await store.send(.task).finish() }
  }
}

private struct PromiseRow: View {
  let promise: PromiseSummary

  var body: some View {
    let content = VStack(alignment: .leading, spacing: 6) {
      Text(promise.title).font(.body.weight(.medium))
      Text(promise.speaker.name + (promise.speaker.title.map { " · \($0)" } ?? ""))
        .font(.subheadline)
        .foregroundStyle(.secondary)
      HStack {
        Pill(text: PromiseState.label(promise.state), color: PromiseState.color(promise.state))
        if let deadline = promise.deadlineDate {
          Text("الموعد: \(deadline)").font(.caption).foregroundStyle(.secondary)
        }
      }
    }
    .padding(.vertical, 4)

    if let number = promise.number {
      RouteLink(state: Route.State.promise(PromiseDetailFeature.State(number: number, title: promise.title))) {
        content
      }
    } else {
      content
    }
  }
}

private struct PromiseStatsView: View {
  let stats: PromiseStats

  var body: some View {
    HStack {
      stat("الكل", stats.total, .primary)
      stat("تحقق", stats.fulfilled + stats.keptLate, .green)
      stat("قيد التنفيذ", stats.open, .blue)
      stat("متأخر", stats.overdue, .orange)
      stat("لم يتحقق", stats.broken, .red)
    }
  }

  private func stat(_ title: String, _ value: Int, _ color: Color) -> some View {
    VStack(spacing: 2) {
      Text("\(value)").font(.title3.bold()).foregroundStyle(color)
      Text(title).font(.caption2).foregroundStyle(.secondary)
    }
    .frame(maxWidth: .infinity)
    .accessibilityElement(children: .combine)
  }
}

/// How the tracker names and colours a promise's public state.
enum PromiseState {
  static let filterable = ["in_progress", "pending", "overdue", "fulfilled", "partially_fulfilled", "postponed", "broken"]

  static func label(_ state: String) -> String {
    switch state {
    case "fulfilled": "تحقق"
    case "partially_fulfilled": "تحقق جزئياً"
    case "broken": "لم يتحقق"
    case "overdue": "متأخر"
    case "in_progress": "قيد التنفيذ"
    case "pending": "بانتظار التنفيذ"
    case "postponed": "مؤجل"
    case "retracted": "مسحوب"
    default: state
    }
  }

  static func color(_ state: String) -> Color {
    switch state {
    case "fulfilled": .green
    case "partially_fulfilled": .teal
    case "broken": .red
    case "overdue": .orange
    case "postponed": .purple
    default: .blue
    }
  }
}
