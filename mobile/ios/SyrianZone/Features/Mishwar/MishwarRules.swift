import Foundation

/// A point on the map, in degrees, as Mishwar's forms and links carry it.
struct PlacePoint: Codable, Hashable, Sendable {
  var lat: Double
  var lng: Double
}

/// What a `/mishwar?…` link names. The website's `Places/Index.tsx` reads
/// the same keys once, when the page loads.
enum MishwarLinkTarget: Equatable, Sendable {
  case place(Int)
  /// The add-a-place form at a point (`?add_lat=&add_lng=`).
  case adding(PlacePoint)
  /// One guide's places (`?guide=`).
  case guide(Int)
  /// The photo wall (`?view=grid`).
  case photos
  /// The map framed on a governorate (`?gov=`).
  case governorate(String)

  init?(query items: [URLQueryItem]) {
    let value = { (name: String) in items.first { $0.name == name }?.value }
    // Digits only, as the website's `/^\d+$/`: Swift's `Int` also reads "+7".
    let id = { (name: String) -> Int? in
      guard let text = value(name), !text.isEmpty, text.allSatisfy({ ("0"..."9").contains($0) }), let id = Int(text), id > 0 else { return nil }
      return id
    }
    if let place = id("place") {
      self = .place(place)
    } else if
      let lat = value("add_lat").flatMap({ Double($0) }),
      let lng = value("add_lng").flatMap({ Double($0) }),
      (-90...90).contains(lat),
      (-180...180).contains(lng) {
      self = .adding(PlacePoint(lat: lat, lng: lng))
    } else if let guide = id("guide") {
      self = .guide(guide)
    } else if value("view") == "grid" {
      self = .photos
    } else if let governorate = value("gov"), !governorate.isEmpty {
      self = .governorate(governorate)
    } else {
      return nil
    }
  }
}

/// The first field of the add-a-place form the server would refuse.
struct FormProblem: Equatable, Sendable {
  enum Field: Sendable {
    case location, name, category, description, photos
  }

  let field: Field
  let message: String
}

/// The coordinates field of a suggested edit.
enum EditedCoordinates: Equatable, Sendable {
  /// Left empty: the location is not part of the suggestion.
  case empty
  case point(PlacePoint)
  case unreadable
}

/// Mishwar's rules and wording that need no UI: the website's checks, so the
/// app refuses what the server would refuse, with the same Arabic.
enum MishwarRules {
  /// The box the server accepts a new place in (`resources/data/syria.json`).
  static func inSyria(_ point: PlacePoint) -> Bool {
    (32.0...37.5).contains(point.lat) && (35.5...42.5).contains(point.lng)
  }

