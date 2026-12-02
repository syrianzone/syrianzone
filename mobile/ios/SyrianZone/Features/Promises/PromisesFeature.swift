import ComposableArchitecture
import SwiftUI

/// عداد الوعود: public promises by officials, their deadlines and outcomes
/// (the web's /promises). The whole list arrives in one answer, so search,
/// filters and sorts run on the device, as the website's do.
@Reducer
struct PromisesFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var index: PromisesIndex?
    var loading: LoadingState = .idle
    var filter: PromiseFilter
    /// The promises drawn as charts instead of listed.
    var showsCharts: Bool

    /// A website link opens the list with the filters and the order it carries.
    init(filter: PromiseFilter = PromiseFilter(), showsCharts: Bool = false) {
      self.filter = filter
      self.showsCharts = showsCharts
    }

    /// The promises every filter but the state keeps.
    var base: [PromiseSummary] {
      filter.base(index?.promises ?? [])
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case retryTapped
    case loaded(PromisesIndex)
    case failed
    case resetTapped
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding:
        return .none

      case .task:
        guard state.index == nil, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let index):
        state.loading = .idle
        state.index = index
        return .none

      case .failed:
        state.loading = .failed
        return .none

      case .resetTapped:
        // The order is a way of reading the list, not a filter on it.
        state.filter = PromiseFilter(sort: state.filter.sort)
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
    LoadingContainer(state: store.loading, isEmpty: store.index?.promises.isEmpty ?? true, emptyTitle: "لم يُنشر أي وعد بعد") {
      store.send(.retryTapped)
    } content: {
      if let index = store.index {
        list(index)
      }
    }
    .navigationTitle("عداد الوعود")
    .freshness("promises")
    .task { await store.send(.task).finish() }
  }

  private func list(_ index: PromisesIndex) -> some View {
    let visible = store.filter.visible(store.base, dueSoonDays: index.dueSoonDays)
    let total = index.promises.count
    let count = visible.count == total ? "عدد الوعود: \(total)" : "الوعود المعروضة: \(visible.count) من أصل \(total)"
    return List {
      Section {
        PromiseScoreboard(stats: index.stats, filter: $store.filter)
      }

      if visible.isEmpty {
        Section {
          ContentUnavailableView {
            Label("لا توجد وعود تطابق هذه التصفية", systemImage: "magnifyingglass")
          } actions: {
            Button("إعادة ضبط التصفية") { store.send(.resetTapped) }
              .buttonStyle(.bordered)
          }
        }
      } else if store.showsCharts {
        PromiseChartsView(promises: visible)
      } else {
        Section {
          ForEach(visible, id: \.id) { promise in
            PromiseRow(promise: promise)
          }
        } header: {
          HStack {
            Text(count)
            Spacer()
            if store.filter.hasFilters {
              Button("إعادة ضبط التصفية") { store.send(.resetTapped) }
                .font(.footnote)
                .textCase(nil)
            }
          }
        }
      }

      PromiseSuggestSection()
    }
    .searchable(text: $store.filter.search, prompt: "ابحث بالعنوان أو اسم المسؤول")
    .refreshable { await store.send(.retryTapped).finish() }
    .toolbar {
      ToolbarItemGroup(placement: .primaryAction) {
        // The list's other view, as the website's layout buttons choose it.
        Toggle(isOn: $store.showsCharts) {
          Label("عرض كرسوم بيانية", systemImage: "chart.bar.xaxis")
        }
        PromiseFiltersMenu(filter: $store.filter, options: index.filters)
      }
    }
  }
}
