@testable import SyrianZone
import ComposableArchitecture
import CoreLocation
import Foundation
import Testing

/// The transit screens on a small map in the API's own shape, with a fake
/// API client and response cache.
struct TransitFeatureTests {
  private static let now = Date(timeIntervalSince1970: 1_796_000_000)

  /// The stop no route serves, as the map lists it.
  private static let unservedStop = """
  ,
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": [36.2765, 33.5139]},
         "properties": {"id": "unserved", "nameAr": "بلا خط", "routeIds": []}}
  """

  /// Two routes with a line. "r3" has stops and a fare but no line: the
  /// server publishes a route approved without one. Without the unserved
  /// stop, it is a refreshed map that dropped it.
  private func mapData(withUnserved: Bool = true) throws -> TransitMapData {
    let json = """
    {
      "routes": {"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": {"type": "LineString", "coordinates": [[36.2765, 33.5138], [36.2765, 33.5168]]},
         "properties": {"id": "r1", "nameAr": "خط المزة", "nameEn": null, "colorIndex": 1, "priceOld": null, "priceNew": 3000}},
        {"type": "Feature", "geometry": {"type": "LineString", "coordinates": [[36.28, 33.51], [36.29, 33.52]]},
         "properties": {"id": "r2", "nameAr": "خط برزة", "nameEn": "Barzeh", "colorIndex": 2, "priceOld": 2500, "priceNew": 25}}
      ]},
      "stops": {"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": [36.2765, 33.5168]},
         "properties": {"id": "far", "nameAr": "بعيد", "routeIds": ["r1", "r3"]}},
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": [36.2765, 33.5148]},
         "properties": {"id": "near", "nameAr": "قريب", "routeIds": ["r1", "r2"]}}\(withUnserved ? Self.unservedStop : "")
      ]}
    }
    """
    return try JSONDecoder().decode(TransitMapData.self, from: Data(json.utf8))
  }

  private func routes(_ ids: [String]) throws -> [TransitRoute] {
    let json = """
    [
      {"id": "r1", "cityId": "damascus", "nameAr": "خط المزة", "colorIndex": 1, "priceNew": 3000, "stopsCount": 2},
      {"id": "r2", "cityId": "damascus", "nameAr": "خط برزة", "nameEn": "Barzeh", "colorIndex": 2, "priceOld": 2500, "priceNew": 25, "stopsCount": 1},
      {"id": "r3", "cityId": "damascus", "nameAr": "خط بلا مسار", "colorIndex": 3, "priceNew": 4000, "stopsCount": 1}
    ]
    """
    return try JSONDecoder().decode([TransitRoute].self, from: Data(json.utf8)).filter { ids.contains($0.id) }
  }

  private func cityState() throws -> TransitCityFeature.State {
    var state = TransitCityFeature.State(cityID: "damascus", nameAr: "دمشق")
    state.map = try TransitMap(mapData(), palette: ["#e8a838", "#c44b4b", "#4a8fa8"])
    return state
  }

  // MARK: - City

  @Test
  @MainActor
  func theStopsNearThePersonComeFromTheMapNearestFirst() async throws {
    let state = try cityState()
    let store = TestStore(initialState: state) {
      TransitCityFeature()
    } withDependencies: {
      $0.location.current = { accuracy in
        // Stops within 500 m need a fix good to a kilometre.
        #expect(accuracy == 1000)
        return CLLocationCoordinate2D(latitude: 33.5138, longitude: 36.2765)
      }
    }
    store.exhaustivity = .off

    await store.send(.nearbyTapped)
    await store.receive(\.located)
    // The website lists a stop no route serves, too.
    #expect(store.state.nearby?.map(\.stop.id) == ["unserved", "near", "far"])
    #expect(store.state.nearby?.map(\.metres) == [11, 111, 334])
    #expect(store.state.position == TransitCityFeature.Position(latitude: 33.5138, longitude: 36.2765))
    #expect(store.state.nearbyStatus == .idle)
  }

  @Test
  @MainActor
  func aRefusedLocationSaysWhyAndFindsNothing() async throws {
    let state = try cityState()
    let store = TestStore(initialState: state) {
      TransitCityFeature()
    } withDependencies: {
      $0.location.current = { _ in throw LocationError.denied }
    }
    store.exhaustivity = .off

    await store.send(.nearbyTapped)
    await store.receive(\.locationFailed)
    #expect(store.state.nearbyStatus == .failed(LocationError.denied.errorDescription ?? ""))
    #expect(store.state.nearby == nil)
  }

