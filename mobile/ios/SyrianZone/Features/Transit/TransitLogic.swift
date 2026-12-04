import Foundation

// The website's transit rules, kept free of SwiftUI and MapKit so that they
// run in tests off a Mac.

/// A city as the landing page ranks it (`TransitCity` conforms).
protocol TransitRankedCity {
  var status: String { get }
  var routeCount: Int { get }
}

extension TransitRankedCity {
  /// A city opens when it is active and has at least one route.
  var isReady: Bool {
    status == "active" && routeCount > 0
  }
}

/// A route as a city's list groups it (`TransitRoute` conforms).
protocol TransitCityRoute {
  var cityId: String { get }
}

/// A stop with its position and the routes that serve it (`TransitMap.Stop` conforms).
protocol TransitPlacedStop {
  var nameAr: String { get }
  var latitude: Double { get }
  var longitude: Double { get }
  var routeIDs: [String] { get }
}

/// The routes of one city of a shared map, or of the whole list.
struct TransitRouteSection<Item> {
  /// The city of a shared map the routes belong to; nil for the routes of
  /// any other city.
  let cityID: String?
  let routes: [Item]
}

/// A stop near the person, with its distance in whole metres.
struct TransitNearby<Stop> {
  let stop: Stop
  let metres: Int
}

extension TransitNearby: Equatable where Stop: Equatable {}
extension TransitNearby: Sendable where Stop: Sendable {}

enum TransitLogic {
  /// The radius of the website's nearby stops, in metres
  /// (`nearby_stops_radius_m` in `resources/data/transit.json`).
  static let nearbyRadius = 500.0

  /// The website's answer cap for a stop search (`TransitNetwork::SEARCH_LIMIT`).
  static let searchLimit = 50

  /// The landing page's cities: active ones only, the most routes first, so
  /// the cities with no route come last. Equals keep the API's order.
  static func landing<City: TransitRankedCity>(_ cities: [City]) -> [City] {
    cities.filter { $0.status == "active" }
      .enumerated()
      .sorted { ($0.element.routeCount, $1.offset) > ($1.element.routeCount, $0.offset) }
      .map(\.element)
  }

  /// A city's routes as the website lists them. A shared map (Damascus and
  /// Rif Dimashq) has a section for each of its cities in the map's order,
  /// then one for the routes of any other city. A map of one city is one list.
  static func sections<Item: TransitCityRoute>(_ routes: [Item], mapGroup: [String]) -> [TransitRouteSection<Item>] {
    guard mapGroup.count > 1 else {
      return routes.isEmpty ? [] : [TransitRouteSection(cityID: mapGroup.first, routes: routes)]
    }
    let members = mapGroup.map { id in TransitRouteSection(cityID: id, routes: routes.filter { $0.cityId == id }) }
    let others = TransitRouteSection(cityID: nil, routes: routes.filter { !mapGroup.contains($0.cityId) })
    return (members + [others]).filter { !$0.routes.isEmpty }
  }

  /// The stops a search finds, as the website's search does: only stops that
  /// a route serves, by name, at most `searchLimit`. An empty query finds none.
  static func stops<Stop: TransitPlacedStop>(_ stops: [Stop], matching query: String) -> [Stop] {
    guard !query.normalizedArabic.isEmpty else { return [] }
    let found = stops.filter { !$0.routeIDs.isEmpty && $0.nameAr.matches(query) }
    return Array(found.sorted { $0.nameAr < $1.nameAr }.prefix(searchLimit))
  }

  /// The stops within `radius` metres of a point, the nearest first. Like
  /// the website, this keeps a stop that no route serves.
  static func nearby<Stop: TransitPlacedStop>(
    _ stops: [Stop],
    latitude: Double,
    longitude: Double,
    radius: Double = nearbyRadius
  ) -> [TransitNearby<Stop>] {
    stops.compactMap { stop in
      let distance = metres(latitude, longitude, stop.latitude, stop.longitude)
      return distance <= radius ? TransitNearby(stop: stop, metres: Int(distance.rounded())) : nil
    }
    .sorted { $0.metres < $1.metres }
  }

  /// The distance between two points on the sphere MySQL's
  /// `ST_Distance_Sphere` uses, which the server's nearby stops measure with.
  static func metres(_ lat1: Double, _ lng1: Double, _ lat2: Double, _ lng2: Double) -> Double {
    let radians = Double.pi / 180
    let dLat = (lat2 - lat1) * radians
    let dLng = (lng2 - lng1) * radians
    let a = sin(dLat / 2) * sin(dLat / 2) + cos(lat1 * radians) * cos(lat2 * radians) * sin(dLng / 2) * sin(dLng / 2)
    return 2 * 6_370_986 * asin(min(1, sqrt(a)))
  }

  /// The palette slot of a route's `colorIndex`, the website's `getRouteColor`
  /// rule: the index wraps around the palette, and a missing one is the first.
  static func paletteSlot(_ colorIndex: Int?, count: Int) -> Int {
    guard let colorIndex, count > 0 else { return 0 }
    return Int(colorIndex.magnitude % UInt(count))
  }
}
