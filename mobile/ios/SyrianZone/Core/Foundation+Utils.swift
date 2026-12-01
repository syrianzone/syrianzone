import Foundation

/// Where a screen's remote data stands. Loaded data lives next to it in the
/// feature's state, so a failed refresh keeps showing what was already there.
enum LoadingState: Equatable {
  case idle
  case loading
  case failed

  /// Forgets a request that can no longer answer: its effect was cancelled
  /// (the screen moved to another stack), so the screen asks again when it
  /// next appears instead of waiting forever.
  mutating func abandonInFlight() {
    if self == .loading {
      self = .idle
    }
  }
}

extension String {
  /// Matches the way the website's search does: both sides normalised with
  /// `normalizedArabic`, so أحمد finds احمد and مدرسة finds مدرسه.
  func matches(_ query: String) -> Bool {
    let needle = query.normalizedArabic
    return needle.isEmpty || normalizedArabic.contains(needle)
  }

  /// The web's `normalizeArabic` (resources/js/Lib/arabic.ts): lowercased, no
  /// harakat or tatweel, one alef, ه for ة, ي for ى and ئ, و for ؤ, no
  /// apostrophes, dashes as spaces, transliteration marks folded, single spaces.
  var normalizedArabic: String {
    var result = ""
    result.reserveCapacity(count)
    for scalar in lowercased().trimmingCharacters(in: .whitespacesAndNewlines).unicodeScalars {
      switch scalar.value {
      case 0x064B...0x065F, 0x0670, 0x0640: continue
      case 0x0623, 0x0625, 0x0622, 0x0671: result.append("ا")
      case 0x0629: result.append("ه")
      case 0x0649, 0x0626: result.append("ي")
      case 0x0624: result.append("و")
      case 0x0027, 0x0060, 0x2019, 0x2018: continue
      case 0x002D, 0x2010...0x2015: result.append(" ")
      default:
        if let folded = Self.latinFold[scalar] {
          result.append(folded)
        } else {
          result.unicodeScalars.append(scalar)
        }
      }
    }
    return result.split(whereSeparator: \.isWhitespace).joined(separator: " ")
  }

  private static let latinFold: [Unicode.Scalar: String] = [
    "ḥ": "h",
    "ẖ": "h",
    "ḫ": "h",
    "ḩ": "h",
    "ş": "s",
    "ṣ": "s",
    "ţ": "t",
    "ṭ": "t",
    "ā": "a",
    "ū": "u",
    "ī": "i"
  ]
}

extension String? {
  /// `nil` for a missing or blank string, so views can skip empty rows.
  var nonEmpty: String? {
    guard let self, !self.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
    return self
  }
}
