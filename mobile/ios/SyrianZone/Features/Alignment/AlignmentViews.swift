import ComposableArchitecture
import SwiftUI

/// The chart as the website draws it: the four quadrants, the two axes in
/// white, the four labels, then each dot with its name above it. It is laid
/// out left to right in every language, so the left axis label stays on the
/// left, as on the website.
struct AlignmentDrawing: View {
  let chart: AlignmentChart

  var body: some View {
    Canvas { context, size in
      let side = size.width
      let mid = side / 2
      let quadrants: [(AlignmentChart.Quadrant, CGPoint)] = [
        (.topLeft, .zero),
        (.topRight, CGPoint(x: mid, y: 0)),
        (.bottomLeft, CGPoint(x: 0, y: mid)),
        (.bottomRight, CGPoint(x: mid, y: mid))
      ]
      for (quadrant, origin) in quadrants {
        let fill = Color(hex: chart.colors[keyPath: quadrant.field]) ?? .gray
        context.fill(Path(CGRect(origin: origin, size: CGSize(width: mid, height: mid))), with: .color(fill))
      }
      var axes = Path()
      axes.move(to: CGPoint(x: mid, y: 0))
      axes.addLine(to: CGPoint(x: mid, y: side))
      axes.move(to: CGPoint(x: 0, y: mid))
      axes.addLine(to: CGPoint(x: side, y: mid))
      context.stroke(axes, with: .color(.white), lineWidth: 2)

      // Each label starts at its own end of its axis. The website centres
      // them 40 pixels in, which cuts a long label off at the edge.
      let label = { (text: String) in Self.text(text, font: .subheadline.bold()) }
      context.draw(label(chart.axes.left), at: CGPoint(x: 8, y: mid - 6), anchor: UnitPoint(x: 0, y: 1))
      context.draw(label(chart.axes.right), at: CGPoint(x: side - 8, y: mid - 6), anchor: UnitPoint(x: 1, y: 1))
      // The vertical labels run down beside the axis, turned a quarter
      // clockwise as on the website.
      var vertical = context
      vertical.translateBy(x: mid + 6, y: 0)
      vertical.rotate(by: .degrees(90))
      vertical.draw(label(chart.axes.top), at: CGPoint(x: 8, y: 0), anchor: UnitPoint(x: 0, y: 1))
      vertical.draw(label(chart.axes.bottom), at: CGPoint(x: side - 8, y: 0), anchor: UnitPoint(x: 1, y: 1))

      for dot in chart.dots {
        let center = CGPoint(x: dot.x * side, y: dot.y * side)
        let circle = Path(ellipseIn: CGRect(x: center.x - 8, y: center.y - 8, width: 16, height: 16))
        context.fill(circle, with: .color(Color(hex: dot.color) ?? .gray))
        context.stroke(circle, with: .color(.white), lineWidth: 2)
        if !dot.name.isEmpty {
          var shadowed = context
          shadowed.addFilter(.shadow(color: .black.opacity(0.5), radius: 2))
          shadowed.draw(Self.text(dot.name, font: .caption), at: CGPoint(x: center.x, y: center.y - 12), anchor: .bottom)
        }
      }
    }
    .aspectRatio(1, contentMode: .fit)
    // The square does not grow with the text. The website draws its labels
    // at a fixed size, and past this size they would run into each other.
    .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
    .environment(\.layoutDirection, .leftToRight)
  }

  /// White text in a right-to-left run of its own. The drawing is laid out
  /// left to right, and «نقطة 4» must still read as Arabic.
  private static func text(_ string: String, font: Font) -> Text {
    Text(verbatim: "\u{2067}\(string)\u{2069}").font(font).foregroundStyle(.white)
  }
}

/// The drawing on screen. A tap away from the dots adds a dot there. A dot
/// moves with a drag and opens its sheet with a tap. Each dot takes touches
/// in a 44 point circle, wider than the website's 15 pixels.
struct AlignmentBoard: View {
  let store: StoreOf<AlignmentFeature>
  @GestureState private var drag: Drag?
  @State private var drops = 0

  /// How far a VoiceOver action moves a dot: a twentieth of the chart.
  private static let step = 0.05

  private struct Drag {
    let id: Int
    let x: Double
    let y: Double
  }

