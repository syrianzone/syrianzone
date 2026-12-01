import ComposableArchitecture
import MapKit
import SwiftUI

/// A transit city's routes and their fares, with every route drawn on a map:
/// choosing a route highlights its line and shows its stops.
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
    /// The lines and stops, drawn above the list; nil until loaded (or when
    /// the city has no map yet, which leaves the list on its own).
    var map: TransitMap?
    var selectedRouteID: String?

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

    var routesKey: String {
      "transit/cities/\(cityID)/routes"
    }

    var mapKey: String {
      "transit/cities/\(cityID)/map-data"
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
    case mapLoaded(TransitMapData)
    case routeTapped(String)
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
        return load(&state, force: false)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let routes):
        state.loading = .idle
        state.routes = routes
        return .none

      case .mapLoaded(let data):
        state.map = TransitMap(data, palette: TransitMap.palette)
        return .none

      case .routeTapped(let id):
        state.selectedRouteID = state.selectedRouteID == id ? nil : id
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool) -> Effect<Action> {
    state.loading = .loading
    let cityID = state.cityID
    return .merge(
      .cached(state.routesKey, policy: .daily, force: force) { [apiClient] in
        try await apiClient.transitRoutes(cityID)
      } loaded: {
        .loaded($0)
      } failed: {
        .failed
      },
      // The map is a bonus over the list: without it the list still works.
      .cached(state.mapKey, policy: .daily, force: force) { [apiClient] in
        try await apiClient.transitMap(cityID)
      } loaded: {
        .mapLoaded($0)
      } failed: {
        .binding(.set(\.map, nil))
      }
    )
  }
}

// MARK: - Map model

/// A city's map, ready to draw: each route's line with its colour, and the
/// stops with the routes that serve them.
struct TransitMap: Equatable, Sendable {
  struct Line: Equatable, Identifiable, Sendable {
    let id: String
    let nameAr: String
    let colorHex: String
    let paths: [[CLLocationCoordinate2D]]

    static func == (lhs: Line, rhs: Line) -> Bool {
      lhs.id == rhs.id && lhs.colorHex == rhs.colorHex && lhs.paths.count == rhs.paths.count
    }
  }

  struct Stop: Equatable, Identifiable, Sendable {
    let id: String
    let nameAr: String
    let coordinate: CLLocationCoordinate2D
    let routeIDs: [String]

    static func == (lhs: Stop, rhs: Stop) -> Bool {
      lhs.id == rhs.id
    }
  }

  let lines: [Line]
  let stops: [Stop]

  /// The website's route palette (`resources/data/transit.json`), bundled.
  static let palette: [String] = Bundled.load("transit-palette")

  init(_ data: TransitMapData, palette: [String]) {
    lines = data.routes.features.map { feature in
      let coordinates = feature.geometry.coordinates
      let paths: [[CLLocationCoordinate2D]] = if let line = coordinates.value2 {
        [line.compactMap(Self.coordinate)]
      } else if let multi = coordinates.value3 {
        multi.map { $0.compactMap(Self.coordinate) }
      } else {
        []
      }
      let index = abs(feature.properties.colorIndex) % max(palette.count, 1)
      return Line(
        id: feature.properties.id,
        nameAr: feature.properties.nameAr,
        colorHex: palette.isEmpty ? "#888888" : palette[index],
        paths: paths.filter { $0.count > 1 }
      )
    }
    stops = data.stops.features.compactMap { feature in
      guard let coordinate = Self.coordinate(feature.geometry.coordinates) else { return nil }
      return Stop(id: feature.properties.id, nameAr: feature.properties.nameAr, coordinate: coordinate, routeIDs: feature.properties.routeIds ?? [])
    }
  }

  private static func coordinate(_ pair: [Double]) -> CLLocationCoordinate2D? {
    pair.count >= 2 ? CLLocationCoordinate2D(latitude: pair[1], longitude: pair[0]) : nil
  }

  func region(for routeID: String?) -> MKCoordinateRegion? {
    let chosen = routeID.map { id in lines.filter { $0.id == id } } ?? lines
    let points = chosen.flatMap { $0.paths.flatMap(\.self) }
    // A chosen route is shown whole. The whole city is framed around the
    // median point, wide enough for the nearest 90% of points: an intercity
    // route (Damascus has one to Hama) would otherwise zoom out to half the
    // country.
    guard routeID == nil, points.count > 50 else { return MKCoordinateRegion(fitting: points) }
    let latitudes = points.map(\.latitude).sorted()
    let longitudes = points.map(\.longitude).sorted()
    let center = CLLocationCoordinate2D(latitude: latitudes[latitudes.count / 2], longitude: longitudes[longitudes.count / 2])
    let distances = points.map { max(abs($0.latitude - center.latitude), abs($0.longitude - center.longitude)) }.sorted()
    let reach = distances[distances.count * 9 / 10]
    return MKCoordinateRegion(fitting: [
      CLLocationCoordinate2D(latitude: center.latitude - reach, longitude: center.longitude - reach),
      CLLocationCoordinate2D(latitude: center.latitude + reach, longitude: center.longitude + reach)
    ], margin: 1.1)
  }
}

