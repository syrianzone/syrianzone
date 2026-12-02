import ComposableArchitecture
import MapKit
import SwiftUI

// MARK: - Map model

/// A city's map, ready to draw: each route's line with its colour and fares,
/// and the stops with the routes that serve them.
struct TransitMap: Equatable, Sendable {
  struct Line: Equatable, Identifiable, Sendable {
    let id: String
    let nameAr: String
    let nameEn: String?
    let priceNew: Int?
    let priceOld: Int?
    let colorHex: String
    let paths: [[CLLocationCoordinate2D]]

    static func == (lhs: Line, rhs: Line) -> Bool {
      lhs.id == rhs.id && lhs.nameAr == rhs.nameAr && lhs.nameEn == rhs.nameEn && lhs.priceNew == rhs.priceNew
        && lhs.priceOld == rhs.priceOld && lhs.colorHex == rhs.colorHex && lhs.paths.count == rhs.paths.count
    }
  }

  struct Stop: Equatable, Identifiable, Sendable, TransitPlacedStop {
    let id: String
    let nameAr: String
    let coordinate: CLLocationCoordinate2D
    let routeIDs: [String]

    var latitude: Double {
      coordinate.latitude
    }

    var longitude: Double {
      coordinate.longitude
    }

    static func == (lhs: Stop, rhs: Stop) -> Bool {
      lhs.id == rhs.id
    }
  }

  let lines: [Line]
  let stops: [Stop]

  /// The website's route palette (`resources/data/transit.json`), bundled.
  static let palette: [String] = Bundled.load("transit-palette")

  init(_ data: TransitMapData, palette: [String]) {
    lines = data.routes.features.map { feature in
      let coordinates = feature.geometry.coordinates
      let paths: [[CLLocationCoordinate2D]] = if let line = coordinates.value2 {
        [line.compactMap(Self.coordinate)]
      } else if let multi = coordinates.value3 {
        multi.map { $0.compactMap(Self.coordinate) }
      } else {
        []
      }
      let properties = feature.properties
      return Line(
        id: properties.id,
        nameAr: properties.nameAr,
        nameEn: properties.nameEn,
        priceNew: properties.priceNew,
        priceOld: properties.priceOld,
        colorHex: palette.isEmpty ? "#888888" : palette[TransitLogic.paletteSlot(properties.colorIndex, count: palette.count)],
        paths: paths.filter { $0.count > 1 }
      )
    }
    stops = data.stops.features.compactMap { feature in
      guard let coordinate = Self.coordinate(feature.geometry.coordinates) else { return nil }
      return Stop(id: feature.properties.id, nameAr: feature.properties.nameAr, coordinate: coordinate, routeIDs: feature.properties.routeIds ?? [])
    }
  }

  private static func coordinate(_ pair: [Double]) -> CLLocationCoordinate2D? {
    pair.count >= 2 ? CLLocationCoordinate2D(latitude: pair[1], longitude: pair[0]) : nil
  }

  /// A route's colour from its `colorIndex`, as the website paints it.
  static func color(_ colorIndex: Int?) -> Color {
    palette.isEmpty ? .accentColor : Color(hex: palette[TransitLogic.paletteSlot(colorIndex, count: palette.count)]) ?? .accentColor
  }

  /// A fare in Syrian pounds, with Western digits.
  static func price(_ value: Int) -> String {
    "\(value.formatted(.number.locale(Locale(identifier: "ar-u-nu-latn")))) ل.س"
  }

  func region(for routeID: String?) -> MKCoordinateRegion? {
    let chosen = routeID.map { id in lines.filter { $0.id == id } } ?? lines
    let points = chosen.flatMap { $0.paths.flatMap(\.self) }
    // A chosen route is shown whole. The whole city is framed around the
    // median point, wide enough for the nearest 90% of points: an intercity
    // route (Damascus has one to Hama) would otherwise zoom out to half the
    // country.
    guard routeID == nil, points.count > 50 else { return MKCoordinateRegion(fitting: points) }
    let latitudes = points.map(\.latitude).sorted()
    let longitudes = points.map(\.longitude).sorted()
    let center = CLLocationCoordinate2D(latitude: latitudes[latitudes.count / 2], longitude: longitudes[longitudes.count / 2])
    let distances = points.map { max(abs($0.latitude - center.latitude), abs($0.longitude - center.longitude)) }.sorted()
    let reach = distances[distances.count * 9 / 10]
    return MKCoordinateRegion(fitting: [
      CLLocationCoordinate2D(latitude: center.latitude - reach, longitude: center.longitude - reach),
      CLLocationCoordinate2D(latitude: center.latitude + reach, longitude: center.longitude + reach)
    ], margin: 1.1)
  }
}