  /// A typed position, as the website's search reads one (`parseLatLng` in
  /// `FilterBar.tsx`): "33.5, 36.3", "33.5 36.3", or with degrees and
  /// hemisphere letters in either order ("36,70764° E, 34,73192° N"). A
  /// comma decimal counts only beside a degree sign or a letter.
  static func coordinates(in text: String) -> PlacePoint? {
    let token = #"([NSEW])?\s*([+-]?[0-9]{1,3}(?:[.,][0-9]+)?)\s*°?\s*([NSEW])?"#
    guard
      let regex = try? Regex(#"^\s*"# + token + #"\s*(?:[,;]\s*|\s+)"# + token + #"\s*$"#).ignoresCase(),
      let match = try? regex.wholeMatch(in: text)
    else { return nil }
    let capture = { (index: Int) in match.output[index].substring.map(String.init) }
    guard let number1 = capture(2), let number2 = capture(5) else { return nil }
    let letters = [capture(1), capture(3), capture(4), capture(6)]
    let hasMarker = text.contains("°") || letters.contains { $0 != nil }
    let commaDecimal = [number1, number2].contains { $0.contains(",") }
    if commaDecimal, !hasMarker {
      return nil
    }
    func value(_ prefix: String?, _ suffix: String?, _ number: String) -> (value: Double, letter: String?)? {
      if prefix != nil, suffix != nil {
        return nil
      }
      let letter = (prefix ?? suffix)?.uppercased()
      if letter != nil, number.contains(where: { $0 == "+" || $0 == "-" }) {
        return nil
      }
      guard let parsed = Double(number.replacingOccurrences(of: ",", with: ".")) else { return nil }
      return (letter == "S" || letter == "W" ? -parsed : parsed, letter)
    }
    guard let first = value(letters[0], letters[1], number1), let second = value(letters[2], letters[3], number2) else { return nil }
    let axis = { (letter: String?) -> String? in
      switch letter {
      case "N", "S": "lat"
      case "E", "W": "lng"
      default: nil
      }
    }
    if let axis1 = axis(first.letter), axis1 == axis(second.letter) {
      return nil
    }
    let swapped = axis(first.letter) == "lng" || axis(second.letter) == "lat"
    let point = swapped ? PlacePoint(lat: second.value, lng: first.value) : PlacePoint(lat: first.value, lng: second.value)
    guard (-90...90).contains(point.lat), (-180...180).contains(point.lng) else { return nil }
    return point
  }

  /// The suggested-edit coordinates, read as the website reads them: two
  /// numbers split by commas or spaces.
  static func editedCoordinates(_ text: String) -> EditedCoordinates {
    let parts = text.split(whereSeparator: { $0 == "," || $0.isWhitespace })
    if parts.isEmpty {
      return .empty
    }
    guard parts.count == 2, let lat = Double(parts[0]), let lng = Double(parts[1]), lat.isFinite, lng.isFinite else { return .unreadable }
    return .point(PlacePoint(lat: lat, lng: lng))
  }

  static let coordinatesFormatHint = "أدخل الإحداثيات بصيغة: خط العرض، خط الطول (مثال: 33.51380, 36.27650)"

  /// A text's length after trimming, counted as the server's `mb_strlen`
  /// counts it: a letter with its harakat, or an emoji with its variation
  /// selector, counts as more than one. The form's counter shows this too.
  static func textLength(_ text: String) -> Int {
    text.trimmingCharacters(in: .whitespacesAndNewlines).unicodeScalars.count
  }

  /// The website's checks before it sends a new place (`SubmitSheet.tsx`),
  /// with the location first because the app asks for it first.
  static func problem(name: String, hasCategory: Bool, description: String, point: PlacePoint?, photoCount: Int) -> FormProblem? {
    let name = textLength(name)
    let description = textLength(description)
    guard let point else {
      return FormProblem(field: .location, message: "قرّب الخريطة وحرّكها حتى تقع العلامة على المكان")
    }
    if !inSyria(point) {
      return FormProblem(field: .location, message: "النقطة خارج حدود سوريا")
    }
    if name == 0 || name > 160 {
      return FormProblem(field: .name, message: "أدخل اسم المكان (160 حرفاً كحد أقصى)")
    }
    if !hasCategory {
      return FormProblem(field: .category, message: "اختر التصنيف")
    }
    if description < 20 || description > 1000 {
      return FormProblem(field: .description, message: "الوصف يجب أن يكون بين 20 و 1000 حرف")
    }
    if photoCount < 1 || photoCount > 10 {
      return FormProblem(field: .photos, message: "أضف من صورة واحدة إلى 10 صور")
    }
    return nil
  }

  /// The longest side a picked photo is scaled to before it is sent, or nil
  /// when the server would refuse it (`PlaceRules::photoFile`: each side at
  /// least 200 px, at most 6000 px). Usually 2000 px, never larger than the
  /// original. A long strip is scaled less, so its short side stays at 200 px
  /// (201 leaves room for rounding).
  static func uploadLongestSide(width: Int, height: Int) -> Int? {
    let short = min(width, height)
    let long = max(width, height)
    guard short >= 200 else { return nil }
    let side = min(long, max(2000, Int((Double(201 * long) / Double(short)).rounded(.up))))
    return side <= 6000 ? side : nil
  }

  /// A guide's rank by level, 1 to 10 (`RANK_NAMES` in `LevelBadge.tsx`).
  static func rankName(level: Int) -> String {
    let names = ["مبتدئ", "جوّال", "مستطلع", "مستكشف", "مرشد محلي", "مرشد خبير", "رحّالة", "رائد السياحة", "سفير السياحة", "وزير السياحة"]
    return names[min(max(level, 1), 10) - 1]
  }

  static func distance(meters: Int) -> String {
    meters < 1000 ? "\(meters) م" : String(format: "%.1f كم", Double(meters) / 1000)
  }
}
