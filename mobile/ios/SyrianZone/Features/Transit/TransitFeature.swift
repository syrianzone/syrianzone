import ComposableArchitecture
import SwiftUI

/// ترانزيت — the cities with mapped public transit routes.
@Reducer
struct TransitFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var cities: [TransitCity] = []
    var loading: LoadingState = .idle
    var query = ""

    /// Cities that have routes come first; otherwise the API's order is kept.
    var filtered: [TransitCity] {
      let matching = cities.filter { $0.nameAr.matches(query) || $0.nameEn.matches(query) }
      return matching.filter(\.isReady) + matching.filter { !$0.isReady }
    }

    /// Arabic names by city id, so a city screen can title the other cities its routes include.
    var cityNames: [String: String] {
      Dictionary(cities.map { ($0.id, $0.nameAr) }, uniquingKeysWith: { first, _ in first })
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case retryTapped
    case loaded([TransitCity])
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
        guard state.cities.isEmpty, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let cities):
        state.loading = .idle
        state.cities = cities
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("transit/cities", policy: .daily, force: force) { [apiClient] in
      try await apiClient.transitCities()
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

struct TransitView: View {
  @Bindable var store: StoreOf<TransitFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.cities.isEmpty) {
      store.send(.retryTapped)
    } content: {
      let cityNames = store.cityNames
      List(store.filtered, id: \.id) { city in
        RouteLink(
          state: Route.State.transitCity(
            TransitCityFeature.State(cityID: city.id, nameAr: city.nameAr, cityNames: cityNames)
          )
        ) {
          TransitCityRow(city: city)
        }
      }
      .searchable(text: $store.query, prompt: "ابحث عن مدينة")
      .refreshable { await store.send(.retryTapped).finish() }
    }
    .navigationTitle("ترانزيت")
    .freshness("transit/cities")
    .task { await store.send(.task).finish() }
  }
}

private struct TransitCityRow: View {
  let city: TransitCity

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(city.nameAr).font(.body.weight(.medium))
      Text(city.nameEn)
        .font(.subheadline)
        .foregroundStyle(.secondary)
      HStack(spacing: 8) {
        Text(city.routeCount > 0 ? "\(city.routeCount) خط" : "لا توجد خطوط بعد")
          .font(.caption)
          .foregroundStyle(.secondary)
        if city.status != "active" {
          Pill(text: city.statusLabel, color: .orange)
        }
      }
    }
    .padding(.vertical, 2)
    .accessibilityElement(children: .combine)
  }
}

extension TransitCity {
  /// Matches the website: a city is ready when it's active and has at least one route.
  fileprivate var isReady: Bool {
    status == "active" && routeCount > 0
  }

  fileprivate var statusLabel: String {
    switch status {
    case "active": "متاحة"
    case "coming_soon": "قريباً"
    default: status
    }
  }
}
