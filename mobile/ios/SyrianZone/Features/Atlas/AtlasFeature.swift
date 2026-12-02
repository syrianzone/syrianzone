import ComposableArchitecture
import SwiftUI

typealias AtlasCity = AtlasEnvironment.CitiesPayload.AdditionalPropertiesPayload
typealias AtlasRainfallYear = Atlas.RainfallDataPayload.AdditionalPropertiesPayloadPayload

/// أطلس سوريا: population, displacement, returns, rainfall and climate by
/// governorate (the web's /atlas). A map of the governorates in the
/// layer's colours, its legend, and the website's tables and panels.
@Reducer
struct AtlasFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var atlas: Atlas?
    var environment: AtlasEnvironment?
    var layer: AtlasLayer = .population
    /// The governorate picked on the map or in a list, by id. The map
    /// marks it, and rainfall and climate show its figures in a sheet.
    var selected: String?
    /// The governorates to compare, by id: two at most, the older first.
    var compared: [String] = []
    /// The dataset that the layer shows, by `source_id`. Nil shows the
    /// website's default.
    var populationSource: Int?
    var loading: LoadingState = .idle

    /// The layer's datasets, in the API's order (the website's).
    var sources: [AtlasSource] {
      layer.groupKey.map { datasets($0) } ?? []
    }

    /// The chosen dataset. The default is the website's: for population,
    /// the dataset of the governorate total, else the first.
    var source: AtlasSource? {
      let sources = sources
      let first = layer == .population ? total?.source ?? sources.first : sources.first
      return sources.first { $0.id == populationSource } ?? first
    }

    /// The governorates' total, which the population layer shows.
    var total: AtlasTotal? {
      AtlasTotal(datasets(AtlasLayer.population.rawValue)) { GovernorateFacts.matching($0)?.id }
    }

    /// The figure of each governorate in the layer, by id.
    var figures: [String: Double] {
      switch layer {
      case .population, .idp, .returnees:
        (source.map(Self.byGovernorate) ?? [:]).mapValues { Double($0) }
      case .rainfall:
        GovernorateFacts.all.reduce(into: [String: Double]()) { figures, facts in
          figures[facts.id] = rainfall(facts.pcode).last?.rainfall
        }
      case .environmental:
        cities.compactMapValues(\.currentConditions.temperatureCelsius)
      }
    }

    /// The bands that the map and its legend share.
    var bands: [AtlasBand] {
      AtlasScale.bands(layer, thresholds: AtlasScale.thresholds(layer, figures: source.map { Array($0.values.values) } ?? []))
    }

    /// The rows of the layer's list, in the atlas's order (the website's).
    var values: [AtlasValue] {
      let figures = figures
      let cities = cities
      // A climate report can lack the current reading (the hourly fetch
      // failed) and still have the drought, trends and history.
      let listed = layer == .environmental ? Set(cities.keys) : Set(figures.keys)
      let isCity = layer.groupKey != nil && source?.isGovernorateLevel == false
      return AtlasShape.all.compactMap { shape in
        guard listed.contains(shape.id), let facts = GovernorateFacts.all.first(where: { $0.id == shape.id }) else { return nil }
        let detail: String? = switch layer {
        case .rainfall: rainfall(facts.pcode).last.map { "عام \($0.year)" }
        case .environmental: cities[shape.id].flatMap(Self.climateDetail)
        case .population, .idp, .returnees: nil
        }
        return AtlasValue(facts: facts, value: figures[shape.id], detail: detail, isCity: isCity)
      }
    }

    /// The climate readings by governorate id.
    var cities: [String: AtlasCity] {
      var byID: [String: AtlasCity] = [:]
      for (name, city) in environment?.cities.additionalProperties ?? [:] {
        if let id = GovernorateFacts.matching(name)?.id {
          byID[id] = city
        }
      }
      return byID
    }

    /// What the rainfall or climate sheet shows. Nil on a population layer.
    var sheet: AtlasPick? {
      guard let selected, layer.groupKey == nil else { return nil }
      return AtlasPick(governorate: selected, layer: layer)
    }

    /// The map's label for the picked governorate, worded as the website's
    /// tooltip.
    var callout: String? {
      guard let selected else { return nil }
      let value = figures[selected]
      switch layer {
      case .population, .idp, .returnees:
        return "\(layer.label): " + (value.map { AtlasNumber.grouped(Int($0)) } ?? AtlasScale.noData)
      case .rainfall:
        return value.map { "آخر هطول: \(AtlasNumber.plain($0)) ملم" } ?? "لا توجد بيانات مطرية"
      case .environmental:
        guard let city = cities[selected] else { return "لا توجد بيانات بيئية" }
        return value.map { "\(AtlasNumber.plain($0))°" } ?? Self.climateDetail(city) ?? "لا توجد قراءة حالية"
      }
    }

    var subtitle: String {
      switch layer {
      case .population, .idp, .returnees:
        return "خريطة تفاعلية للبيانات السكانية والإنسانية"
      case .rainfall:
        let years = atlas?.rainfallData.additionalProperties.values.flatMap { $0.map(\.year) } ?? []
        guard let first = years.min(), let last = years.max() else { return "بيانات الهطولات المطرية السنوية" }
        return "بيانات الهطولات المطرية السنوية (\(first)-\(last))"
      case .environmental:
        return "بيانات المناخ وجودة الهواء"
      }
    }

    /// A governorate's rainfall years, the oldest first.
    func rainfall(_ pcode: String) -> [AtlasRainfallYear] {
      (atlas?.rainfallData.additionalProperties[pcode] ?? []).sorted { $0.year < $1.year }
    }

    /// A governorate's figure in a population layer, for the comparison:
    /// from the chosen dataset for the layer on screen, else from the
    /// layer's first dataset, as the website takes them.
    func figure(_ id: String, in layer: AtlasLayer) -> Int {
      guard let key = layer.groupKey else { return 0 }
      let dataset = layer == self.layer ? source : datasets(key).first
      return dataset.map(Self.byGovernorate)?[id] ?? 0
    }

    func name(_ id: String) -> String {
      GovernorateFacts.all.first { $0.id == id }?.nameAr ?? id
    }

    /// The page's link. The layer and the pick are the app's own query: the
    /// website keeps both in the page.
    var path: String {
      let query = [layer == .population ? nil : "layer=\(layer.rawValue)", selected.map { "governorate=\($0)" }].compactMap(\.self)
      return query.isEmpty ? "/atlas" : "/atlas?" + query.joined(separator: "&")
    }

    private func datasets(_ key: String) -> [AtlasSource] {
      (atlas?.groups.additionalProperties[key] ?? []).map(AtlasSource.init)
    }

    /// A dataset's figures by governorate id. The datasets spell places in
    /// different ways ("Hamah", "Ḩamāh"), so the website's lookup by the
    /// table's spelling finds nothing in some datasets. This one does.
    private static func byGovernorate(_ source: AtlasSource) -> [String: Int] {
      var byID: [String: Int] = [:]
      for (name, value) in source.values {
        if let id = GovernorateFacts.matching(name)?.id, byID[id] == nil {
          byID[id] = value
        }
      }
      return byID
    }

    private static func climateDetail(_ city: AtlasCity) -> String? {
      let parts = [
        city.currentConditions.weatherDescription.map(AtlasFeature.weather),
        city.droughtRisk.droughtRisk.map { "خطر الجفاف: \(AtlasNumber.droughtLabel($0))" }
      ].compactMap(\.self)
      return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }
  }

  static let atlasKey = "atlas"
  static let environmentKey = "atlas/environment"

  /// The weather in Arabic, as Roznama words it.
  static func weather(_ description: String) -> String {
    RoznamaData.shared.weather.descriptions[description.lowercased()] ?? description
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case refresh
    case loaded(Atlas)
    case environmentLoaded(AtlasEnvironment)
    case failed
    case layerTapped(AtlasLayer)
    case governorateTapped(String?)
    case compareTapped(String)
    case comparisonClosed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding:
        return .none

      case .task:
        guard state.atlas == nil, state.loading != .loading else { return .none }
        return load(&state, force: false)

      case .refresh:
        return load(&state, force: true)

      case .loaded(let atlas):
        state.loading = .idle
        state.atlas = atlas
        return .none

      case .environmentLoaded(let environment):
        state.environment = environment
        return .none

      case .failed:
        state.loading = .failed
        return .none

      case .layerTapped(let layer):
        // As on the website: another layer opens on its default dataset
        // with nothing picked, and rainfall drops the comparison. The chip
        // of the layer on screen changes nothing.
        guard layer != state.layer else { return .none }
        state.layer = layer
        state.populationSource = nil
        state.selected = nil
        if layer == .rainfall {
          state.compared = []
        }
        return .none

      case .governorateTapped(let id):
        state.selected = id == state.selected ? nil : id
        return .none

      case .compareTapped(let id):
        state.compared = AtlasComparison.toggled(state.compared, id)
        return .none

      case .comparisonClosed:
        state.compared = []
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool) -> Effect<Action> {
    state.loading = .loading
    return .merge(
      // Published datasets: they change with an import, not by the hour.
      .cached(Self.atlasKey, policy: .weekly, force: force, fetch: apiClient.atlas) { .loaded($0) } failed: { .failed },
      // The server refreshes the climate report every hour.
      .cached(Self.environmentKey, policy: .hourly, force: force, fetch: apiClient.atlasEnvironment) { .environmentLoaded($0) } failed: { .binding(.set(\.environment, nil)) }
    )
  }
}

