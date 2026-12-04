import Foundation

/// The person's own political chart, the website's /alignment: four axis
/// labels, four quadrant colours and named dots. The website keeps a dot's
/// position in pixels of its canvas. The app keeps it as a fraction of the
/// chart's side, so a dot stays in place when a rotation or a wider window
/// changes the size of the chart.
struct AlignmentChart: Codable, Equatable, Sendable {
  var axes = Axes()
  var colors = Colors()
  var dots: [Dot] = []

  struct Axes: Codable, Equatable, Sendable {
    var left = "اقتصادي"
    var right = "ليبرالي"
    var top = "محافظ"
    var bottom = "تقدمي"
  }

  struct Colors: Codable, Equatable, Sendable {
    var topLeft = "#4CAF50"
    var topRight = "#2196F3"
    var bottomLeft = "#FF9800"
    var bottomRight = "#9C27B0"
  }

  struct Dot: Codable, Equatable, Identifiable, Sendable {
    let id: Int
    var x: Double
    var y: Double
    var color: String
    var name: String
  }

  enum Axis: CaseIterable, Sendable {
    case left, right, top, bottom

    var field: WritableKeyPath<Axes, String> {
      switch self {
      case .left: \.left
      case .right: \.right
      case .top: \.top
      case .bottom: \.bottom
      }
    }

    /// The website's field label.
    var title: String {
      switch self {
      case .left: "المحور الأفقي (اليسار)"
      case .right: "المحور الأفقي (اليمين)"
      case .top: "المحور العمودي (الأعلى)"
      case .bottom: "المحور العمودي (الأسفل)"
      }
    }
  }

  enum Quadrant: CaseIterable, Sendable {
    case topLeft, topRight, bottomLeft, bottomRight

    var field: WritableKeyPath<Colors, String> {
      switch self {
      case .topLeft: \.topLeft
      case .topRight: \.topRight
      case .bottomLeft: \.bottomLeft
      case .bottomRight: \.bottomRight
      }
    }

    var title: String {
      switch self {
      case .topLeft: "أعلى اليسار"
      case .topRight: "أعلى اليمين"
      case .bottomLeft: "أسفل اليسار"
      case .bottomRight: "أسفل اليمين"
      }
    }
  }

  /// The website's colours for new dots, one after the other.
  static let palette = ["#f44336", "#4caf50", "#2196f3", "#ffeb3b", "#e91e63", "#00bcd4", "#ff9800", "#9c27b0"]

  /// Adds a dot as the website does: the next colour of the palette and
  /// the name «نقطة n». The id is the time in milliseconds, as on the
  /// website, and always more than the largest. So an id never comes back
  /// after its dot goes, and a sheet still open on it in another window
  /// cannot edit a new dot.
  mutating func addDot(x: Double, y: Double, at now: Date) {
    guard x.isFinite, y.isFinite else { return }
    dots.append(Dot(
      id: max(Int(now.timeIntervalSince1970 * 1000), (dots.map(\.id).max() ?? 0) + 1),
      x: Self.clamped(x),
      y: Self.clamped(y),
      color: Self.palette[dots.count % Self.palette.count],
      name: "نقطة \(dots.count + 1)"
    ))
  }

  /// Moves a dot, kept inside the chart.
  mutating func moveDot(_ id: Int, x: Double, y: Double) {
    guard x.isFinite, y.isFinite else { return }
    edit(id) {
      $0.x = Self.clamped(x)
      $0.y = Self.clamped(y)
    }
  }

  mutating func edit(_ id: Int, _ change: (inout Dot) -> Void) {
    guard let index = dots.firstIndex(where: { $0.id == id }) else { return }
    change(&dots[index])
  }

  mutating func removeDot(_ id: Int) {
    dots.removeAll { $0.id == id }
  }

  /// Like the website, takes only a `#rrggbb` colour.
  mutating func setColor(_ hex: String, ofDot id: Int) {
    guard Self.isColor(hex) else { return }
    edit(id) { $0.color = hex }
  }

  mutating func setColor(_ hex: String, of quadrant: Quadrant) {
    guard Self.isColor(hex) else { return }
    colors[keyPath: quadrant.field] = hex
  }

  /// Where a dot sits, in the words of the axes: «نحو «اقتصادي» 50٪، نحو
  /// «تقدمي» 80٪». 100٪ is the edge of the chart. VoiceOver reads it as the
  /// value of the dot.
  func position(of dot: Dot) -> String {
    func toward(_ value: Double, _ low: String, _ high: String) -> String {
      let percent = Int((abs(value - 0.5) * 200).rounded())
      return percent == 0 ? "في الوسط" : "نحو «\(value < 0.5 ? low : high)» \(percent)٪"
    }
    return toward(dot.x, axes.left, axes.right) + "، " + toward(dot.y, axes.top, axes.bottom)
  }

  private static func clamped(_ value: Double) -> Double {
    min(max(value, 0), 1)
  }

  private static func isColor(_ text: String) -> Bool {
    text.count == 7 && text.hasPrefix("#") && text.dropFirst().allSatisfy { $0.isASCII && $0.isHexDigit }
  }
}
