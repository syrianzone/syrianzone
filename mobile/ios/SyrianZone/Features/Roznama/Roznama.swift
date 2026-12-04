import ComposableArchitecture
import Foundation

// MARK: - Governorates

/// The fourteen governorates, in the API's slugs and the web picker's order
/// (`resources/data/governorates.json`). The Roznama's prayer times, weather
/// and events are all asked for by governorate.
enum SyrianGovernorate: String, CaseIterable, Codable, Identifiable, Sendable {
  case damascus
  case ruralDamascus = "rural-damascus"
  case aleppo
  case homs
  case hama
  case latakia
  case tartus
  case deirEzZor = "deir-ez-zor"
  case idlib
  case daraa
  case quneitra
  case sweida
  case hasakah
  case raqqa

  var id: String {
    rawValue
  }

  var nameAr: String {
    switch self {
    case .damascus: "دمشق"
    case .ruralDamascus: "ريف دمشق"
    case .aleppo: "حلب"
    case .homs: "حمص"
    case .hama: "حماة"
    case .latakia: "اللاذقية"
    case .tartus: "طرطوس"
    case .idlib: "إدلب"
    case .deirEzZor: "دير الزور"
    case .raqqa: "الرقة"
    case .hasakah: "الحسكة"
    case .daraa: "درعا"
    case .sweida: "السويداء"
    case .quneitra: "القنيطرة"
    }
  }

  /// The Arabic name for an event's F3alia province code (`LATTAKIA`).
  static func nameAr(forEventProvince province: String) -> String? {
    let codes: [String: SyrianGovernorate] = [
      "DAMASCUS": .damascus,
      "ALEPPO": .aleppo,
      "HOMS": .homs,
      "HAMA": .hama,
      "LATTAKIA": .latakia,
      "TARTOUS": .tartus,
      "DEIR_EZ_ZOR": .deirEzZor,
      "IDLIB": .idlib,
      "DARAA": .daraa,
      "QUNEITRA": .quneitra,
      "AS_SUWAYDA": .sweida,
      "HASAKEH": .hasakah,
      "RAQQA": .raqqa
    ]
    return codes[province]?.nameAr
  }
}

extension SharedKey where Self == AppStorageKey<SyrianGovernorate>.Default {
  /// The governorate the Roznama shows prayer times, weather and events for.
  static var roznamaGovernorate: Self {
    Self[.appStorage("roznamaGovernorate"), default: .damascus]
  }
}

extension SharedKey where Self == AppStorageKey<Int>.Default {
  /// The prayer calculation method: a fiqh choice the person makes, never a
  /// silent default (the web's rule too).
  static var prayerMethod: Self {
    Self[.appStorage("prayerMethod"), default: RoznamaData.shared.prayer.defaultMethod]
  }
}

extension SharedKey where Self == AppStorageKey<Bool>.Default {
  static var hidePassedHolidays: Self {
    Self[.appStorage("hidePassedHolidays"), default: false]
  }
}

// MARK: - Weather

enum WeatherSymbols {
  /// An OpenWeather icon code (`04n`) as an SF Symbol.
  static func current(_ icon: String) -> String {
    let night = icon.hasSuffix("n")
    switch icon.prefix(2) {
    case "01": return night ? "moon.stars.fill" : "sun.max.fill"
    case "02": return night ? "cloud.moon.fill" : "cloud.sun.fill"
    case "03", "04": return "cloud.fill"
    case "09": return "cloud.drizzle.fill"
    case "10": return "cloud.rain.fill"
    case "11": return "cloud.bolt.rain.fill"
    case "13": return "snowflake"
    case "50": return "cloud.fog.fill"
    default: return "cloud.fill"
    }
  }

  /// A WMO weather code (the forecast's) as an SF Symbol.
  static func forecast(_ code: Int) -> String {
    switch code {
    case 0: "sun.max.fill"
    case 1, 2: "cloud.sun.fill"
    case 3: "cloud.fill"
    case 45, 48: "cloud.fog.fill"
    case 51...57: "cloud.drizzle.fill"
    case 61...67: "cloud.rain.fill"
    case 71...77, 85, 86: "cloud.snow.fill"
    case 80...82: "cloud.heavyrain.fill"
    case 95...99: "cloud.bolt.rain.fill"
    default: "cloud.fill"
    }
  }
}
