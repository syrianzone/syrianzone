import ComposableArchitecture
import SwiftUI

/// A transit city's routes and their fares. The route map stays on the website.
@Reducer
struct TransitCityFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    let cityID: String
    let nameAr: String
    /// Arabic names by city id. A city's endpoint can include routes of the
    /// cities it shares a map with (Damascus and Rif Dimashq), shown as sections.
    var cityNames: [String: String] = [:]
    var routes: [TransitRoute] = []
    var loading: LoadingState = .idle
    var query = ""

    init(cityID: String, nameAr: String, cityNames: [String: String] = [:]) {
      self.cityID = cityID
      self.nameAr = nameAr
      self.cityNames = cityNames
    }

    /// Matching routes grouped by city: this city first, then the others in API order.
    var sections: [RouteSection] {
      let matching = routes.filter { $0.nameAr.matches(query) || ($0.nameEn ?? "").matches(query) }
      var ids = [cityID]
      for route in matching where !ids.contains(route.cityId) {
        ids.append(route.cityId)
      }
      return ids.compactMap { id in
        let routes = matching.filter { $0.cityId == id }
        guard !routes.isEmpty else { return nil }
        return RouteSection(id: id, title: id == cityID ? nameAr : cityNames[id] ?? id, routes: routes)
      }
    }

    var websiteURL: URL? {
      URL(string: "https://syrian.zone/transit/city/\(cityID)")
    }
  }

  struct RouteSection: Equatable, Identifiable {
    let id: String
    let title: String
    let routes: [TransitRoute]
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case retryTapped
    case loaded([TransitRoute])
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
        guard state.routes.isEmpty, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state)

      case .loaded(let routes):
        state.loading = .idle
        state.routes = routes
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State) -> Effect<Action> {
    state.loading = .loading
    return .run { [apiClient, cityID = state.cityID] send in
      try await send(.loaded(apiClient.transitRoutes(cityID)))
    } catch: { _, send in
      await send(.failed)
    }
  }
}

struct TransitCityView: View {
  @Bindable var store: StoreOf<TransitCityFeature>
  @Environment(\.openWebPage) private var openWebPage

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.routes.isEmpty, emptyTitle: "لا توجد خطوط بعد") {
      store.send(.retryTapped)
    } content: {
      let sections = store.sections
      List {
        ForEach(sections) { section in
          Section {
            ForEach(section.routes, id: \.id) { route in
              TransitRouteRow(route: route)
            }
          } header: {
            if sections.count > 1 {
              Text(section.title)
            }
          }
        }
        if let url = store.websiteURL {
          Section {
            // `/transit/city/{id}` routes back to this screen, so the map opens
            // in the web sheet directly.
            Button { openWebPage(url) } label: { Label("عرض الخريطة على الموقع", systemImage: "map") }
          }
        }
      }
      .searchable(text: $store.query, prompt: "ابحث عن خط")
      .refreshable { await store.send(.retryTapped).finish() }
    }
    .navigationTitle(store.nameAr)
    .navigationBarTitleDisplayMode(.inline)
    .task { await store.send(.task).finish() }
  }
}

private struct TransitRouteRow: View {
  let route: TransitRoute

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(route.nameAr).font(.body.weight(.medium))
      // Many routes repeat the Arabic name as their English one.
      if let nameEn = route.nameEn.nonEmpty, nameEn != route.nameAr {
        Text(nameEn).font(.subheadline).foregroundStyle(.secondary)
      }
      HStack(spacing: 8) {
        if let price = route.priceNew, price > 0 {
          Pill(text: "\(price.formatted(.number.locale(.westernArabic))) ل.س")
        }
        if let old = route.priceOld, old > 0 {
          Text("السعر القديم: \(old.formatted(.number.locale(.westernArabic))) ل.س")
            .font(.caption)
            .foregroundStyle(.secondary)
        }
        if route.stopsCount > 0 {
          Text("\(route.stopsCount) موقف")
            .font(.caption)
            .foregroundStyle(.secondary)
        }
      }
    }
    .padding(.vertical, 2)
    .accessibilityElement(children: .combine)
  }
}

extension Locale {
  /// Arabic with Western digits, matching the app's environment locale.
  fileprivate static let westernArabic = Locale(identifier: "ar-u-nu-latn")
}