extension AtlasSource {
  init(_ group: Atlas.GroupsPayload.AdditionalPropertiesPayloadPayload) {
    self.init(
      id: group.sourceId,
      note: group.note,
      date: group.date,
      url: group.sourceUrl.flatMap(URL.init(string:)),
      values: group.cities.additionalProperties
    )
  }

  /// Every governorate has a figure: a governorate dataset. Otherwise the
  /// figures are cities' (no Rural Damascus, and Aleppo city is not the
  /// governorate).
  var isGovernorateLevel: Bool {
    Set(values.keys.compactMap { GovernorateFacts.matching($0)?.id }).count >= GovernorateFacts.all.count
  }
}

/// The governorate and the layer of the rainfall or climate sheet. The
/// sheet keeps them while it closes, after the pick is gone.
struct AtlasPick: Equatable, Identifiable {
  let governorate: String
  let layer: AtlasLayer

  /// One sheet for each layer: a tap on another governorate changes the
  /// sheet's content and does not close and open it again.
  var id: AtlasLayer {
    layer
  }
}

struct AtlasValue: Equatable, Identifiable {
  let facts: GovernorateFacts
  /// Nil for a climate report with no current temperature.
  let value: Double?
  let detail: String?
  /// The figure is for the governorate's main city, not the governorate.
  var isCity = false

