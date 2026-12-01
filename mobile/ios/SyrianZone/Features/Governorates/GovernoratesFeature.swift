import ComposableArchitecture
import SwiftUI

/// محافظات سوريا — the 14 governorates with their centres, population and area.
@Reducer
struct GovernoratesFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var governorates: [GovernorateSummary] = []
    var loading: LoadingState = .idle
    var query = ""

    var filtered: [GovernorateSummary] {
      governorates.filter {
        $0.nameAr.matches(query) || $0.nameEn.matches(query) || $0.centreAr.matches(query)
      }
    }

    /// Sum of the governorates' populations, and the census year when they all share one.
    var totalPopulation: (value: Int, year: String?)? {
      let populations = governorates.compactMap(\.population)
      guard !populations.isEmpty else { return nil }
      let years = Set(populations.compactMap(\.year))
      return (populations.reduce(0) { $0 + $1.value }, years.count == 1 ? years.first : nil)
    }

    var totalArea: Int {
      governorates.compactMap(\.areaSqkm).reduce(0, +)
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case retryTapped
    case loaded([GovernorateSummary])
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
        guard state.governorates.isEmpty, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let governorates):
        state.loading = .idle
        state.governorates = governorates
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("governorates", policy: .daily, force: force) { [apiClient] in
      try await apiClient.governorates().governorates
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

struct GovernoratesView: View {
  @Bindable var store: StoreOf<GovernoratesFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.governorates.isEmpty) {
      store.send(.retryTapped)
    } content: {
      List {
        if store.query.isEmpty, let total = store.totalPopulation {
          Section {
            HStack {
              summaryStat(
                title: total.year.map { "عدد السكان (\($0))" } ?? "عدد السكان",
                value: total.value.westernGrouped
              )
              Divider()
              summaryStat(title: "المساحة الكلية", value: "\(store.totalArea.westernGrouped) كم²")
              Divider()
              summaryStat(title: "المحافظات", value: "\(store.governorates.count)")
            }
            .padding(.vertical, 4)
          }
        }
        Section {
          ForEach(store.filtered, id: \.id) { governorate in
            RouteLink(
              state: Route.State.governorate(
                GovernorateDetailFeature.State(id: governorate.id, name: governorate.nameAr)
              )
            ) {
              GovernorateRow(governorate: governorate)
            }
          }
        }
      }
      .searchable(text: $store.query, prompt: "ابحث عن محافظة أو مركز")
      .refreshable { await store.send(.retryTapped).finish() }
    }
    .navigationTitle("محافظات سوريا")
    .freshness("governorates")
    .task { await store.send(.task).finish() }
  }

  private func summaryStat(title: String, value: String) -> some View {
    VStack(spacing: 4) {
      Text(value).font(.headline).monospacedDigit()
      Text(title).font(.caption).foregroundStyle(.secondary)
    }
    .frame(maxWidth: .infinity)
    .accessibilityElement(children: .combine)
  }
}

private struct GovernorateRow: View {
  let governorate: GovernorateSummary

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      HStack(alignment: .firstTextBaseline) {
        Text(governorate.nameAr).font(.body.weight(.medium))
        Spacer()
        Text(governorate.pcode).font(.caption.monospaced()).foregroundStyle(.secondary)
      }
      Text("المركز: \(governorate.centreAr)")
        .font(.subheadline)
        .foregroundStyle(.secondary)
      HStack(spacing: 12) {
        if let population = governorate.population {
          Label(population.label, systemImage: "person.3")
        }
        if let area = governorate.areaSqkm {
          Label("\(area.westernGrouped) كم²", systemImage: "square.dashed")
        }
      }
      .font(.caption)
      .foregroundStyle(.secondary)
    }
    .padding(.vertical, 2)
    .accessibilityElement(children: .combine)
  }
}

extension GovernorateSummary.PopulationPayload {
  fileprivate var label: String {
    value.westernGrouped + (year.map { " (\($0))" } ?? "")
  }
}

extension Int {
  /// Western digits with thousands separators, e.g. 2,103,000.
  fileprivate var westernGrouped: String {
    formatted(.number.locale(Locale(identifier: "en_US")))
  }
}
