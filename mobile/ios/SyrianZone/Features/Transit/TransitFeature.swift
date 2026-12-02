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

    /// The website's landing order: active cities, the most routes first.
    var landing: [TransitCity] {
      TransitLogic.landing(cities)
    }

    var filtered: [TransitCity] {
      landing.filter { $0.nameAr.matches(query) || $0.nameEn.matches(query) }
    }

    var readyCount: Int {
      landing.count(where: \.isReady)
    }

    var routeCount: Int {
      landing.reduce(0) { $0 + $1.routeCount }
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

// MARK: - View

struct TransitView: View {
  @Bindable var store: StoreOf<TransitFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.landing.isEmpty) {
      store.send(.retryTapped)
    } content: {
      let filtered = store.filtered
      List {
        if store.query.isEmpty {
          Section {
            VStack(alignment: .leading, spacing: 12) {
              Text("دليل وخرائط تفاعلية لشبكات وخطوط المواصلات العامة والسرافيس في المدن السورية، يجمعها المجتمع ويحدّثها، ومتاحة للجميع مجاناً.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
              HStack(spacing: 24) {
                Stat(value: store.readyCount, label: "مدن جاهزة")
                Stat(value: store.routeCount, label: "خط سيرفيس")
              }
            }
            .padding(.vertical, 4)
          }
        }
        if !filtered.isEmpty {
          Section {
            ForEach(filtered, id: \.id) { city in
              if city.isReady {
                RouteLink(state: Route.State.transitCity(TransitCityFeature.State(cityID: city.id, nameAr: city.nameAr))) {
                  TransitCityRow(city: city)
                }
              } else {
                // The website shows a city without routes but does not open it.
                TransitCityRow(city: city)
              }
            }
          } header: {
            Text("المدن المتاحة")
          } footer: {
            if store.query.isEmpty {
              Text("\(store.readyCount) من \(store.landing.count) مدينة فيها خطوط")
            }
          }
        }
        if store.query.isEmpty {
          Section {
            Link(destination: Site.baseURL.appending(path: "transit/studio")) {
              Label {
                VStack(alignment: .leading, spacing: 4) {
                  Text("ساهم بإضافة خط").font(.body.weight(.medium))
                  Text("تعرف على مسار سيرفيس غير مسجّل؟ ارسمه على الخريطة")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                }
              } icon: {
                Image(systemName: "plus.circle.fill")
              }
            }
          }
        }
      }
      .overlay {
        if filtered.isEmpty, !store.query.isEmpty {
          ContentUnavailableView.search(text: store.query)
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

private struct Stat: View {
  let value: Int
  let label: String

  var body: some View {
    HStack(spacing: 8) {
      Text("\(value)")
        .font(.system(.title2, design: .rounded, weight: .bold))
        .monospacedDigit()
      Text(label)
        .font(.caption)
        .foregroundStyle(.secondary)
    }
    .accessibilityElement(children: .combine)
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
      Text(city.routeCount > 0 ? "\(city.routeCount) خط" : "قريباً")
        .font(.caption)
        .foregroundStyle(.secondary)
    }
    .padding(.vertical, 2)
    .opacity(city.isReady ? 1 : 0.55)
    .accessibilityElement(children: .combine)
  }
}
