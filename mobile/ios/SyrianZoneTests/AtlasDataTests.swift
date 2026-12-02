@testable import SyrianZone
import Foundation
import Testing

/// The website's vitest cases for the atlas legend
/// (`Pages/Population/constants/data-config.test.ts`), and the website's
/// number formats, as golden cases. The expected numbers come from a
/// JavaScript engine.
struct AtlasDataTests {
  @Test(arguments: [AtlasLayer.population, .idp, .returnees, .rainfall])
  func eachValueLegendIsDrawnFromItsOwnThresholds(layer: AtlasLayer) {
    let thresholds = layer.thresholds
    let lowEdge = thresholds[1]
    let highEdge = thresholds[2]
    let bands = AtlasScale.bands(layer, thresholds: thresholds)
    let legend = AtlasScale.legend(bands)
    #expect(legend.count == 4)
    #expect(legend[0] == "لا توجد بيانات")
    #expect(legend[1].contains(lowEdge >= 1000 ? "ألف" : String(lowEdge)))
    #expect(legend[2].contains(layer == .rainfall ? "مم" : "-"))
    #expect(legend[3].hasPrefix("أكثر من"))

    let band = { (value: Int) in AtlasScale.band(of: Double(value), in: bands, layer: layer) }
    #expect(band(0) == nil)
    #expect(band(1) == 0)
    #expect(band(lowEdge) == 0)
    #expect(band(lowEdge + 1) == 1)
    #expect(band(highEdge) == 1)
    #expect(band(highEdge + 1) == 2)
  }

  @Test
  func dataDrivenThresholdsMoveTheFillAndTheLegendTogether() {
    let bands = AtlasScale.bands(.idp, thresholds: [0, 123_456, 789_012])
    #expect(AtlasScale.legend(bands) == ["لا توجد بيانات", "حتى 123 ألف", "123 ألف - 789 ألف", "أكثر من 789 ألف"])
    #expect(AtlasScale.band(of: 123_456, in: bands, layer: .idp) == 0)
    #expect(AtlasScale.band(of: 123_457, in: bands, layer: .idp) == 1)
    #expect(AtlasScale.band(of: 789_013, in: bands, layer: .idp) == 2)
  }

  @Test
  func thePageTakesThresholdsFromTheLargestFigure() {
    #expect(AtlasScale.thresholds(.population, figures: [4_066_006, 0, 100]) == [406_600, 1_626_402, 2_846_204])
    #expect(AtlasScale.thresholds(.idp, figures: [0]) == AtlasLayer.idp.thresholds)
    #expect(AtlasScale.thresholds(.rainfall, figures: [900]) == [100, 300, 500])
  }

  @Test
  func theClimateLegendIsTheTemperatureBands() {
    let bands = AtlasScale.bands(.environmental, thresholds: AtlasLayer.environmental.thresholds)
    #expect(AtlasScale.legend(bands) == ["لا توجد بيانات"] + AtlasScale.temperature.map(\.label))
    let band = { (value: Double?) in AtlasScale.band(of: value, in: bands, layer: .environmental) }
    #expect(band(-100) == 0)
    #expect(band(0) == 0)
    for (index, edge) in AtlasScale.temperature.enumerated() {
      if let max = edge.max {
        #expect(band(max) == (edge.maxInclusive ? index : index + 1))
      }
    }
    #expect(band(41) == 3)
    #expect(band(nil) == nil)
  }

