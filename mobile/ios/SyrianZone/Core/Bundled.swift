import Foundation

/// Data the website ships with its pages, copied into the app by
/// `scripts/generate.sh` (`Resources/*.json`), so these screens work offline
/// and cost nothing on the network.
enum Bundled {
  /// Decodes `Resources/<name>.json`. A missing or stale file is a build
  /// mistake (run scripts/generate.sh), not a runtime condition.
  static func load<Value: Decodable>(_ name: String, as type: Value.Type = Value.self) -> Value {
    guard
      let url = Bundle.main.url(forResource: name, withExtension: "json"),
      let data = try? Data(contentsOf: url)
    else {
      fatalError("Resources/\(name).json is missing; run scripts/generate.sh.")
    }
    do {
      let decoder = JSONDecoder()
      decoder.keyDecodingStrategy = .convertFromSnakeCase
      return try decoder.decode(Value.self, from: data)
    } catch {
      fatalError("Resources/\(name).json no longer matches the app: \(error)")
    }
  }
}
