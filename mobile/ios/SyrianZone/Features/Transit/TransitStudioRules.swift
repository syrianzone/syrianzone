import Foundation

// The geometry the studio draws with and the checks a draft passes before it
// is sent, ported from the website's studio and the server's `TransitRules`.
// Foundation only, so that they run in tests off a Mac.

enum StudioGeometry {
  /// Where a stop goes: the nearest point of the line, or the point itself
  /// while the line has fewer than two points.
  static func snapped(_ point: StudioPoint, to line: [StudioPoint]) -> StudioPoint {
    guard line.count >= 2 else { return point }
    var best = point
    var bestDistance = Double.infinity
    for index in line.indices.dropLast() {
      let candidate = nearest(point, on: line[index], line[index + 1])
      let distance = screenDistance(point, candidate)
      if distance < bestDistance {
        bestDistance = distance
        best = candidate
      }
    }
    return best
  }

  /// The website's `nearestOnSegment`: the fraction along the segment is
  /// found in degrees.
  static func nearest(_ point: StudioPoint, on start: StudioPoint, _ end: StudioPoint) -> StudioPoint {
    let dx = end.longitude - start.longitude
    let dy = end.latitude - start.latitude
    let lengthSquared = dx * dx + dy * dy
    guard lengthSquared > 0 else { return start }
    let fraction = (((point.longitude - start.longitude) * dx + (point.latitude - start.latitude) * dy) / lengthSquared)
    let t = min(1, max(0, fraction))
    return StudioPoint(longitude: start.longitude + t * dx, latitude: start.latitude + t * dy)
  }

  /// The distance the website compares in screen pixels, up to the map's
  /// scale: Web Mercator radians.
  static func screenDistance(_ a: StudioPoint, _ b: StudioPoint) -> Double {
    func mercator(_ p: StudioPoint) -> (x: Double, y: Double) {
      (p.longitude * .pi / 180, log(tan(.pi / 4 + p.latitude * .pi / 360)))
    }
    let (ax, ay) = mercator(a)
    let (bx, by) = mercator(b)
    return hypot(ax - bx, ay - by)
  }

  /// The website's `checkConflict`: a drawn line whose box is more than 60%
  /// covered by the box of a published route.
  static func overlapsPublished(_ line: [StudioPoint], routes: [[StudioPoint]]) -> Bool {
    guard let drawn = box(line) else { return false }
    let area = (drawn.maxX - drawn.minX) * (drawn.maxY - drawn.minY)
    guard area > 0 else { return false }
    return routes.contains { route in
      guard let other = box(route) else { return false }
      let width = min(drawn.maxX, other.maxX) - max(drawn.minX, other.minX)
      let height = min(drawn.maxY, other.maxY) - max(drawn.minY, other.minY)
      return width > 0 && height > 0 && width * height / area > 0.6
    }
  }

  private static func box(_ points: [StudioPoint]) -> (minX: Double, minY: Double, maxX: Double, maxY: Double)? {
    guard !points.isEmpty else { return nil }
    let xs = points.map(\.longitude)
    let ys = points.map(\.latitude)
    return (xs.min()!, ys.min()!, xs.max()!, ys.max()!)
  }
}

/// A part of the form a problem is shown under.
enum StudioField: String, CaseIterable, Sendable {
  case city
  case line
  case stops
  case nameAr
  case nameEn
  case price
  case notes
}

/// What the studio sends: the website's request body.
struct StudioRequest: Equatable, Sendable {
  struct Stop: Equatable, Sendable {
    let nameAr: String
    let position: [Double]
  }

  var cityID: String
  var nameAr: String
  /// Trimmed; empty when the person left it out.
  var nameEn: String
  var price: Int?
  /// Trimmed; empty when the person left it out.
  var notes: String
  var colorIndex: Int
  /// The published route an edit is linked to.
  var routeID: String?
  var line: [[Double]]
  var stops: [Stop]
}

enum TransitStudioRules {
  /// `TransitKmlImportService::MAX_VERTICES_PER_ROUTE`.
  static let maxPoints = 5000
  /// `geojson.features` takes at most 500: the line and its stops.
  static let maxStops = 499
  static let maxPrice = 1_000_000

