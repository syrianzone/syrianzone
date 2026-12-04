import ComposableArchitecture
import MapKit
import SwiftUI

/// A transit city: every route drawn on a map, the routes and their fares,
/// a search of routes and stops, and the stops near the person. Each route
/// opens its own screen.
@Reducer
struct TransitCityFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient
  @Dependency(\.location) private var location

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    let cityID: String
    var nameAr: String
    /// Every city, for this one's shared map and the names of its members.
    var cities: [TransitCity] = []
    var routes: [TransitRoute] = []
    var loading: LoadingState = .idle
    var query = ""
    /// The lines and stops; nil until loaded. Without it the list still works.
    var map: TransitMap?
    var mapLoading: LoadingState = .idle
    /// The stops near the person, the nearest first; nil until they ask.
    var nearby: [TransitNearby<TransitMap.Stop>]?
    /// The one position the person gave for the nearby stops.
    var position: Position?
    var nearbyStatus: NearbyStatus = .idle

    init(cityID: String, nameAr: String) {
      self.cityID = cityID
      self.nameAr = nameAr
    }

    var city: TransitCity? {
      cities.first { $0.id == cityID }
    }

    /// The cities drawn on one map with this one (Damascus and Rif Dimashq).
    var mapGroup: [String] {
      city?.mapGroup ?? [cityID]
    }

    /// The matching routes, in a section for each city of a shared map.
    var sections: [RouteSection] {
      let matching = routes.filter { $0.nameAr.matches(query) || ($0.nameEn ?? "").matches(query) }
      let shared = mapGroup.count > 1
      return TransitLogic.sections(matching, mapGroup: mapGroup).map { section in
        let title: String? = if shared {
          "\(section.cityID.map(name(of:)) ?? "مسارات أخرى") (\(section.routes.count))"
        } else {
          query.isEmpty ? nil : "الخطوط"
        }
        return RouteSection(id: section.cityID ?? "", title: title, routes: section.routes)
      }
    }

    var matchingStops: [TransitMap.Stop] {
      TransitLogic.stops(map?.stops ?? [], matching: query)
    }

    /// The map group's own note, as the website writes it.
    var sharedMapNote: String? {
      guard mapGroup.count > 1, let label = city?.mapGroupLabel else { return nil }
      return "تعرض هذه الخريطة خطوط \(label): \(mapGroup.map(name(of:)).joined(separator: " و")) معاً."
    }

    var routesKey: String {
      "transit/cities/\(cityID)/routes"
    }

    var mapKey: String {
      "transit/cities/\(cityID)/map-data"
    }

    func name(of id: String) -> String {
      cities.first { $0.id == id }?.nameAr ?? id
    }

    /// Forgets the requests a move to another stack cancelled.
    mutating func abandonInFlight() {
      loading.abandonInFlight()
      mapLoading.abandonInFlight()
      if nearbyStatus == .locating {
        nearbyStatus = .idle
      }
    }
  }

  struct RouteSection: Equatable, Identifiable {
    let id: String
    let title: String?
    let routes: [TransitRoute]
  }

  struct Position: Equatable {
    let latitude: Double
    let longitude: Double
  }

  enum NearbyStatus: Equatable {
    case idle
    case locating
    case failed(String)
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case retryTapped
    case citiesLoaded([TransitCity])
    case loaded([TransitRoute])
    case mapLoaded(TransitMapData)
    case mapFailed
    case failed
    case nearbyTapped
    case located(latitude: Double, longitude: Double)
    case locationFailed(String)
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding:
        return .none

      case .task:
        // A map that failed, or that a move to another stack cancelled, is
        // asked for again when the screen appears. The routes then come from
        // the saved copy.
        guard state.loading != .loading, state.routes.isEmpty || state.map == nil else { return .none }
        return load(&state, force: false)

      case .retryTapped:
        return load(&state, force: true)

      case .citiesLoaded(let cities):
        state.cities = cities
        if let city = state.city {
          state.nameAr = city.nameAr
        }
        return .none

      case .loaded(let routes):
        state.loading = .idle
        state.routes = routes
        return .none

      case .mapLoaded(let data):
        state.map = TransitMap(data, palette: TransitMap.palette)
        state.mapLoading = .idle
        // A fresh map can move, add or remove stops: measure again from the
        // position the person gave.
        if let position = state.position {
          state.nearby = TransitLogic.nearby(state.map?.stops ?? [], latitude: position.latitude, longitude: position.longitude)
        }
        return .none

      case .mapFailed:
        state.mapLoading = .failed
        return .none

      case .failed:
        state.loading = .failed
        return .none

      case .nearbyTapped:
        guard state.map != nil, state.nearbyStatus != .locating else { return .none }
        state.nearbyStatus = .locating
        return .run { [location] send in
          // Stops within 500 m: a fix good to a kilometre, as Mishwar asks.
          let coordinate = try await location.current(1000)
          await send(.located(latitude: coordinate.latitude, longitude: coordinate.longitude))
        } catch: { error, send in
          await send(.locationFailed((error as? LocalizedError)?.errorDescription ?? LocationError.unavailable.errorDescription ?? ""))
        }

      case .located(let latitude, let longitude):
        // The map holds every stop of the city, so the nearby stops need no
        // request. NOTE: the API's nearby stops answer cannot be used: its
        // generated type reads `coordinates` and `routes` as strings, and the
        // server sends arrays.
        state.nearbyStatus = .idle
        state.position = Position(latitude: latitude, longitude: longitude)
        state.nearby = TransitLogic.nearby(state.map?.stops ?? [], latitude: latitude, longitude: longitude)
        return .none

      case .locationFailed(let message):
        state.nearbyStatus = .failed(message)
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool) -> Effect<Action> {
    state.loading = .loading
    state.mapLoading = .loading
    let cityID = state.cityID
    return .merge(
      .cached(state.routesKey, policy: .daily, force: force) { [apiClient] in
        try await apiClient.transitRoutes(cityID)
      } loaded: {
        .loaded($0)
      } failed: {
        .failed
      },
      // The city list gives a linked city its name and its shared map. The
      // list screen keeps the same answer.
      .cached("transit/cities", policy: .daily, force: force) { [apiClient] in
        try await apiClient.transitCities()
      } loaded: {
        .citiesLoaded($0)
      } failed: {
        .citiesLoaded([])
      },
      .cached(state.mapKey, policy: .daily, force: force) { [apiClient] in
        try await apiClient.transitMap(cityID)
      } loaded: {
        .mapLoaded($0)
      } failed: {
        .mapFailed
      }
    )
  }
}

