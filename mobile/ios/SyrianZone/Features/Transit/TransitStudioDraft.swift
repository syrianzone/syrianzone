import Foundation

// The studio's draft and the website's rules for it
// (`resources/js/Pages/Transit/studio/Index.tsx`, `_store/useStudioStore.ts`
// and `TransitRules` on the server), kept free of SwiftUI and MapKit so that
// they run in tests off a Mac.

/// A `[lng, lat]` position, as the website's GeoJSON stores it.
struct StudioPoint: Codable, Equatable, Sendable {
  var longitude: Double
  var latitude: Double
}

struct StudioStop: Codable, Equatable, Identifiable, Sendable {
  let id: Int
  var point: StudioPoint
  var nameAr: String
}

/// The route being drawn or edited. It is kept on the device, so it is read
/// leniently: a field an older app did not write takes its default.
struct TransitStudioDraft: Codable, Equatable, Sendable {
  var cityID = ""
  var line: [StudioPoint] = []
  var stops: [StudioStop] = []
  var nameAr = ""
  var nameEn = ""
  var price = ""
  var notes = ""
  var colorIndex = 0
  /// The submitted draft this edits; a new route and an edit of a published
  /// route have none.
  var editingDraftID: Int?
  /// The published route this edits. The server links the draft to it.
  var editingRouteID: String?

  init() {}

  init(from decoder: any Decoder) throws {
    let container = try decoder.container(keyedBy: CodingKeys.self)
    cityID = try container.decodeIfPresent(String.self, forKey: .cityID) ?? ""
    line = try container.decodeIfPresent([StudioPoint].self, forKey: .line) ?? []
    stops = try container.decodeIfPresent([StudioStop].self, forKey: .stops) ?? []
    nameAr = try container.decodeIfPresent(String.self, forKey: .nameAr) ?? ""
    nameEn = try container.decodeIfPresent(String.self, forKey: .nameEn) ?? ""
    price = try container.decodeIfPresent(String.self, forKey: .price) ?? ""
    notes = try container.decodeIfPresent(String.self, forKey: .notes) ?? ""
    colorIndex = try container.decodeIfPresent(Int.self, forKey: .colorIndex) ?? 0
    editingDraftID = try container.decodeIfPresent(Int.self, forKey: .editingDraftID)
    editingRouteID = try container.decodeIfPresent(String.self, forKey: .editingRouteID)
  }

  /// A draft read from the device; nil when the file is damaged.
  static func stored(_ data: Data) -> Self? {
    try? JSONDecoder().decode(Self.self, from: data)
  }

  var isEditMode: Bool {
    editingDraftID != nil || editingRouteID != nil
  }

  /// Whether a reset would throw work away, as the website asks before it.
  var hasWork: Bool {
    !line.isEmpty || !stops.isEmpty || [nameAr, nameEn, price, notes].contains { !$0.trimmed.isEmpty }
  }

  // MARK: - Edits

  /// Adds a point at the end of the line, as a tap in drawing mode does.
  /// The stops stay where they are until the line is finished: a line of
  /// one segment would pull all of them onto it.
  mutating func appendPoint(_ point: StudioPoint) {
    line.append(point)
  }

  mutating func movePoint(at index: Int, to point: StudioPoint) {
    guard line.indices.contains(index) else { return }
    line[index] = point
    snapStops()
  }

  /// Removes a point. A line keeps at least two: false when it has no more.
  @discardableResult
  mutating func removePoint(at index: Int) -> Bool {
    guard line.count > 2, line.indices.contains(index) else { return false }
    line.remove(at: index)
    snapStops()
    return true
  }

  /// Takes the last point back. The stops stay, as after `appendPoint`.
  mutating func undoPoint() {
    guard !line.isEmpty else { return }
    line.removeLast()
  }

  /// Adds a stop, on the line when there is one, and returns its id.
  @discardableResult
  mutating func addStop(at point: StudioPoint) -> Int {
    let id = (stops.map(\.id).max() ?? 0) + 1
    stops.append(StudioStop(id: id, point: StudioGeometry.snapped(point, to: line), nameAr: ""))
    return id
  }

