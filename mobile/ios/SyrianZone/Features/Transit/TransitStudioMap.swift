import MapKit
import SwiftUI

/// The studio's map: the city's published routes faintly, the draft's line
/// and its numbered stops in the draft's colour. In drawing mode a tap adds a
/// point, and each point can be dragged or, with a tap, removed. In stops mode
/// a tap adds a stop on the line. A stop can be dragged along the line, or
/// tapped to name it, at any time.
struct TransitStudioMap: View {
  let draft: TransitStudioDraft
  let mode: TransitStudioFeature.Mode
  let reference: TransitMap?
  let city: TransitCity?
  let tapped: (StudioPoint) -> Void
  let pointMoved: (Int, StudioPoint) -> Void
  let pointRemoved: (Int) -> Void
  let stopMoved: (Int, StudioPoint) -> Void
  let stopTapped: (Int) -> Void

  @State private var position: MapCameraPosition = .automatic
  /// The handle under the finger. The map does not pan while it is set.
  @State private var drag: Drag?
  @State private var pointToRemove: Int?

  private enum Handle: Equatable {
    case point(Int)
    case stop(Int)
  }

  private struct Drag {
    let handle: Handle
    /// Where the handle was on screen when the finger came down.
    let start: CGPoint
    var coordinate: CLLocationCoordinate2D
  }

  var body: some View {
    let color = TransitMap.color(draft.colorIndex)
    let line = shownLine
    MapReader { proxy in
      Map(position: $position, bounds: bounds, interactionModes: drag == nil ? .all : []) {
        if let reference {
          let faint = draft.editingRouteID != nil || draft.line.count >= 2 ? 0.15 : 0.4
          ForEach(reference.lines.filter { $0.id != draft.editingRouteID }) { route in
            let routeColor = (Color(hex: route.colorHex) ?? .gray).opacity(faint)
            ForEach(route.paths.indices, id: \.self) { index in
              MapPolyline(coordinates: route.paths[index]).stroke(routeColor, lineWidth: 3)
            }
          }
        }
        if line.count >= 2 {
          MapPolyline(coordinates: line).stroke(color, style: StrokeStyle(lineWidth: 6, lineCap: .round, lineJoin: .round))
        }
        if mode == .line || line.count == 1 {
          ForEach(Array(line.enumerated()), id: \.offset) { index, coordinate in
            Annotation("نقطة \(index + 1)", coordinate: coordinate, anchor: .center) {
              handle(.point(index), at: draft.line[index], proxy: proxy) {
                Circle().fill(color).stroke(.white, lineWidth: 2).frame(width: 18, height: 18)
              }
            }
            .annotationTitles(.hidden)
          }
        }
        ForEach(Array(draft.stops.enumerated()), id: \.element.id) { index, stop in
          Annotation(stop.nameAr, coordinate: shown(stop), anchor: .center) {
            handle(.stop(stop.id), at: stop.point, proxy: proxy) {
              Text("\(index + 1)")
                .font(.caption2.weight(.black))
                .foregroundStyle(.white)
                .frame(width: 26, height: 26)
                .background(color, in: Circle())
                .overlay(Circle().stroke(.white, lineWidth: 2))
            }
          }
          .annotationTitles(.hidden)
        }
      }
      .mapStyle(.standard(pointsOfInterest: .excludingAll))
      .onTapGesture { location in
        // A tap on a handle belongs to the handle.
        guard
          mode != .idle,
          drag == nil,
          !isNearHandle(location, proxy: proxy),
          let coordinate = proxy.convert(location, from: .local) else { return }
        tapped(StudioPoint(coordinate))
      }
    }
    // The map does not mirror, so a tap lands where it is drawn.
    .environment(\.layoutDirection, .leftToRight)
    .onAppear { position = camera(fittingLine: true) }
    .onChange(of: draft.cityID) { old, _ in
      withAnimation(.easeOut(duration: 0.25)) { position = camera(fittingLine: old.isEmpty) }
    }
    .onChange(of: "\(draft.editingDraftID ?? 0)/\(draft.editingRouteID ?? "")") {
      withAnimation(.easeOut(duration: 0.25)) { position = camera(fittingLine: true) }
    }
    .confirmationDialog(
      "النقطة \((pointToRemove ?? 0) + 1)",
      isPresented: Binding(get: { pointToRemove != nil }, set: {
        if !$0 {
          pointToRemove = nil
        }
      }),
      titleVisibility: .visible
    ) {
      if let index = pointToRemove {
        Button("حذف النقطة", role: .destructive) { pointRemoved(index) }
      }
    } message: {
      Text("تُعاد محاذاة المحطات على الخط بعد الحذف.")
    }
    .accessibilityLabel("خريطة رسم المسار")
  }