// MARK: - View

struct TransitCityView: View {
  @Bindable var store: StoreOf<TransitCityFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.routes.isEmpty, emptyTitle: "لا توجد خطوط متاحة") {
      store.send(.retryTapped)
    } content: {
      let sections = store.sections
      let stops = store.matchingStops
      List {
        if store.map == nil {
          Section {
            TransitMapStatus(failed: store.mapLoading == .failed) { store.send(.retryTapped) }
          }
        }
        if store.query.isEmpty {
          overview
        } else {
          ForEach(stops) { stop in
            TransitStopSection(cityID: store.cityID, stop: stop, routes: store.routes)
          }
        }
        ForEach(sections) { section in
          Section {
            ForEach(section.routes, id: \.id) { route in
              NavigationLink(state: Route.State.transitRoute(TransitRouteFeature.State(cityID: store.cityID, routeID: route.id, route: route))) {
                TransitRouteRow(route: route)
              }
            }
          } header: {
            if let title = section.title {
              Text(title)
            }
          }
        }
      }
      .overlay {
        // Without the map the stops are unknown: the status row says why.
        if !store.query.isEmpty, store.map != nil, sections.isEmpty, stops.isEmpty {
          ContentUnavailableView.search(text: store.query)
        }
      }
      .searchable(text: $store.query, prompt: "ابحث عن خط أو موقف")
      .refreshable { await store.send(.retryTapped).finish() }
    }
    .navigationTitle(store.nameAr)
    .navigationBarTitleDisplayMode(.inline)
    .freshness(store.routesKey)
    .task { await store.send(.task).finish() }
  }

  @ViewBuilder
  private var overview: some View {
    if let map = store.map, !map.lines.isEmpty {
      let nearbyStops = store.nearby?.map(\.stop) ?? []
      let person = store.position.map { CLLocationCoordinate2D(latitude: $0.latitude, longitude: $0.longitude) }
      Section {
        TransitLinesMap(
          lines: map.lines,
          stops: nearbyStops,
          region: MKCoordinateRegion(fitting: nearbyStops.map(\.coordinate) + (person.map { [$0] } ?? []), minimumSpan: 0.01)
            ?? map.region(for: nil),
          person: person
        )
        .frame(height: 300)
        .listRowInsets(EdgeInsets())
      }
    }
    Section {
      if let note = store.sharedMapNote {
        Text(note).font(.subheadline).foregroundStyle(.secondary)
      }
      LabeledContent("عدد الخطوط", value: "\(store.routes.count)")
      if let governorate = GovernorateFacts.matching(store.cityID) ?? GovernorateFacts.matching(store.nameAr) {
        Link(destination: Site.baseURL.appending(path: "governorates/\(governorate.id)")) {
          Label("عن محافظة \(governorate.nameAr)", systemImage: "building.columns")
        }
      }
    } footer: {
      Text("اختر خطاً لعرض مساره ومواقفه وأجرته، أو ابحث عن خط أو موقف.")
    }
    if store.map != nil {
      nearbySection
    }
  }

  @ViewBuilder
  private var nearbySection: some View {
    let locating = store.nearbyStatus == .locating
    Section {
      Button {
        store.send(.nearbyTapped)
      } label: {
        HStack {
          Label(store.nearby == nil ? "أظهر المواقف القريبة" : "حدّث المواقف القريبة", systemImage: "location.fill")
          Spacer()
          if locating {
            ProgressView()
          }
        }
      }
      .disabled(locating)
      if case .failed(let message) = store.nearbyStatus {
        Label(message, systemImage: "exclamationmark.triangle").foregroundStyle(.orange)
      }
      if let nearby = store.nearby, nearby.isEmpty {
        Text("لا توجد مواقف في نطاق \(Int(TransitLogic.nearbyRadius)) متر").foregroundStyle(.secondary)
      }
    } header: {
      Text("مواقف قريبة منك")
    } footer: {
      Text("يُستخدم موقعك مرة واحدة لهذا البحث فقط، ولا يُحفظ.")
    }
    ForEach(store.nearby ?? [], id: \.stop.id) { item in
      TransitStopSection(cityID: store.cityID, stop: item.stop, metres: item.metres, routes: store.routes)
    }
  }
}
