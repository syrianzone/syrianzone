import MapKit
import OpenAPIRuntime
import SwiftUI

extension Color {
  /// `#e8a838` → a colour; nil for anything else.
  init?(hex: String) {
    let digits = hex.trimmingCharacters(in: .whitespaces).trimmingCharacters(in: CharacterSet(charactersIn: "#"))
    guard digits.count == 6, let value = UInt32(digits, radix: 16) else { return nil }
    self.init(
      red: Double((value >> 16) & 0xFF) / 255,
      green: Double((value >> 8) & 0xFF) / 255,
      blue: Double(value & 0xFF) / 255
    )
  }
}

extension OpenAPIArrayContainer {
  /// A GeoJSON point (`[longitude, latitude]`) as a coordinate.
  var coordinate: CLLocationCoordinate2D? {
    let numbers = value.compactMap { ($0 as? Double) ?? ($0 as? Int).map(Double.init) }
    guard numbers.count >= 2 else { return nil }
    return CLLocationCoordinate2D(latitude: numbers[1], longitude: numbers[0])
  }
}

extension MKCoordinateRegion {
  /// The smallest region around `coordinates`, with a margin; nil for none.
  init?(fitting coordinates: [CLLocationCoordinate2D], margin: Double = 1.25, minimumSpan: Double = 0.02) {
    guard
      let minLat = coordinates.map(\.latitude).min(),
      let maxLat = coordinates.map(\.latitude).max(),
      let minLon = coordinates.map(\.longitude).min(),
      let maxLon = coordinates.map(\.longitude).max()
    else { return nil }
    self.init(
      center: CLLocationCoordinate2D(latitude: (minLat + maxLat) / 2, longitude: (minLon + maxLon) / 2),
      span: MKCoordinateSpan(
        latitudeDelta: max((maxLat - minLat) * margin, minimumSpan),
        longitudeDelta: max((maxLon - minLon) * margin, minimumSpan)
      )
    )
  }

  /// Syria as a whole, for maps of every place.
  static let syria = MKCoordinateRegion(
    center: CLLocationCoordinate2D(latitude: 34.8, longitude: 38.6),
    span: MKCoordinateSpan(latitudeDelta: 5.2, longitudeDelta: 6.4)
  )
}

/// Hands a point to Maps for directions.
enum MapsHandoff {
  static func open(_ coordinate: CLLocationCoordinate2D, name: String) {
    let item = MKMapItem(placemark: MKPlacemark(coordinate: coordinate))
    item.name = name
    item.openInMaps()
  }
}