  @Test
  func numbersReadAsOnTheWebsite() {
    #expect(AtlasScale.compact(1_250_000) == "1.3 م")
    #expect(AtlasScale.compact(2_000_000) == "2 م")
    #expect(AtlasScale.compact(1_626_402) == "1.6 م")
    #expect(AtlasScale.compact(1500) == "2 ألف")
    #expect(AtlasScale.compact(2500) == "3 ألف")
    #expect(AtlasScale.compact(999) == "999")

    #expect(AtlasNumber.fixed(1.15, 1) == "1.1")
    #expect(AtlasNumber.fixed(1.25, 1) == "1.3")
    #expect(AtlasNumber.fixed(117.25, 1) == "117.3")
    #expect(AtlasNumber.fixed(148.07, 1) == "148.1")
    #expect(AtlasNumber.fixed(-1.25, 1) == "-1.3")
    #expect(AtlasNumber.fixed(0.75, 1) == "0.8")
    #expect(AtlasNumber.fixed(2.5, 0) == "3")
    #expect(AtlasNumber.fixed(0.125, 2) == "0.13")
    #expect(AtlasNumber.fixed(1.005, 2) == "1.00")

    #expect(AtlasNumber.grouped(1_234_567) == "1,234,567")
    #expect(AtlasNumber.grouped(0) == "0")
    #expect(AtlasNumber.plain(23) == "23")
    #expect(AtlasNumber.plain(23.4) == "23.4")
    #expect(AtlasNumber.plain(-0.5) == "-0.5")
    #expect(AtlasNumber.compassPoint(0) == "N")
    #expect(AtlasNumber.compassPoint(22.5) == "NE")
    #expect(AtlasNumber.compassPoint(180) == "S")
    #expect(AtlasNumber.compassPoint(350) == "N")
  }

  @Test
  func theTotalPrefersTheGovernorateDataset() {
    let ids = ["Damascus": "damascus", "Hamah": "hama", "Aleppo": "aleppo"]
    let cities = AtlasSource(id: 1, note: "Population within 15km radius", date: "2020-01-01", url: nil, values: ["Damascus": 4_066_006, "Aleppo": 3_086_786])
    let governorates = AtlasSource(id: 4, note: "Governorate populations", date: "2021-01-01", url: nil, values: ["Damascus": 2_000_000, "Hamah": 1_500_000, "Nowhere": 7, "Aleppo": 0])
    let total = AtlasTotal([cities, governorates]) { ids[$0] }
    // Aleppo has no positive governorate figure: the city dataset fills it.
    #expect(total?.value == 2_000_000 + 1_500_000 + 3_086_786)
    #expect(total?.source == governorates)
    #expect(governorates.caption == "سكان المحافظات · \u{2066}2021-01-01\u{2069}")
    #expect(governorates.label == "سكان المحافظات · 2021")
    #expect(AtlasTotal([cities]) { ids[$0] }?.source == cities)
    #expect(AtlasTotal([]) { ids[$0] } == nil)
    #expect(AtlasSource(id: 7, note: "Governorate estimates", date: nil, url: nil, values: [:]).isGovernorateSummary)
  }

  @Test
  func aComparisonKeepsTheTwoLatestPicks() {
    var picks = AtlasComparison.toggled([], "damascus")
    picks = AtlasComparison.toggled(picks, "hama")
    #expect(picks == ["damascus", "hama"])
    picks = AtlasComparison.toggled(picks, "aleppo")
    #expect(picks == ["hama", "aleppo"])
    picks = AtlasComparison.toggled(picks, "hama")
    #expect(picks == ["aleppo"])
  }

  @Test
  func aShapeHoldsThePointsInsideItsOutlineButNotInItsHoles() {
    let outside = [[0.0, 0.0], [10, 0], [10, 10], [0, 10], [0, 0]]
    let hole = [[4.0, 4.0], [6, 4], [6, 6], [4, 6], [4, 4]]
    let island = [[20.0, 20.0], [30, 20], [30, 30], [20, 20]]
    let shape = AtlasShape(id: "x", center: [2, 2], polygons: [[outside, hole], [island]])
    #expect(shape.contains(longitude: 2, latitude: 2))
    #expect(!shape.contains(longitude: 5, latitude: 5))
    #expect(shape.contains(longitude: 28, latitude: 22))
    #expect(!shape.contains(longitude: 22, latitude: 28))
    #expect(!shape.contains(longitude: 15, latitude: 5))
  }
}