  @Test
  @MainActor
  func aLinkedCityTakesItsNameAndSharedMapFromTheCityList() async throws {
    let json = """
    [
      {"id": "damascus", "nameAr": "دمشق", "nameEn": "Damascus", "status": "active", "zoom": 12, "center": [36.29, 33.51],
       "routeCount": 31, "mapGroup": ["damascus", "rif-dimashq"], "mapGroupLabel": "دمشق الكبرى"},
      {"id": "rif-dimashq", "nameAr": "ريف دمشق", "nameEn": "Rif Dimashq", "status": "active", "zoom": 11, "center": [36.4, 33.5],
       "routeCount": 14, "mapGroup": ["damascus", "rif-dimashq"], "mapGroupLabel": "دمشق الكبرى"}
    ]
    """
    let cities = try JSONDecoder().decode([TransitCity].self, from: Data(json.utf8))
    let store = TestStore(initialState: TransitCityFeature.State(cityID: "damascus", nameAr: "")) {
      TransitCityFeature()
    }
    store.exhaustivity = .off

    await store.send(.citiesLoaded(cities))
    #expect(store.state.nameAr == "دمشق")
    #expect(store.state.sharedMapNote == "تعرض هذه الخريطة خطوط دمشق الكبرى: دمشق وريف دمشق معاً.")
  }

  @Test
  @MainActor
  func aCityWithoutItsMapAsksForItWhenItAppearsAgain() async throws {
    // The routes arrived, then the map request was cancelled.
    var state = TransitCityFeature.State(cityID: "damascus", nameAr: "دمشق")
    state.routes = try routes(["r1", "r2"])
    let list = state.routes
    let data = try mapData()
    let store = TestStore(initialState: state) {
      TransitCityFeature()
    } withDependencies: {
      $0.date = .constant(Self.now)
      $0.apiClient.transitRoutes = { _ in list }
      $0.apiClient.transitCities = { [] }
      $0.apiClient.transitMap = { _ in data }
    }
    store.exhaustivity = .off

    await store.send(.task)
    await store.finish()
    // The store shows what effects sent only once they are received.
    await store.skipReceivedActions()
    #expect(store.state.map?.stops.count == 3)
    #expect(store.state.mapLoading == .idle)
  }

  @Test
  @MainActor
  func aCityMapThatFailsSaysSo() async throws {
    let list = try routes(["r1", "r2"])
    let store = TestStore(initialState: TransitCityFeature.State(cityID: "damascus", nameAr: "دمشق")) {
      TransitCityFeature()
    } withDependencies: {
      $0.date = .constant(Self.now)
      $0.apiClient.transitRoutes = { _ in list }
      $0.apiClient.transitCities = { [] }
      $0.apiClient.transitMap = { _ in throw URLError(.timedOut) }
    }
    store.exhaustivity = .off

    await store.send(.task)
    await store.finish()
    // The store shows what effects sent only once they are received.
    await store.skipReceivedActions()
    #expect(store.state.routes.count == 2)
    #expect(store.state.map == nil)
    #expect(store.state.mapLoading == .failed)
  }

  // MARK: - Route

  @Test
  @MainActor
  func aRouteWithoutALineStillShowsItsFareAndStops() async throws {
    let list = try routes(["r1", "r2", "r3"])
    let data = try mapData()
    let store = TestStore(initialState: TransitRouteFeature.State(cityID: "damascus", routeID: "r3")) {
      TransitRouteFeature()
    } withDependencies: {
      $0.date = .constant(Self.now)
      $0.apiClient.transitRoutes = { _ in list }
      $0.apiClient.transitMap = { _ in data }
    }
    store.exhaustivity = .off

    await store.send(.task)
    await store.finish()
    // The store shows what effects sent only once they are received.
    await store.skipReceivedActions()
    #expect(store.state.nameAr == "خط بلا مسار")
    #expect(store.state.route?.priceNew == 4000)
    #expect(store.state.line == nil)
    #expect(store.state.stops.map(\.id) == ["far"])
    #expect(store.state.loading == .idle)
    #expect(!store.state.forced)
  }

