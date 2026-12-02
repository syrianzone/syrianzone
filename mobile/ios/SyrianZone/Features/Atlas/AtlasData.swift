import Foundation

// MARK: - Layers

/// The atlas's data types, named as the website's `DATA_TYPES` names them.
enum AtlasLayer: String, CaseIterable, Sendable {
  case population
  case idp
  case returnees = "idp_returnees"
  case rainfall
  case environmental

  /// The website's `labelAr`.
  var label: String {
    switch self {
    case .population: "السكان"
    case .idp: "النازحين"
    case .returnees: "العائدون"
    case .rainfall: "الأمطار"
    case .environmental: "الحرارة والمناخ"
    }
  }

  /// The atlas group whose datasets the layer shows. Rainfall and climate
  /// have no datasets to choose from.
  var groupKey: String? {
    switch self {
    case .population, .idp, .returnees: rawValue
    case .rainfall, .environmental: nil
    }
  }

  /// The website's fixed thresholds: a lower bound that it does not use,
  /// then the low to medium edge and the medium to high edge.
  var thresholds: [Int] {
    switch self {
    case .population, .idp: [100_000, 500_000, 1_000_000]
    case .returnees: [50000, 100_000, 200_000]
    case .rainfall: [100, 300, 500]
    case .environmental: [10, 20, 30]
    }
  }
}

// MARK: - Colour scale

/// One band of a layer's colour scale (the website's `ScaleBand`). A value
/// below `max` belongs to it, and `max` itself when `maxInclusive`. A band
/// with no `max` holds every value above the band before it.
struct AtlasBand: Equatable, Sendable {
  let max: Double?
  let maxInclusive: Bool
  let label: String
}

/// The map's classification and its legend, made from one table as the
/// website's `color-calculator.ts` makes them, so that the legend cannot
/// name an edge that the map does not draw.
enum AtlasScale {
  static let noData = "لا توجد بيانات"

  /// Fixed by the data (degrees), not by the dataset.
  static let temperature = [
    AtlasBand(max: 10, maxInclusive: false, label: "بارد (< 10°)"),
    AtlasBand(max: 20, maxInclusive: true, label: "معتدل (10°-20°)"),
    AtlasBand(max: 30, maxInclusive: true, label: "دافئ (20°-30°)"),
    AtlasBand(max: nil, maxInclusive: true, label: "حار (> 30°)")
  ]

  /// The thresholds that the page draws with: for a population layer, 10,
  /// 40 and 70 per cent of the largest figure in the dataset, else the
  /// layer's own.
  static func thresholds(_ layer: AtlasLayer, figures: [Int]) -> [Int] {
    guard layer.groupKey != nil, let largest = figures.filter({ $0 > 0 }).max() else { return layer.thresholds }
    return [0.1, 0.4, 0.7].map { Int((Double(largest) * $0).rounded(.down)) }
  }

  /// Three value bands for `thresholds`, or the temperature bands.
  static func bands(_ layer: AtlasLayer, thresholds: [Int]) -> [AtlasBand] {
    guard layer != .environmental else { return temperature }
    let low = compact(thresholds[1])
    let medium = compact(thresholds[2])
    let unit = layer == .rainfall ? " مم" : ""
    return [
      AtlasBand(max: Double(thresholds[1]), maxInclusive: true, label: "حتى \(low)\(unit)"),
      AtlasBand(max: Double(thresholds[2]), maxInclusive: true, label: "\(low) - \(medium)\(unit)"),
      AtlasBand(max: nil, maxInclusive: true, label: "أكثر من \(medium)\(unit)")
    ]
  }

  /// The index of the band that a figure falls in. Nil means no data: no
  /// figure, or a zero figure outside the climate layer.
  static func band(of value: Double?, in bands: [AtlasBand], layer: AtlasLayer) -> Int? {
    guard let value, value.isFinite, value != 0 || layer == .environmental else { return nil }
    return bands.firstIndex { band in
      guard let max = band.max else { return true }
      return value < max || (band.maxInclusive && value == max)
    }
  }

  /// The legend's labels: no data first, then one for each band.
  static func legend(_ bands: [AtlasBand]) -> [String] {
    [noData] + bands.map(\.label)
  }

  /// A threshold as the legend writes it: `1.6 م`, `123 ألف` or `300`.
  static func compact(_ number: Int) -> String {
    if number >= 1_000_000 {
      let millions = AtlasNumber.fixed(Double(number) / 1_000_000, 1)
      return "\(millions.hasSuffix(".0") ? String(millions.dropLast(2)) : millions) م"
    }
    if number >= 1000 {
      return "\(Int((Double(number) / 1000).rounded())) ألف"
    }
    return "\(number)"
  }
}

// MARK: - Numbers

/// The website's number formats, so that the app shows the same text.
enum AtlasNumber {
  /// `toLocaleString('en-US')`: `4,066,006`.
  static func grouped(_ number: Int) -> String {
    number.formatted(.number.locale(Locale(identifier: "en_US")))
  }

  /// `toFixed(digits)`: the nearest value, and on an exact tie the one
  /// further from zero. `%f` breaks such a tie to even (117.25 gives 117.2).
  static func fixed(_ value: Double, _ digits: Int) -> String {
    let doubled = value * pow(2, Double(digits + 1))
    let isTie = doubled.magnitude < 1e15 && doubled == doubled.rounded() && Int(doubled.magnitude) % 2 == 1
    let scale = pow(10, Double(digits))
    return String(format: "%.\(digits)f", isTie ? (value * scale).rounded() / scale : value)
  }

