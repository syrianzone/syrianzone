@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

/// The atlas screen chooses datasets, figures and picks as the website
/// does. The datasets spell places as `GET /v1/atlas` does.
@MainActor
struct AtlasFeatureTests {
  private typealias Group = Atlas.GroupsPayload.AdditionalPropertiesPayloadPayload

  private static func group(_ id: Int, _ note: String, _ cities: [String: Int]) -> Group {
    Group(sourceId: id, note: note, date: "2021-01-01", sourceUrl: nil, cities: .init(additionalProperties: cities))
  }

  private static let atlas = Atlas(
    groups: .init(additionalProperties: [
      "population": [
        group(1, "Population within 15km radius", ["Damascus": 4_066_006]),
        group(4, "Governorate populations", ["Damascus": 2_000_000, "Hamah": 1_500_000])
      ],
      "idp": [group(8, "OCHA UNHCR", ["Ḩamāh": 300_000, "Damascus": 0])],
      "idp_returnees": [group(9, "UNHCR", ["Ḩamāh": 1000]), group(10, "UNHCR Refugee Returnees from abroad", ["Ḩamāh": 2000])]
    ]),
    rainfallData: .init(additionalProperties: [
      "SY05": [.init(year: 2025, rainfall: 117.25, rainfallAvg: 4.52), .init(year: 2021, rainfall: 148.07, rainfallAvg: 4.59)]
    ])
  )

  private static func city(_ temperature: Double?) -> AtlasCity {
    AtlasCity(
      coordinates: .init(latitude: 33.5, longitude: 36.3),
      currentConditions: .init(temperatureCelsius: temperature),
      dailyForecastSummary: .init(),
      climateTrends: .init(),
      airQuality: .init(),
      droughtRisk: .init(droughtRisk: "High"),
      historicalSummary: .init()
    )
  }

  /// Homs's current fetch failed: the report still has its drought risk.
  private static let environment = AtlasEnvironment(
    metadata: .init(country: "Syria", reportDate: "2026-12-02", dataSources: ["Open-Meteo"], citiesAnalyzed: 2),
    cities: .init(additionalProperties: ["Damascus": city(8.8), "Homs": city(nil)]),
    countryLevel: .init(
      worldBankClimateData: .init(status: "ok"),
      climateContext: .init(classification: "Mostly semi-arid to arid", mainClimateChallenges: [], keyWaterBasins: [])
    ),
    summary: .init(totalCitiesAnalyzed: 2, dataCollectionDate: "2026-12-02", keyFindings: [], recommendations: [])
  )

  @Test
  func eachLayerOpensOnTheWebsitesDataset() async {
    let store = TestStore(initialState: AtlasFeature.State()) { AtlasFeature() }
    store.exhaustivity = .off

    await store.send(.loaded(Self.atlas))
    // Population opens on the dataset of the governorate total.
    #expect(store.state.source?.id == 4)
    #expect(store.state.total?.value == 3_500_000)
    #expect(store.state.values.map(\.id) == ["damascus", "hama"])
    #expect(store.state.callout == nil)

    await store.send(.layerTapped(.returnees))
    #expect(store.state.source?.id == 9)
    await store.send(.binding(.set(\.populationSource, 10)))
    #expect(store.state.source?.id == 10)
    // The chip of the layer on screen keeps the chosen dataset.
    await store.send(.layerTapped(.returnees))
    #expect(store.state.source?.id == 10)
    await store.send(.layerTapped(.idp))
    #expect(store.state.populationSource == nil)
    #expect(store.state.source?.id == 8)
  }

  @Test
  func aComparisonFindsAGovernorateInEveryDataset() async {
    let store = TestStore(initialState: AtlasFeature.State()) { AtlasFeature() }
    store.exhaustivity = .off

    await store.send(.loaded(Self.atlas))
    await store.send(.compareTapped("damascus"))
    await store.send(.compareTapped("hama"))
    #expect(store.state.compared == ["damascus", "hama"])
    // The table says "Hamah", the displacement dataset "Ḩamāh".
    #expect(store.state.figure("hama", in: .population) == 1_500_000)
    #expect(store.state.figure("hama", in: .idp) == 300_000)
    #expect(store.state.figure("hama", in: .returnees) == 1000)
    #expect(store.state.figure("damascus", in: .idp) == 0)

    await store.send(.compareTapped("aleppo"))
    #expect(store.state.compared == ["hama", "aleppo"])
    await store.send(.comparisonClosed)
    #expect(store.state.compared.isEmpty)
  }

  @Test
  func rainfallDropsTheComparisonAndShowsTheLatestYear() async {
    var state = AtlasFeature.State(selected: "damascus", compared: ["damascus", "hama"], populationSource: 1)
    state.atlas = Self.atlas
    let store = TestStore(initialState: state) { AtlasFeature() }
    store.exhaustivity = .off

    await store.send(.layerTapped(.rainfall))
    #expect(store.state.selected == nil)
    #expect(store.state.compared.isEmpty)
    #expect(store.state.populationSource == nil)
    #expect(store.state.values.map(\.value) == [117.25])
    #expect(store.state.values.first?.detail == "عام 2025")

    await store.send(.governorateTapped("hama"))
    #expect(store.state.sheet == AtlasPick(governorate: "hama", layer: .rainfall))
    #expect(store.state.callout == "آخر هطول: 117.25 ملم")
    #expect(store.state.path == "/atlas?layer=rainfall&governorate=hama")
    await store.send(.layerTapped(.rainfall))
    #expect(store.state.selected == "hama")
    await store.send(.governorateTapped("hama"))
    #expect(store.state.selected == nil)
    #expect(store.state.sheet == nil)
  }

  @Test
  func aClimateReportWithoutACurrentReadingStaysInTheList() async {
    let store = TestStore(initialState: AtlasFeature.State(layer: .environmental)) { AtlasFeature() }
    store.exhaustivity = .off

    await store.send(.environmentLoaded(Self.environment))
    #expect(store.state.values.map(\.id) == ["damascus", "homs"])
    #expect(store.state.values.map(\.value) == [8.8, nil])
    await store.send(.governorateTapped("homs"))
    #expect(store.state.callout == "خطر الجفاف: مرتفع")
    await store.send(.governorateTapped("aleppo"))
    #expect(store.state.callout == "لا توجد بيانات بيئية")
  }

  @Test
  func everyGovernorateHasAnOutlineThatHoldsItsLabel() {
    #expect(Set(AtlasShape.all.map(\.id)) == Set(GovernorateFacts.all.map(\.id)))
    for shape in AtlasShape.all {
      let holders = AtlasShape.all.filter { $0.contains(longitude: shape.center[0], latitude: shape.center[1]) }
      #expect(holders.map(\.id) == [shape.id])
    }
    // Damascus is a hole in Rural Damascus.
    let damascus = AtlasShape.all.filter { $0.contains(longitude: 36.2765, latitude: 33.5138) }
    #expect(damascus.map(\.id) == ["damascus"])
  }
}