  mutating func moveStop(_ id: Int, to point: StudioPoint) {
    guard let index = stops.firstIndex(where: { $0.id == id }) else { return }
    stops[index].point = StudioGeometry.snapped(point, to: line)
  }

  mutating func renameStop(_ id: Int, to name: String) {
    guard let index = stops.firstIndex(where: { $0.id == id }) else { return }
    stops[index].nameAr = name
  }

  mutating func removeStop(_ id: Int) {
    stops.removeAll { $0.id == id }
  }

  /// Moves each stop to its nearest point of the line, as the website does
  /// after a point moves or goes. The studio also does it when a drawn line
  /// is finished.
  mutating func snapStops() {
    for index in stops.indices {
      stops[index].point = StudioGeometry.snapped(stops[index].point, to: line)
    }
  }
}

#if DEBUG
extension TransitStudioDraft {
  /// A route in Damascus from Bab Touma to Baramkeh, for screenshots
  /// (`transit/studio?sample=1`).
  static let sample: Self = {
    var draft = TransitStudioDraft()
    draft.cityID = "damascus"
    draft.line = [
      [36.3155, 33.5131],
      [36.3090, 33.5120],
      [36.3020, 33.5115],
      [36.2960, 33.5100],
      [36.2920, 33.5080],
      [36.2895, 33.5065]
    ].map { StudioPoint(longitude: $0[0], latitude: $0[1]) }
    for (index, name) in [(0, "باب توما"), (2, "الحميدية"), (5, "البرامكة")] {
      let id = draft.addStop(at: draft.line[index])
      draft.renameStop(id, to: name)
    }
    draft.nameAr = "باب توما، البرامكة"
    draft.nameEn = "Bab Touma, Baramkeh"
    draft.price = "1500"
    draft.colorIndex = 2
    return draft
  }()
}
#endif

// MARK: - A draft from the server

/// One feature of a draft's GeoJSON, as the studio reads it.
struct StudioFeature: Equatable, Sendable {
  enum Geometry: Equatable, Sendable {
    case point([Double])
    case line([[Double]])
    case other
  }

  var geometry: Geometry
  var nameAr: String?
  var colorIndex: Int?
}

/// A submitted draft or a published route, opened to edit
/// (`StudioDraftPayload` on the website).
struct StudioPayload: Equatable, Sendable {
  var id: String?
  var cityID: String?
  var nameAr: String
  var nameEn: String?
  var price: Int?
  var notes: String?
  var colorIndex: Int?
  var routeID: String?
  var isPublishedRoute = false
  var features: [StudioFeature]
}

extension TransitStudioDraft {
  /// The website's `loadDraft`: the last line feature is the line, each point
  /// a stop, and a feature's own colour wins over the draft's. An edit of a
  /// published route is linked to the route, any other to its draft.
  init(_ payload: StudioPayload) {
    self.init()
    var color = payload.colorIndex ?? 0
    for feature in payload.features {
      if let index = feature.colorIndex {
        color = index
      }
      switch feature.geometry {
      case .line(let positions):
        let points = positions.compactMap(StudioPoint.init(position:))
        if !points.isEmpty {
          line = points
        }
      case .point(let position):
        if let point = StudioPoint(position: position) {
          stops.append(StudioStop(id: stops.count + 1, point: point, nameAr: feature.nameAr ?? ""))
        }
      case .other:
        break
      }
    }
    cityID = payload.cityID ?? ""
    nameAr = payload.nameAr
    nameEn = payload.nameEn ?? ""
    price = payload.price.map(String.init) ?? ""
    notes = payload.notes ?? ""
    colorIndex = color
    editingDraftID = payload.isPublishedRoute ? nil : payload.id.flatMap { Int($0) }
    editingRouteID = payload.isPublishedRoute ? payload.routeID : nil
  }
}

extension StudioPoint {
  /// A GeoJSON position, or nil when it has no two finite numbers.
  init?(position: [Double]) {
    guard position.count >= 2, position[0].isFinite, position[1].isFinite else { return nil }
    self.init(longitude: position[0], latitude: position[1])
  }

  var position: [Double] {
    [longitude, latitude]
  }
}

extension String {
  fileprivate var trimmed: String {
    trimmingCharacters(in: .whitespacesAndNewlines)
  }
}
