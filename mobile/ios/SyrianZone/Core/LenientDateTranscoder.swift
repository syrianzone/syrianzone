import Foundation
import OpenAPIRuntime

/// Reads the dates the API actually sends. Laravel writes timestamps with
/// microseconds (`2026-11-21T13:11:27.000000Z`), which the runtime's default
/// ISO-8601 transcoder rejects, failing the whole response; this accepts plain,
/// millisecond and microsecond forms, with `Z` or an offset.
struct LenientDateTranscoder: DateTranscoder {
  func encode(_ date: Date) throws -> String {
    date.formatted(.iso8601)
  }

  func decode(_ string: String) throws -> Date {
    if let date = try? Date(string, strategy: .iso8601) {
      return date
    }
    if let date = Self.trimmedFraction(string).flatMap({ try? Date($0, strategy: Self.fractional) }) {
      return date
    }
    throw DecodingError.dataCorrupted(.init(codingPath: [], debugDescription: "Unrecognised date: \(string)"))
  }

  /// For dates read outside a generated response (a stored token's expiry).
  static func parse(_ string: String) -> Date? {
    try? LenientDateTranscoder().decode(string)
  }

  private static let fractional = Date.ISO8601FormatStyle(includingFractionalSeconds: true)

  /// Cuts a fraction longer than three digits to three, which the format style reads.
  private static func trimmedFraction(_ string: String) -> String? {
    guard let dot = string.firstIndex(of: ".") else { return nil }
    let digits = string[string.index(after: dot)...].prefix { $0.isNumber }
    let rest = string[string.index(after: dot)...].dropFirst(digits.count)
    return String(string[...dot]) + digits.prefix(3).padding(toLength: 3, withPad: "0", startingAt: 0) + rest
  }
}
