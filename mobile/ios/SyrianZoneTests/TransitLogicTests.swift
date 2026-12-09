@testable import SyrianZone
import Foundation
import Testing

/// The website's transit rules. The palette cases are the website's own
/// (`Pages/Transit/_lib/mapColors.test.ts`). The others pin what its landing
/// page, its city sidebar and `TransitNetwork` do, on the live city list of
/// 2026-12-02.
struct TransitLogicTests {
  private struct City: TransitRankedCity {
    let id: String
    var status = "active"
    let routeCount: Int
  }

  private struct Line: TransitCityRoute {
    let id: String
    let cityId: String
  }

  private struct Stop: TransitPlacedStop {
    let nameAr: String
    let latitude: Double
    var longitude = 36.2765
    var routeIDs = ["route"]
  }

  // MARK: - Palette

  @Test
  func aStoredIndexMapsToItsPaletteColourInOrder() {
    #expect((0..<8).map { TransitLogic.paletteSlot($0, count: 8) } == Array(0..<8))
  }

  @Test
  func anIndexPastThePaletteWrapsForEveryIndexTheServerAccepts() {
    #expect(TransitLogic.paletteSlot(8, count: 8) == 0)
    #expect(TransitLogic.paletteSlot(11, count: 8) == 3)
    // `color_index_max` in resources/data/transit.json is 20.
    #expect((0...20).allSatisfy { (0..<8).contains(TransitLogic.paletteSlot($0, count: 8)) })
  }

  @Test
  func aMissingOrNegativeIndexFallsBackAsTheWebsiteDoes() {
    #expect(TransitLogic.paletteSlot(nil, count: 8) == 0)
    #expect(TransitLogic.paletteSlot(-3, count: 8) == 3)
    #expect(TransitLogic.paletteSlot(5, count: 0) == 0)
  }

  // MARK: - Landing

  @Test
  func theLandingListsActiveCitiesWithTheMostRoutesFirst() {
    let counts = [
      ("aleppo", 19),
      ("damascus", 31),
      ("daraa", 1),
      ("deir-ezzor", 5),
      ("hama", 32),
      ("hasakah", 1),
      ("homs", 7),
      ("idlib", 1),
      ("latakia", 1),
      ("quneitra", 0),
      ("raqqa", 2),
      ("rif-dimashq", 14),
      ("suwayda", 0),
      ("tartous", 11)
    ]
    let cities = counts.map { City(id: $0.0, routeCount: $0.1) } + [City(id: "palmyra", status: "coming_soon", routeCount: 3)]
    #expect(TransitLogic.landing(cities).map(\.id) == [
      "hama",
      "damascus",
      "aleppo",
      "rif-dimashq",
      "tartous",
      "homs",
      "deir-ezzor",
      "raqqa",
      "daraa",
      "hasakah",
      "idlib",
      "latakia",
      "quneitra",
      "suwayda"
    ])
  }

  @Test
  func aCityOpensWhenItIsActiveAndHasRoutes() {
    #expect(City(id: "hama", routeCount: 32).isReady)
    #expect(!City(id: "quneitra", routeCount: 0).isReady)
    #expect(!City(id: "palmyra", status: "coming_soon", routeCount: 3).isReady)
  }

  // MARK: - Route sections

  @Test
  func aSharedMapListsEachCityInTheMapsOrderThenTheOthers() {
    let routes = [Line(id: "d1", cityId: "damascus"), Line(id: "r1", cityId: "rif-dimashq"), Line(id: "d2", cityId: "damascus"), Line(id: "h1", cityId: "hama")]
    let sections = TransitLogic.sections(routes, mapGroup: ["damascus", "rif-dimashq"])
    #expect(sections.map(\.cityID) == ["damascus", "rif-dimashq", nil])
    #expect(sections.map { $0.routes.map(\.id) } == [["d1", "d2"], ["r1"], ["h1"]])
  }

  @Test
  func aSharedMapLeavesOutACityWithoutRoutes() {
    let sections = TransitLogic.sections([Line(id: "r1", cityId: "rif-dimashq")], mapGroup: ["damascus", "rif-dimashq"])
    #expect(sections.map(\.cityID) == ["rif-dimashq"])
  }

  @Test
  func aMapOfOneCityIsOneList() {
    let routes = [Line(id: "a1", cityId: "aleppo"), Line(id: "a2", cityId: "aleppo")]
    #expect(TransitLogic.sections(routes, mapGroup: ["aleppo"]).map { $0.routes.map(\.id) } == [["a1", "a2"]])
    #expect(TransitLogic.sections([Line](), mapGroup: ["aleppo"]).isEmpty)
  }

  // MARK: - Stop search

  @Test
  func aSearchFindsServedStopsByTheirFoldedName() {
    let stops = [
      Stop(nameAr: "ساحة الأمويين", latitude: 33.51),
      Stop(nameAr: "موقف أحمد", latitude: 33.52),
      Stop(nameAr: "موقف احمد القديم", latitude: 33.53, routeIDs: [])
    ]
    #expect(TransitLogic.stops(stops, matching: "احمد").map(\.nameAr) == ["موقف أحمد"])
    #expect(TransitLogic.stops(stops, matching: "ساحه").map(\.nameAr) == ["ساحة الأمويين"])
    #expect(TransitLogic.stops(stops, matching: "  ").isEmpty)
  }

  @Test
  func aSearchAnswersByNameAndAtMostFiftyStops() {
    let stops = [Stop(nameAr: "موقف ب", latitude: 33.51), Stop(nameAr: "موقف أ", latitude: 33.52)]
    #expect(TransitLogic.stops(stops, matching: "موقف").map(\.nameAr) == ["موقف أ", "موقف ب"])
    let many = (1...60).map { Stop(nameAr: "موقف \($0)", latitude: 33.5) }
    #expect(TransitLogic.stops(many, matching: "موقف").count == 50)
  }

  // MARK: - Nearby

  @Test
  func aDegreeOfLatitudeIsItsLengthOnTheServersSphere() {
    #expect(abs(TransitLogic.metres(0, 0, 1, 0) - 111_195.08) < 0.5)
    #expect(TransitLogic.metres(33.5138, 36.2765, 33.5138, 36.2765) == 0)
  }

  @Test
  func theNearbyStopsAreEveryStopInTheRadiusNearestFirst() {
    // Umayyad Square, and a stop the server answered 671 m away from it.
    let stops = [
      Stop(nameAr: "B", latitude: 33.5168),
      Stop(nameAr: "C", latitude: 33.50866535184842, longitude: 36.280300857601674),
      Stop(nameAr: "D", latitude: 33.5143, routeIDs: []),
      Stop(nameAr: "A", latitude: 33.5148)
    ]
    let nearby = TransitLogic.nearby(stops, latitude: 33.5138, longitude: 36.2765)
    // D has no route. The website lists it all the same.
    #expect(nearby.map(\.stop.nameAr) == ["D", "A", "B"])
    #expect(nearby.map(\.metres) == [56, 111, 334])
    #expect(TransitLogic.nearby(stops, latitude: 33.5138, longitude: 36.2765, radius: 800).map(\.stop.nameAr) == ["D", "A", "B", "C"])
  }
}