  @Test
  @MainActor
  func aRouteMissingFromTheSavedListIsAskedForOnceBeforeItIsNotFound() async throws {
    let saved = try JSONEncoder().encode(routes(["r1"]))
    let fresh = try routes(["r1", "r2"])
    let data = try mapData()
    let fetches = LockIsolated(0)
    let store = TestStore(initialState: TransitRouteFeature.State(cityID: "damascus", routeID: "r2")) {
      TransitRouteFeature()
    } withDependencies: {
      $0.date = .constant(Self.now)
      // Saved an hour ago: too young for the daily policy to ask again.
      $0.responseCache.load = { key in
        key.hasSuffix("/routes") ? ResponseCache.Entry(data: saved, savedAt: Self.now.addingTimeInterval(-3600)) : nil
      }
      $0.apiClient.transitRoutes = { _ in
        fetches.withValue { $0 += 1 }
        return fresh
      }
      $0.apiClient.transitMap = { _ in data }
    }
    store.exhaustivity = .off

    await store.send(.task)
    await store.finish()
    // The store shows what effects sent only once they are received.
    await store.skipReceivedActions()
    #expect(fetches.value == 1)
    #expect(store.state.route?.id == "r2")
    #expect(store.state.loading == .idle)
  }

  @Test
  @MainActor
  func aRouteTheServerDoesNotHaveIsNotFoundAfterOneFreshRequest() async throws {
    let saved = try JSONEncoder().encode(routes(["r1"]))
    let fresh = try routes(["r1"])
    let data = try mapData()
    let fetches = LockIsolated(0)
    let store = TestStore(initialState: TransitRouteFeature.State(cityID: "damascus", routeID: "gone")) {
      TransitRouteFeature()
    } withDependencies: {
      $0.date = .constant(Self.now)
      $0.responseCache.load = { key in
        key.hasSuffix("/routes") ? ResponseCache.Entry(data: saved, savedAt: Self.now.addingTimeInterval(-3600)) : nil
      }
      $0.apiClient.transitRoutes = { _ in
        fetches.withValue { $0 += 1 }
        return fresh
      }
      $0.apiClient.transitMap = { _ in data }
    }
    store.exhaustivity = .off

    await store.send(.task)
    await store.finish()
    // The store shows what effects sent only once they are received.
    await store.skipReceivedActions()
    #expect(fetches.value == 1)
    #expect(store.state.route == nil)
    #expect(store.state.forced)
    // Not found, and not loading: the screen shows its retry button.
    #expect(store.state.loading == .idle)
  }

  @Test
  @MainActor
  func aRouteTheServerNoLongerListsIsNotFound() async throws {
    // Opened from a city list that still had it; the server has removed it.
    let opened = try #require(routes(["r2"]).first)
    let fresh = try routes(["r1"])
    let data = try mapData()
    let store = TestStore(initialState: TransitRouteFeature.State(cityID: "damascus", routeID: "r2", route: opened)) {
      TransitRouteFeature()
    } withDependencies: {
      $0.date = .constant(Self.now)
      $0.apiClient.transitRoutes = { _ in fresh }
      $0.apiClient.transitMap = { _ in data }
    }
    store.exhaustivity = .off

    await store.send(.task)
    await store.finish()
    await store.skipReceivedActions()
    #expect(store.state.route == nil)
    #expect(store.state.loading == .idle)
  }

  @Test
  func aRouteMovedDuringAFreshRequestMayAskAgain() {
    var state = TransitRouteFeature.State(cityID: "damascus", routeID: "r2")
    state.loading = .loading
    state.forced = true
    // A wider window moves the screen into another stack and cancels it.
    guard case .transitRoute(let moved) = Route.State.transitRoute(state).abandoningInFlightWork() else {
      Issue.record("the route screen is no longer a route screen")
      return
    }
    #expect(!moved.forced)
    #expect(moved.loading == .idle)
  }

  @Test
  @MainActor
  func theNearbyStopsFollowARefreshedMap() async throws {
    var state = try cityState()
    state.position = TransitCityFeature.Position(latitude: 33.5138, longitude: 36.2765)
    state.nearby = TransitLogic.nearby(state.map?.stops ?? [], latitude: 33.5138, longitude: 36.2765)
    // The refreshed map no longer has the stop no route served.
    let data = try mapData(withUnserved: false)
    let store = TestStore(initialState: state) {
      TransitCityFeature()
    }
    store.exhaustivity = .off

    await store.send(.mapLoaded(data))
    #expect(store.state.nearby?.map(\.stop.id) == ["near", "far"])
  }
}
