import MapKit
import SwiftUI

extension AtlasShape {
  /// The governorates' outlines, in the order that the atlas lists them.
  static let all: [AtlasShape] = Bundled.load("atlas-outlines")

  var coordinate: CLLocationCoordinate2D {
    CLLocationCoordinate2D(latitude: center[1], longitude: center[0])
  }
}

extension AtlasLayer {
  var color: Color {
    switch self {
    case .population: .indigo
    case .idp: .orange
    case .returnees: .green
    case .rainfall: .cyan
    case .environmental: .red
    }
  }

  /// A band's fill on the map and its dot in the legend: grey for no data,
  /// one hue that deepens for the value bands, cold to hot for temperature.
  func fill(_ band: Int?) -> Color {
    guard let band else { return Color(.systemGray3).opacity(0.6) }
    if self == .environmental {
      return [Color.blue, .green, .yellow, .red][band].opacity(0.6)
    }
    return color.opacity([0.35, 0.6, 0.9][band])
  }
}

/// MapKit polygons for the outlines, made once: about 8,700 points.
@MainActor
private enum AtlasPolygons {
  static let byID: [String: [MKPolygon]] = Dictionary(uniqueKeysWithValues: AtlasShape.all.map { shape in
    (shape.id, shape.polygons.map { rings in
      let outside = coordinates(rings[0])
      let holes = rings.dropFirst().map { ring in
        let hole = coordinates(ring)
        return MKPolygon(coordinates: hole, count: hole.count)
      }
      return MKPolygon(coordinates: outside, count: outside.count, interiorPolygons: holes)
    })
  })

  private static func coordinates(_ ring: [[Double]]) -> [CLLocationCoordinate2D] {
    ring.map { CLLocationCoordinate2D(latitude: $0[1], longitude: $0[0]) }
  }
}

/// The governorates in the layer's colours, as the website's map draws
/// them. A tap picks the governorate under the finger.
struct AtlasMap: View {
  let layer: AtlasLayer
  let figures: [String: Double]
  let bands: [AtlasBand]
  let selected: String?
  let callout: String?
  let onTap: (String?) -> Void

  var body: some View {
    let polygons = AtlasPolygons.byID
    MapReader { proxy in
      Map(initialPosition: .region(.syria), interactionModes: [.zoom, .pan]) {
        // Reversed, so that Damascus is drawn over Rural Damascus.
        ForEach(AtlasShape.all.reversed(), id: \.id) { shape in
          let isSelected = shape.id == selected
          let fill = layer.fill(AtlasScale.band(of: figures[shape.id], in: bands, layer: layer))
          ForEach(Array((polygons[shape.id] ?? []).enumerated()), id: \.offset) { _, polygon in
            MapPolygon(polygon)
              .foregroundStyle(fill)
              .stroke(isSelected ? Color.primary : Color.white.opacity(0.8), lineWidth: isSelected ? 3 : 1)
          }
        }
        if let selected, let callout, let shape = AtlasShape.all.first(where: { $0.id == selected }) {
          Annotation(GovernorateFacts.all.first { $0.id == selected }?.nameAr ?? "", coordinate: shape.coordinate, anchor: .bottom) {
            Text(callout)
              .font(.caption.weight(.semibold).monospacedDigit())
              .padding(.horizontal, 8)
              .padding(.vertical, 4)
              .background(.regularMaterial, in: Capsule())
          }
        }
      }
      .mapStyle(.standard(emphasis: .muted, pointsOfInterest: .excludingAll))
      .onTapGesture { point in
        guard let coordinate = proxy.convert(point, from: .local) else { return }
        onTap(AtlasShape.all.first { $0.contains(longitude: coordinate.longitude, latitude: coordinate.latitude) }?.id)
      }
    }
    .accessibilityLabel("خريطة \(layer.label) حسب المحافظة")
  }
}

/// The legend, drawn from the same bands as the map.
struct AtlasLegend: View {
  let layer: AtlasLayer
  let bands: [AtlasBand]

  var body: some View {
    let labels = AtlasScale.legend(bands)
    LazyVGrid(columns: [GridItem(.adaptive(minimum: 130), alignment: .leading)], alignment: .leading, spacing: 8) {
      ForEach(labels.indices, id: \.self) { index in
        HStack(spacing: 6) {
          Circle()
            .fill(layer.fill(index == 0 ? nil : index - 1))
            .frame(width: 10, height: 10)
          Text(labels[index]).font(.caption).foregroundStyle(.secondary)
        }
      }
    }
    .padding(.vertical, 4)
    .accessibilityElement(children: .combine)
  }
}
