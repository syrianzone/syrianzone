import Foundation

/// A pin typed as "lat, lng", as the website's place form takes a new
/// location. Decimal degrees only: the website also reads degree signs and
/// N/E letters, which a phone keyboard rarely types.
struct TypedCoordinate: Equatable, Sendable {
  let lat: Double
  let lng: Double

  enum Reading: Equatable, Sendable {
    case valid(TypedCoordinate)
    case invalid
    case outside
  }

  /// Syria's box, from `resources/data/syria.json`.
  static let latitudes = 32.0...37.5
  static let longitudes = 35.5...42.5

  static func read(_ text: String) -> Reading {
    let parts = text
      .replacingOccurrences(of: "،", with: ",")
      .split { $0 == "," || $0 == ";" || $0.isWhitespace }
    // A decimal comma would split one number in two, so it is refused here.
    guard
      parts.count == 2,
      parts.allSatisfy({ $0.allSatisfy { $0.isASCII && ($0.isNumber || $0 == "." || $0 == "-") } }),
      let lat = Double(parts[0]),
      let lng = Double(parts[1]),
      (-90...90).contains(lat),
      (-180...180).contains(lng)
    else { return .invalid }
    guard latitudes.contains(lat), longitudes.contains(lng) else { return .outside }
    return .valid(TypedCoordinate(lat: lat, lng: lng))
  }

  /// Five decimals, as the website prefills the field.
  static func text(lat: Double, lng: Double) -> String {
    String(format: "%.5f, %.5f", lat, lng)
  }
}