struct TransitCityView: View {
  @Bindable var store: StoreOf<TransitCityFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.routes.isEmpty, emptyTitle: "لا توجد خطوط بعد") {
      store.send(.retryTapped)
    } content: {
      let sections = store.sections
      List {
        if let map = store.map, !map.lines.isEmpty {
          Section {
            TransitRouteMap(map: map, selectedRouteID: store.selectedRouteID) { store.send(.routeTapped($0)) }
              .frame(height: 300)
              .listRowInsets(EdgeInsets())
          } footer: {
            if let id = store.selectedRouteID, let line = map.lines.first(where: { $0.id == id }) {
              Text("\(line.nameAr) · \(map.stops.count { $0.routeIDs.contains(id) }) موقف")
            } else {
              Text("اختر خطاً لإبرازه وعرض مواقفه.")
            }
          }
        }
        ForEach(sections) { section in
          Section {
            ForEach(section.routes, id: \.id) { route in
              Button {
                store.send(.routeTapped(route.id))
              } label: {
                TransitRouteRow(route: route, color: store.map?.lines.first { $0.id == route.id }.flatMap { Color(hex: $0.colorHex) })
              }
              .buttonStyle(.plain)
              .listRowBackground(store.selectedRouteID == route.id ? Color.accentColor.opacity(0.15) : nil)
              .accessibilityAddTraits(store.selectedRouteID == route.id ? .isSelected : [])
              .accessibilityHint(store.map == nil ? "" : "يبرز الخط على الخريطة")
            }
          } header: {
            if sections.count > 1 {
              Text(section.title)
            }
          }
        }
      }
      .searchable(text: $store.query, prompt: "ابحث عن خط")
      .refreshable { await store.send(.retryTapped).finish() }
    }
    .navigationTitle(store.nameAr)
    .navigationBarTitleDisplayMode(.inline)
    .freshness(store.routesKey)
    .task { await store.send(.task).finish() }
  }
}

/// Every route as a coloured line; the chosen one drawn thicker over faded
/// others, with its stops. The camera follows the choice.
private struct TransitRouteMap: View {
  let map: TransitMap
  let selectedRouteID: String?
  let select: (String) -> Void
  @State private var position: MapCameraPosition = .automatic

  var body: some View {
    Map(position: $position) {
      ForEach(map.lines) { line in
        let color = Color(hex: line.colorHex) ?? .accentColor
        let isSelected = line.id == selectedRouteID
        let faded = selectedRouteID != nil && !isSelected
        ForEach(line.paths.indices, id: \.self) { index in
          MapPolyline(coordinates: line.paths[index])
            .stroke(color.opacity(faded ? 0.25 : 1), style: StrokeStyle(lineWidth: isSelected ? 6 : 3, lineCap: .round, lineJoin: .round))
        }
      }
      if let id = selectedRouteID {
        ForEach(map.stops.filter { $0.routeIDs.contains(id) }) { stop in
          Annotation(stop.nameAr, coordinate: stop.coordinate, anchor: .center) {
            Circle()
              .fill(.white)
              .stroke(Color.accentColor, lineWidth: 2)
              .frame(width: 10, height: 10)
          }
          .annotationTitles(.hidden)
        }
      }
    }
    .mapStyle(.standard(pointsOfInterest: .excludingAll))
    .onAppear { fit(animated: false) }
    .onChange(of: selectedRouteID) { fit(animated: true) }
    .accessibilityLabel("خريطة خطوط النقل")
  }

  private func fit(animated: Bool) {
    guard let region = map.region(for: selectedRouteID) else { return }
    if animated {
      withAnimation { position = .region(region) }
    } else {
      position = .region(region)
    }
  }
}

private struct TransitRouteRow: View {
  let route: TransitRoute
  var color: Color?

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      HStack(spacing: 8) {
        if let color {
          Capsule().fill(color).frame(width: 4, height: 18).accessibilityHidden(true)
        }
        Text(route.nameAr).font(.body.weight(.medium))
      }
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
