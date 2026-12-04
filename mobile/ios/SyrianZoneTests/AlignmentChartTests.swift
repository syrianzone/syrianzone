@testable import SyrianZone
import Foundation
import Testing

/// The rules of the website's chart (Pages/Alignment/CompassClient.tsx), with
/// the cases of the retired React Native port that match the website.
struct AlignmentChartTests {
  typealias Dot = AlignmentChart.Dot

  /// At the epoch the clock gives 0, so the ids count 1, 2, 3.
  static let epoch = Date(timeIntervalSince1970: 0)

  @Test
  func startsWithTheWebsiteAxesColoursAndPalette() {
    let chart = AlignmentChart()
    #expect(chart.axes == AlignmentChart.Axes(left: "اقتصادي", right: "ليبرالي", top: "محافظ", bottom: "تقدمي"))
    #expect(chart.colors == AlignmentChart.Colors(topLeft: "#4CAF50", topRight: "#2196F3", bottomLeft: "#FF9800", bottomRight: "#9C27B0"))
    #expect(AlignmentChart.palette == ["#f44336", "#4caf50", "#2196f3", "#ffeb3b", "#e91e63", "#00bcd4", "#ff9800", "#9c27b0"])
    #expect(chart.dots.isEmpty)
  }

  @Test
  func newDotsTakeTheNextNameAndPaletteColour() {
    var chart = AlignmentChart()
    chart.addDot(x: 0.25, y: 0.75, at: Self.epoch)
    chart.addDot(x: 0.5, y: 0.5, at: Self.epoch)
    #expect(chart.dots[0] == Dot(id: 1, x: 0.25, y: 0.75, color: "#f44336", name: "نقطة 1"))
    #expect(chart.dots[1] == Dot(id: 2, x: 0.5, y: 0.5, color: "#4caf50", name: "نقطة 2"))
    for _ in 2..<9 {
      chart.addDot(x: 0.5, y: 0.5, at: Self.epoch)
    }
    // The ninth dot starts the palette again.
    #expect(chart.dots[8].color == "#f44336")
    #expect(chart.dots[8].name == "نقطة 9")
  }

  /// The id is the time, so it never comes back after its dot goes, even
  /// when that dot had the largest id. A sheet still open on it in another
  /// window cannot edit the new dot.
  @Test
  func idsNeverRepeatAfterARemoval() {
    var chart = AlignmentChart()
    for _ in 0..<3 {
      chart.addDot(x: 0.5, y: 0.5, at: Self.epoch)
    }
    chart.removeDot(2)
    chart.addDot(x: 0.5, y: 0.5, at: Self.epoch)
    #expect(chart.dots.map(\.id) == [1, 3, 4])
    // The website counts the dots for the name, not the ids.
    #expect(chart.dots.last?.name == "نقطة 3")
    chart.removeDot(4)
    let later = Date(timeIntervalSince1970: 1000)
    chart.addDot(x: 0.5, y: 0.5, at: later)
    chart.addDot(x: 0.5, y: 0.5, at: later)
    #expect(chart.dots.map(\.id) == [1, 3, 1_000_000, 1_000_001])
  }

  /// Positions are fractions of the side, so the same dot sits in the same
  /// place on a phone and on a tablet, and never outside the chart.
  @Test
  func positionsStayInsideTheChart() {
    var chart = AlignmentChart()
    chart.addDot(x: -0.2, y: 1.4, at: Self.epoch)
    #expect(chart.dots[0].x == 0)
    #expect(chart.dots[0].y == 1)
    chart.moveDot(1, x: 0.5, y: 0.1)
    #expect(chart.dots[0].x == 0.5)
    #expect(chart.dots[0].y == 0.1)
    chart.moveDot(1, x: 3, y: -1)
    #expect(chart.dots[0].x == 1)
    #expect(chart.dots[0].y == 0)
    // Like the website's number fields, a value that is not a number changes nothing.
    chart.moveDot(1, x: .nan, y: 0.5)
    chart.addDot(x: .infinity, y: 0.5, at: Self.epoch)
    #expect(chart.dots == [Dot(id: 1, x: 1, y: 0, color: "#f44336", name: "نقطة 1")])
    // An unknown dot changes nothing.
    chart.moveDot(9, x: 0.5, y: 0.5)
    chart.removeDot(9)
    #expect(chart.dots.count == 1)
  }

  @Test
  func onlyASixDigitHexColourIsTaken() {
    var chart = AlignmentChart()
    chart.addDot(x: 0.5, y: 0.5, at: Self.epoch)
    chart.setColor("#00ff00", of: .topLeft)
    chart.setColor("#ABCDEF", ofDot: 1)
    #expect(chart.colors.topLeft == "#00ff00")
    #expect(chart.dots[0].color == "#ABCDEF")
    for refused in ["url(https://example.org)", "#fff", "00ff00", "#00ff00 ", "#12345g", "red", ""] {
      chart.setColor(refused, of: .topLeft)
      chart.setColor(refused, ofDot: 1)
    }
    #expect(chart.colors.topLeft == "#00ff00")
    #expect(chart.dots[0].color == "#ABCDEF")
  }

  @Test
  func positionIsSaidInTheWordsOfTheAxes() {
    var chart = AlignmentChart()
    let dot = Dot(id: 1, x: 0.25, y: 0.9, color: "#f44336", name: "")
    #expect(chart.position(of: dot) == "نحو «اقتصادي» 50٪، نحو «تقدمي» 80٪")
    chart.axes.right = "يمين"
    chart.axes.top = "فوق"
    #expect(chart.position(of: Dot(id: 1, x: 1, y: 0, color: "#f44336", name: "")) == "نحو «يمين» 100٪، نحو «فوق» 100٪")
    #expect(chart.position(of: Dot(id: 1, x: 0.5, y: 0.5, color: "#f44336", name: "")) == "في الوسط، في الوسط")
  }

  /// The chart is kept on the device in the website's field names.
  @Test
  func savedChartReadsBackTheSame() throws {
    var chart = AlignmentChart()
    chart.axes.left = "<محور & \"خاص\">"
    chart.addDot(x: 0.25, y: 0.75, at: Self.epoch)
    chart.edit(1) { $0.name = "</text><script>" }
    let data = try JSONEncoder().encode(chart)
    #expect(try JSONDecoder().decode(AlignmentChart.self, from: data) == chart)
    let object = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])
    #expect(object.keys.sorted() == ["axes", "colors", "dots"])
  }
}