  /// A handle that follows the finger. It takes the touch as soon as it
  /// starts, so the map does not pan at the same time; a touch that does not
  /// move is a tap.
  private func handle(
    _ handle: Handle,
    at point: StudioPoint,
    proxy: MapProxy,
    @ViewBuilder label: () -> some View
  ) -> some View {
    label()
      .frame(width: 44, height: 44)
      .contentShape(Circle())
      .gesture(
        DragGesture(minimumDistance: 0, coordinateSpace: .global)
          .onChanged { value in
            let start = drag?.handle == handle ? drag?.start : proxy.convert(point.coordinate, to: .global)
            guard let start else { return }
            let moved = CGPoint(x: start.x + value.translation.width, y: start.y + value.translation.height)
            guard let coordinate = proxy.convert(moved, from: .global) else { return }
            drag = Drag(handle: handle, start: start, coordinate: coordinate)
          }
          .onEnded { value in
            defer { drag = nil }
            guard let drag, drag.handle == handle else { return }
            let tap = hypot(value.translation.width, value.translation.height) < 4
            switch handle {
            case .point(let index):
              if tap {
                pointToRemove = index
              } else {
                pointMoved(index, StudioPoint(drag.coordinate))
              }
            case .stop(let id):
              if tap {
                stopTapped(id)
              } else {
                stopMoved(id, StudioPoint(drag.coordinate))
              }
            }
          }
      )
  }

  /// The line as drawn now: a point being dragged is where the finger is.
  private var shownLine: [CLLocationCoordinate2D] {
    var line = draft.line.map(\.coordinate)
    if let drag, case .point(let index) = drag.handle, line.indices.contains(index) {
      line[index] = drag.coordinate
    }
    return line
  }

  /// A stop being dragged slides along the line, as the website's does.
  private func shown(_ stop: StudioStop) -> CLLocationCoordinate2D {
    guard let drag, drag.handle == .stop(stop.id) else { return stop.point.coordinate }
    return StudioGeometry.snapped(StudioPoint(drag.coordinate), to: draft.line).coordinate
  }

  private func isNearHandle(_ location: CGPoint, proxy: MapProxy) -> Bool {
    let handles = (mode == .line ? draft.line : []) + draft.stops.map(\.point)
    return handles.contains { point in
      guard let spot = proxy.convert(point.coordinate, to: .local) else { return false }
      return hypot(spot.x - location.x, spot.y - location.y) < 22
    }
  }

  /// The city's box from the city list, or a span around its centre.
  private var cityRegion: MKCoordinateRegion? {
    guard let city else { return nil }
    if let bounds = city.bounds, bounds.count == 2, bounds.allSatisfy({ $0.count >= 2 }) {
      return MKCoordinateRegion(fitting: bounds.map { CLLocationCoordinate2D(latitude: $0[1], longitude: $0[0]) })
    }
    guard city.center.count >= 2 else { return nil }
    let span = 360 / pow(2, Double(city.zoom))
    return MKCoordinateRegion(
      center: CLLocationCoordinate2D(latitude: city.center[1], longitude: city.center[0]),
      span: MKCoordinateSpan(latitudeDelta: span, longitudeDelta: span)
    )
  }

  /// The website keeps the map within the city, with a margin.
  private var bounds: MapCameraBounds? {
    guard var region = cityRegion else { return nil }
    region.span.latitudeDelta += 0.16
    region.span.longitudeDelta += 0.16
    return MapCameraBounds(centerCoordinateBounds: region)
  }

  private func camera(fittingLine: Bool) -> MapCameraPosition {
    if fittingLine, draft.line.count >= 2, let region = MKCoordinateRegion(fitting: draft.line.map(\.coordinate), margin: 1.4) {
      return .region(region)
    }
    return cityRegion.map(MapCameraPosition.region) ?? .automatic
  }
}

extension StudioPoint {
  init(_ coordinate: CLLocationCoordinate2D) {
    self.init(longitude: coordinate.longitude, latitude: coordinate.latitude)
  }

  var coordinate: CLLocationCoordinate2D {
    CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
  }
}
