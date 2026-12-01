import CoreLocation
import Foundation

/// The governorates table (`resources/data/governorates.json`), bundled: names,
/// pcodes, centres, and the spellings datasets use for them.
struct GovernorateFacts: Decodable, Identifiable, Sendable {
  let id: String
  let nameAr: String
  let nameEn: String
  let datasetNameEn: String
  let pcode: String
  let lat: Double
  let lng: Double
  let aliases: [String]

  static let all: [GovernorateFacts] = Bundled.load("governorates")

  var center: CLLocationCoordinate2D {
    CLLocationCoordinate2D(latitude: lat, longitude: lng)
  }

  var governorate: SyrianGovernorate? {
    SyrianGovernorate(rawValue: id)
  }

  /// The governorate a dataset means by `name` (`Ar Raqqah`, `Dar`a`, `Ḩamāh`…).
  static func matching(_ name: String) -> GovernorateFacts? {
    let key = normalize(name)
    return all.first { facts in
      ([facts.id, facts.nameEn, facts.datasetNameEn, facts.nameAr] + facts.aliases).contains { normalize($0) == key }
    }
  }

  /// Lowercased, without Latin diacritics, apostrophes, dashes or spaces.
  private static func normalize(_ text: String) -> String {
    text.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "en"))
      .filter(\.isLetter)
  }
}
