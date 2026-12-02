@testable import SyrianZone
import Foundation
import Testing

/// The drawings and the statistics put things where the website does.
struct CompassMathTests {
  @Test
  func aMirroredAxisFillsTowardThePhysicalLeft() {
    let mirrored = CompassMath.axisFill(0.5, mirrored: true)
    #expect(mirrored.start == 0.25 && mirrored.width == 0.25)
    let plain = CompassMath.axisFill(0.5, mirrored: false)
    #expect(plain.start == 0.5 && plain.width == 0.25)
    let negative = CompassMath.axisFill(-0.5, mirrored: true)
    #expect(negative.start == 0.5 && negative.width == 0.25)
  }

  @Test
  func anAxisFillStopsAtTheEnd() {
    let fill = CompassMath.axisFill(-1.4, mirrored: false)
    #expect(fill.start == 0 && fill.width == 0.5)
    #expect(CompassMath.axisFill(0, mirrored: false).width == 0)
  }

  @Test
  func thePlanePutsFederalLibertyTopLeft() throws {
    let corner = try #require(CompassMath.planePoint(centralFederal: 1, authLib: 1))
    #expect(corner.x == 0 && corner.y == 0)
    let opposite = try #require(CompassMath.planePoint(centralFederal: -1, authLib: -1))
    #expect(opposite.x == 1 && opposite.y == 1)
    let centre = try #require(CompassMath.planePoint(centralFederal: 0, authLib: 0))
    #expect(centre.x == 0.5 && centre.y == 0.5)
  }

  @Test
  func thePlaneNeedsBothAxes() {
    #expect(CompassMath.planePoint(centralFederal: 0.3, authLib: nil) == nil)
    #expect(CompassMath.planePoint(centralFederal: nil, authLib: 0.3) == nil)
  }

  @Test
  func theStrongestLeanComesFirstAndTiesKeepTheAxisOrder() {
    let scores: [String: Double?] = ["a": 0.2, "b": -0.6, "c": nil, "d": 0.6]
    #expect(CompassMath.leaningAxes(scores, order: ["a", "b", "c", "d"]).map(\.id) == ["b", "d", "a"])
  }

  @Test
  func theMeanAnswerWeighsEachCountByItsAnswer() {
    #expect(CompassMath.meanAnswer([0, 0, 0, 0, 0]) == nil)
    #expect(CompassMath.meanAnswer([1, 0, 0, 0, 1]) == 0)
    #expect(CompassMath.meanAnswer([0, 0, 0, 0, 4]) == 2)
    #expect(CompassMath.meanAnswer([2, 1, 0, 1, 0]) == -1)
  }

  @Test
  func scoresPrintAsOnTheWebsite() {
    #expect(CompassMath.signed(0) == "0.00")
    #expect(CompassMath.signed(0.5) == "+0.50")
    #expect(CompassMath.signed(-0.25) == "-0.25")
  }

  @Test
  func percentagesRoundAndSurviveAnEmptyTotal() {
    #expect(CompassMath.percent(1, of: 3) == 33)
    #expect(CompassMath.percent(2, of: 3) == 67)
    #expect(CompassMath.percent(1, of: 0) == 0)
  }
}