extension TransitCity: TransitRankedCity {}
extension TransitRoute: TransitCityRoute {}

// MARK: - Shared views

/// Route lines in their colours, with stops as dots. The camera frames
/// `region` when the map appears and again when the stops change.
struct TransitLinesMap: View {
  let lines: [TransitMap.Line]
  var stops: [TransitMap.Stop] = []
  let region: MKCoordinateRegion?
  /// Shows the person's own position, after they asked for stops near them.
  var showsPerson = false
  @State private var position: MapCameraPosition = .automatic

  var body: some View {
    Map(position: $position) {
      ForEach(lines) { line in
        let color = Color(hex: line.colorHex) ?? .accentColor
        ForEach(line.paths.indices, id: \.self) { index in
          MapPolyline(coordinates: line.paths[index])
            .stroke(color, style: StrokeStyle(lineWidth: lines.count == 1 ? 5 : 3, lineCap: .round, lineJoin: .round))
        }
      }
      ForEach(stops) { stop in
        Annotation(stop.nameAr, coordinate: stop.coordinate, anchor: .center) {
          Circle()
            .fill(.white)
            .stroke(Color.accentColor, lineWidth: 2)
            .frame(width: 10, height: 10)
        }
        .annotationTitles(.hidden)
      }
      if showsPerson {
        UserAnnotation()
      }
    }
    .mapStyle(.standard(pointsOfInterest: .excludingAll))
    .onAppear { fit(animated: false) }
    .onChange(of: stops.map(\.id)) { fit(animated: true) }
    .accessibilityLabel("خريطة خطوط النقل")
  }

  private func fit(animated: Bool) {
    guard let region else { return }
    if animated {
      withAnimation(.easeOut(duration: 0.25)) { position = .region(region) }
    } else {
      position = .region(region)
    }
  }
}

/// A route in a list: its colour, names, fare and number of stops.
struct TransitRouteRow: View {
  let route: TransitRoute

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      HStack(spacing: 8) {
        Capsule().fill(TransitMap.color(route.colorIndex)).frame(width: 4, height: 18).accessibilityHidden(true)
        Text(route.nameAr).font(.body.weight(.medium)).lineLimit(2)
      }
      // Many routes repeat the Arabic name as their English one.
      if let nameEn = route.nameEn.nonEmpty, nameEn != route.nameAr {
        Text(nameEn).font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
      }
      HStack(spacing: 8) {
        if let price = route.priceNew, price > 0 {
          Pill(text: TransitMap.price(price))
        }
        if let old = route.priceOld, old > 0 {
          Text("السعر القديم: \(TransitMap.price(old))")
            .font(.caption)
            .foregroundStyle(.secondary)
        }
        if route.stopsCount > 0 {
          Text("\(route.stopsCount) موقف")
            .font(.caption)
            .foregroundStyle(.secondary)
        }
      }
    }
    .padding(.vertical, 2)
    .accessibilityElement(children: .combine)
  }
}

/// A stop and the routes that serve it, each opening its route. A search
/// result or a stop near the person.
struct TransitStopSection: View {
  let cityID: String
  let stop: TransitMap.Stop
  var metres: Int?
  /// The city's routes; the section lists those that serve the stop.
  let routes: [TransitRoute]

  var body: some View {
    Section {
      ForEach(routes.filter { stop.routeIDs.contains($0.id) }, id: \.id) { route in
        NavigationLink(state: Route.State.transitRoute(TransitRouteFeature.State(cityID: cityID, routeID: route.id, nameAr: route.nameAr))) {
          TransitRouteRow(route: route)
        }
      }
    } header: {
      Label(metres.map { "\(stop.nameAr) · \($0) م" } ?? stop.nameAr, systemImage: "mappin.and.ellipse")
        .textCase(nil)
    }
  }
}