  /// A JavaScript number as text: `23` for 23.0, `23.4` for 23.4.
  static func plain(_ value: Double) -> String {
    value == value.rounded() && value.magnitude < 1e15 ? String(Int(value)) : "\(value)"
  }

  /// The website's eight compass points for a wind direction in degrees.
  static func compassPoint(_ degrees: Double) -> String {
    let points = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
    return points[(Int((degrees / 45).rounded()) % 8 + 8) % 8]
  }

  /// The drought risks that the climate service writes, in Arabic.
  static func droughtLabel(_ risk: String) -> String {
    switch risk.lowercased() {
    case "very high": "مرتفع جداً"
    case "high": "مرتفع"
    case "moderate", "medium": "متوسط"
    case "low": "منخفض"
    default: risk
    }
  }
}

// MARK: - Datasets

/// One dataset of a population layer, as `GET /v1/atlas` lists it.
struct AtlasSource: Equatable, Identifiable, Sendable {
  let id: Int
  let note: String?
  let date: String?
  let url: URL?
  /// Figures by place name, in the dataset's own spelling.
  let values: [String: Int]

  /// The website's governorate total prefers it: source 4, or a note that
  /// says that it covers governorates.
  var isGovernorateSummary: Bool {
    id == 4 || note?.range(of: "governorate", options: .caseInsensitive) != nil
  }

  /// The note in Arabic. The atlas publishes its notes in English.
  var title: String? {
    note.map { Self.arabicNotes[$0] ?? $0 }
  }

  /// The note and the full date, under a table. The isolate keeps the
  /// date in order after Arabic text, as the website's `dir="ltr"` does.
  var caption: String {
    [title, date.map { "\u{2066}\($0)\u{2069}" }].compactMap(\.self).joined(separator: " · ")
  }

  /// The note and the year, to tell datasets apart in a picker.
  var label: String {
    [title, date.map { String($0.prefix(4)) }].compactMap(\.self).joined(separator: " · ")
  }

  private static let arabicNotes = [
    "City population estimates": "تقديرات سكان المدن",
    "City proper population": "سكان المدن ضمن حدودها",
    "Governorate populations": "سكان المحافظات",
    "Population within 15km radius": "السكان ضمن دائرة 15 كم",
    "WHO data for 2024 projections": "توقعات منظمة الصحة العالمية لعام 2024",
    "OCHA UNHCR": "مكتب تنسيق الشؤون الإنسانية والمفوضية",
    "UNHCR": "مفوضية اللاجئين",
    "UNHCR Refugee Returnees from abroad": "مفوضية اللاجئين: العائدون من الخارج"
  ]
}

/// The governorates' total population that the website shows over its
/// table (`buildInitialSummary` in `PopulationAtlasController`).
struct AtlasTotal: Equatable, Sendable {
  let value: Int
  /// The dataset whose note and date the website shows with the total.
  let source: AtlasSource

  /// For each governorate: the figure of a governorate dataset (the last
  /// one wins), else the figure of the first other dataset. Positive
  /// figures only. `governorate` gives the governorate id for a place name.
  init?(_ sources: [AtlasSource], governorate: (String) -> String?) {
    var preferred: [String: Int] = [:]
    var fallback: [String: Int] = [:]
    var summary: AtlasSource?
    var first: AtlasSource?
    for source in sources {
      for (name, value) in source.values where value > 0 {
        guard let id = governorate(name) else { continue }
        first = first ?? source
        if source.isGovernorateSummary {
          preferred[id] = value
          summary = source
        } else if fallback[id] == nil {
          fallback[id] = value
        }
      }
    }
    guard let source = summary ?? first else { return nil }
    value = fallback.merging(preferred) { _, governorate in governorate }.values.reduce(0, +)
    self.source = source
  }
}

/// The website's comparison picks: two at most. A second tap on a pick
/// removes it, and a third pick replaces the older one.
enum AtlasComparison {
  static func toggled(_ picks: [String], _ id: String) -> [String] {
    if picks.contains(id) {
      return picks.filter { $0 != id }
    }
    return picks.count < 2 ? picks + [id] : [picks[1], id]
  }
}

// MARK: - Map outlines

/// A governorate's outline on the website's atlas map
/// (`Resources/atlas-outlines.json`): polygons made of rings of
/// [longitude, latitude], where the first ring is the outside and the
/// others are holes (Damascus is a hole in Rural Damascus), and a point
/// inside the outline for its label.
struct AtlasShape: Decodable, Sendable {
  let id: String
  let center: [Double]
  let polygons: [[[[Double]]]]

  func contains(longitude: Double, latitude: Double) -> Bool {
    polygons.contains { rings in
      guard let outside = rings.first, Self.ring(outside, contains: longitude, latitude) else { return false }
      return !rings.dropFirst().contains { Self.ring($0, contains: longitude, latitude) }
    }
  }

  /// The even-odd rule: a ray from the point crosses the ring an odd
  /// number of times.
  private static func ring(_ ring: [[Double]], contains x: Double, _ y: Double) -> Bool {
    var inside = false
    var previous = ring.count - 1
    for index in ring.indices {
      let here = ring[index]
      let there = ring[previous]
      if (here[1] > y) != (there[1] > y), x < (there[0] - here[0]) * (y - here[1]) / (there[1] - here[1]) + here[0] {
        inside.toggle()
      }
      previous = index
    }
    return inside
  }
}