  /// The row's name: the governorate, or its city for city datasets.
  var name: String {
    isCity ? "مدينة \(facts.nameAr)" : facts.nameAr
  }

  var id: String {
    facts.id
  }

  static func == (lhs: AtlasValue, rhs: AtlasValue) -> Bool {
    lhs.id == rhs.id && lhs.value == rhs.value && lhs.detail == rhs.detail && lhs.isCity == rhs.isCity
  }
}

// MARK: - View

struct AtlasView: View {
  @Bindable var store: StoreOf<AtlasFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.atlas == nil) {
      store.send(.refresh)
    } content: {
      let layer = store.layer
      List {
        Section {
          ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
              ForEach(AtlasLayer.allCases, id: \.self) { item in
                CategoryChip(title: item.label, selected: layer == item) {
                  store.send(.layerTapped(item))
                }
              }
            }
            .padding(.vertical, 4)
          }
        }
        .chipRowSection()

        Section {
          AtlasMap(
            layer: layer,
            figures: store.figures,
            bands: store.bands,
            selected: store.selected,
            callout: store.callout
          ) { store.send(.governorateTapped($0)) }
            .frame(height: 300)
            .listRowInsets(EdgeInsets())
          AtlasLegend(layer: layer, bands: store.bands)
        } header: {
          Text(store.subtitle)
        } footer: {
          Text("المس محافظة على الخريطة لعرض أرقامها.")
        }

        switch layer {
        case .population, .idp, .returnees:
          AtlasPopulationSections(store: store)
        case .rainfall:
          AtlasRainfallSection(store: store)
        case .environmental:
          AtlasEnvironmentSections(store: store)
        }
      }
      .refreshable { await store.send(.refresh).finish() }
      .sensoryFeedback(.selection, trigger: store.selected)
      .sheet(item: Binding(
        get: { store.sheet },
        set: {
          if $0 == nil {
            store.send(.governorateTapped(nil))
          }
        }
      )) { pick in
        AtlasGovernorateSheet(store: store, pick: pick)
      }
    }
    .navigationTitle("أطلس سوريا")
    // The climate report ages by the hour, the datasets by the import.
    .freshness(store.layer == .environmental ? AtlasFeature.environmentKey : AtlasFeature.atlasKey)
    .task { await store.send(.task).finish() }
  }
}