  var body: some View {
    let chart = store.chart
    GeometryReader { proxy in
      let side = proxy.size.width
      let shown = moved(chart)
      AlignmentDrawing(chart: shown)
        .contentShape(Rectangle())
        .onTapGesture { location in
          store.send(.chartTapped(x: location.x / side, y: location.y / side))
        }
        .accessibilityElement()
        .accessibilityLabel(
          "بوصلة سياسية: المحور الأفقي من \(chart.axes.left) إلى \(chart.axes.right)، والعمودي من \(chart.axes.top) إلى \(chart.axes.bottom)، وعليها \(chart.dots.count) \(chart.dots.count == 1 ? "نقطة" : "نقاط")."
        )
        .accessibilityHint("اضغط مرتين لإضافة نقطة في المنتصف.")
        .overlay {
          ForEach(shown.dots) { dot in
            handle(dot, stored: chart.dots.first { $0.id == dot.id } ?? dot, chart: chart, side: side)
          }
        }
    }
    .aspectRatio(1, contentMode: .fit)
    .environment(\.layoutDirection, .leftToRight)
    .sensoryFeedback(.impact(weight: .light), trigger: drops)
  }

  /// The chart with the dragged dot where the finger is.
  private func moved(_ chart: AlignmentChart) -> AlignmentChart {
    guard let drag else { return chart }
    var chart = chart
    chart.moveDot(drag.id, x: drag.x, y: drag.y)
    return chart
  }

  /// The touch target of a dot, drawn at `dot`. A drag starts from `stored`,
  /// where the dot was before the finger moved it.
  private func handle(_ dot: AlignmentChart.Dot, stored: AlignmentChart.Dot, chart: AlignmentChart, side: CGFloat) -> some View {
    Color.clear
      .frame(width: 44, height: 44)
      .contentShape(Circle())
      .onTapGesture { store.send(.dotTapped(dot.id)) }
      .gesture(
        // Global space: the target moves under the finger, its own space with it.
        DragGesture(minimumDistance: 4, coordinateSpace: .global)
          .updating($drag) { value, drag, _ in
            drag = Drag(
              id: dot.id,
              x: stored.x + Double(value.translation.width / side),
              y: stored.y + Double(value.translation.height / side)
            )
          }
          .onEnded { value in
            store.send(.dotMoved(
              dot.id,
              x: stored.x + Double(value.translation.width / side),
              y: stored.y + Double(value.translation.height / side)
            ))
            drops += 1
          }
      )
      .accessibilityElement()
      .accessibilityLabel(dot.name.isEmpty ? "نقطة بلا اسم" : dot.name)
      .accessibilityValue(chart.position(of: stored))
      .accessibilityAddTraits(.isButton)
      .accessibilityAction { store.send(.dotTapped(dot.id)) }
      .accessibilityActions {
        Button("نحو «\(chart.axes.left)»") { store.send(.dotMoved(dot.id, x: stored.x - Self.step, y: stored.y)) }
        Button("نحو «\(chart.axes.right)»") { store.send(.dotMoved(dot.id, x: stored.x + Self.step, y: stored.y)) }
        Button("نحو «\(chart.axes.top)»") { store.send(.dotMoved(dot.id, x: stored.x, y: stored.y - Self.step)) }
        Button("نحو «\(chart.axes.bottom)»") { store.send(.dotMoved(dot.id, x: stored.x, y: stored.y + Self.step)) }
      }
      .position(x: dot.x * side, y: dot.y * side)
  }
}

/// The website's share card (AlignmentShareCard): the brand and the section,
/// the title, the two axes, the chart, then the address.
struct AlignmentShareCard: View {
  let chart: AlignmentChart

  var body: some View {
    VStack(alignment: .leading, spacing: 16) {
      HStack(spacing: 12) {
        Text("المساحة السورية").font(.headline)
        Divider().frame(height: 20)
        Text("مولّد البوصلة").font(.footnote.bold()).foregroundStyle(.secondary)
      }
      VStack(alignment: .leading, spacing: 6) {
        Text("البوصلة السياسية").font(.title.bold())
        // As the website: the right end first, so each pair sits as on the chart.
        Group {
          Text("\(chart.axes.right) ↔ \(chart.axes.left)")
          Text("\(chart.axes.top) ↔ \(chart.axes.bottom)")
        }
        .font(.subheadline)
        .foregroundStyle(.secondary)
      }
      AlignmentDrawing(chart: chart)
        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Color(.separator)))
      Divider()
      HStack {
        Spacer()
        Text(verbatim: "syrian.zone/alignment").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
      }
    }
    .padding(24)
    .frame(width: 460)
    .background(Color(.systemBackground))
  }
}