  /// Why the draft cannot be sent yet, by field: the website's three checks
  /// (city, Arabic name, a line of two points) and the server's limits.
  static func problems(_ draft: TransitStudioDraft) -> [StudioField: String] {
    var problems: [StudioField: String] = [:]
    if draft.cityID.isEmpty {
      problems[.city] = "اختر المدينة أولاً"
    }
    let nameAr = draft.nameAr.trimmed
    if nameAr.isEmpty {
      problems[.nameAr] = "اسم المسار بالعربية مطلوب"
    } else if nameAr.count > 255 {
      problems[.nameAr] = "الاسم أطول من 255 حرفاً"
    }
    if draft.nameEn.trimmed.count > 255 {
      problems[.nameEn] = "الاسم أطول من 255 حرفاً"
    }
    if draft.line.count < 2 {
      problems[.line] = "يجب رسم خط المسار أولاً"
    } else if draft.line.count > maxPoints {
      problems[.line] = "عدد نقاط الخط كبير جداً (الحد 5000 نقطة)"
    }
    if draft.stops.count > maxStops {
      problems[.stops] = "عدد المحطات كبير جداً (الحد \(maxStops) محطة)"
    } else if draft.stops.contains(where: { !fitsProperties($0.nameAr) }) {
      problems[.stops] = "اسم إحدى المحطات أطول من المسموح"
    }
    if !draft.price.trimmed.isEmpty, price(draft.price) == nil {
      problems[.price] = "التعرفة عدد صحيح من 0 إلى 1000000"
    }
    if draft.notes.trimmed.count > 5000 {
      problems[.notes] = "الملاحظات أطول من 5000 حرف"
    }
    return problems
  }

  /// The body the website builds: the line with its colour, then a point for
  /// each stop with its name.
  static func request(_ draft: TransitStudioDraft) -> StudioRequest {
    StudioRequest(
      cityID: draft.cityID,
      nameAr: draft.nameAr.trimmed,
      nameEn: draft.nameEn.trimmed,
      price: price(draft.price),
      notes: draft.notes.trimmed,
      colorIndex: draft.colorIndex,
      routeID: draft.editingRouteID,
      line: draft.line.map(\.position),
      stops: draft.stops.map { StudioRequest.Stop(nameAr: $0.nameAr, position: $0.point.position) }
    )
  }

  /// A fare typed with Western or Arabic digits; nil when it is not a whole
  /// number the server takes.
  static func price(_ text: String) -> Int? {
    let digits = String(String.UnicodeScalarView(text.trimmed.unicodeScalars.map { scalar in
      switch scalar.value {
      case 0x660...0x669: Unicode.Scalar(scalar.value - 0x660 + 0x30) ?? scalar
      case 0x6F0...0x6F9: Unicode.Scalar(scalar.value - 0x6F0 + 0x30) ?? scalar
      default: scalar
      }
    }))
    guard let value = Int(digits), (0...maxPrice).contains(value) else { return nil }
    return value
  }

  /// The server's reasons by field. The keys are the request's own; a reason
  /// for any part of the GeoJSON is shown under the line.
  static func fieldErrors(_ errors: [String: [String]]) -> [StudioField: String] {
    var fields: [StudioField: String] = [:]
    for key in errors.keys.sorted() {
      guard let message = errors[key]?.first else { continue }
      let field: StudioField? = switch key {
      case "city_id": .city
      case "name_ar": .nameAr
      case "name_en": .nameEn
      case "price": .price
      case "notes": .notes
      default: key.hasPrefix("geojson") ? .line : nil
      }
      if let field, fields[field] == nil {
        fields[field] = message
      }
    }
    return fields
  }

  /// The server refuses a feature whose properties encode to more than 2,048
  /// bytes. PHP writes each UTF-16 unit outside ASCII as `\uXXXX`, six bytes,
  /// so a stop name fits when it does at that cost (`{"nameAr":""}` is 12).
  private static func fitsProperties(_ name: String) -> Bool {
    12 + name.utf16.count * 6 <= 2048
  }
}

extension String {
  fileprivate var trimmed: String {
    trimmingCharacters(in: .whitespacesAndNewlines)
  }
}
