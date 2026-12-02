@testable import SyrianZone
import ComposableArchitecture
import CoreLocation
import Foundation
import Testing

/// The transit screens on a small map in the API's own shape.
struct TransitFeatureTests {
  private func mapData() throws -> TransitMapData {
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
         "properties": {"id": "far", "nameAr": "بعيد", "routeIds": ["r1"]}},
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": [36.2765, 33.5148]},
         "properties": {"id": "near", "nameAr": "قريب", "routeIds": ["r1", "r2"]}},
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": [36.2765, 33.5139]},
         "properties": {"id": "unserved", "nameAr": "بلا خط", "routeIds": []}}
      ]}
    }
    """
    return try JSONDecoder().decode(TransitMapData.self, from: Data(json.utf8))
  }

  private func cityState() throws -> TransitCityFeature.State {
    var state = TransitCityFeature.State(cityID: "damascus", nameAr: "دمشق")
    state.map = try TransitMap(mapData(), palette: ["#e8a838", "#c44b4b", "#4a8fa8"])
    return state
  }

  @Test
  @MainActor
  func theStopsNearThePersonComeFromTheMapNearestFirst() async throws {
    let state = try cityState()
    let store = TestStore(initialState: state) {
      TransitCityFeature()
    } withDependencies: {
      $0.location.current = { CLLocationCoordinate2D(latitude: 33.5138, longitude: 36.2765) }
    }
    store.exhaustivity = .off

    await store.send(.nearbyTapped)
    await store.receive(\.located)
    #expect(store.state.nearby?.map(\.stop.id) == ["near", "far"])
    #expect(store.state.nearby?.map(\.metres) == [111, 334])
    #expect(store.state.nearbyStatus == .idle)
  }

  @Test
  @MainActor
  func aRefusedLocationSaysWhyAndFindsNothing() async throws {
    let state = try cityState()
    let store = TestStore(initialState: state) {
      TransitCityFeature()
    } withDependencies: {
      $0.location.current = { throw LocationError.denied }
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
  func aRouteScreenTakesItsNameFareAndStopsFromTheMap() async throws {
    let store = TestStore(initialState: TransitRouteFeature.State(cityID: "damascus", routeID: "r2")) {
      TransitRouteFeature()
    }
    store.exhaustivity = .off

    let data = try mapData()
    await store.send(.loaded(data))
    #expect(store.state.nameAr == "خط برزة")
    #expect(store.state.line?.priceNew == 25)
    #expect(store.state.line?.colorHex == "#4a8fa8")
    #expect(store.state.stops.map(\.id) == ["near"])
  }
}
