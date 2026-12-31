import ComposableArchitecture
import MapKit
import SwiftUI

/// أطلس — Syria's population, displacement, returns, rainfall and climate by
/// governorate (the web's /atlas): a map of proportional circles, a ranked
/// chart, and rows that open each governorate's page.
@Reducer
struct AtlasFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var atlas: Atlas?
    var environment: AtlasEnvironment?
    var layer: Layer = .population
    /// Which population measure is shown, by indicator key; the DTM count by default.
    var populationMeasure: String?
    var loading: LoadingState = .idle

    /// The measure the layer reads: a population estimate, IDPs, returnees or
    /// the season's rainfall.
    var indicator: Atlas.IndicatorsPayloadPayload? {
      guard let atlas, let key = indicatorKey else { return nil }
      return atlas.indicators.first { $0.key == key }
    }

    private var indicatorKey: String? {
      switch layer {
      case .population: populationMeasure ?? "population_total"
      case .displaced: "idps"
      case .returnees: "idp_returnees"
      case .rainfall: "rainfall_season_mm"
      case .climate: nil
      }
    }

    /// The population measures the atlas publishes: the DTM count and WorldPop's model.
    var measures: [AtlasMeasure] {
      guard layer == .population, let atlas else { return [] }
      return atlas.indicators
        .filter { $0.group == "population" && $0.kind == "count" && $0.scale != "none" }
        .map(AtlasMeasure.init)
    }

    /// The dataset behind the measure the layer reads, for its citation.
    var dataset: Atlas.DatasetsPayloadPayload? {
      guard let source = indicator?.source else { return nil }
      return atlas?.datasets.first { $0.source == source }
    }

    /// One value per governorate for the chosen layer, largest first.
    var values: [AtlasValue] {
      if layer == .climate {
        guard let cities = environment?.units.additionalProperties else { return [] }
        let names = Dictionary(uniqueKeysWithValues: (atlas?.units ?? []).map { ($0.id, $0.nameAr) })
        return cities.compactMap { id, city in
          guard
            let temperature = city.weather?.temperatureC,
            let name = names[id],
            let facts = GovernorateFacts.matching(name) else { return nil }
          let detail = city.air?.usAqi.map { "جودة الهواء: \($0)" }
          return AtlasValue(facts: facts, value: temperature, detail: detail)
        }
        .sorted { $0.value > $1.value }
      }

      guard let atlas, let indicator, let byUnit = atlas.values.additionalProperties[indicator.key]?.additionalProperties else { return [] }
      return atlas.units.compactMap { unit in
        guard unit.level == "governorate", let value = byUnit[unit.id], let facts = GovernorateFacts.matching(unit.nameAr) else { return nil }
        return AtlasValue(facts: facts, value: value, detail: nil)
      }
      .sorted { $0.value > $1.value }
    }
  }

  enum Layer: String, CaseIterable, Sendable {
    case population, displaced, returnees, rainfall, climate

    var label: String {
      switch self {
      case .population: "السكان"
      case .displaced: "النازحون"
      case .returnees: "العائدون"
      case .rainfall: "الأمطار"
      case .climate: "المناخ"
      }
    }

    var color: Color {
      switch self {
      case .population: .indigo
      case .displaced: .orange
      case .returnees: .green
      case .rainfall: .cyan
      case .climate: .red
      }
    }

    var unit: String {
      switch self {
      case .population, .displaced, .returnees: "نسمة"
      case .rainfall: "مم"
      case .climate: "°"
      }
    }
  }

  static let atlasKey = "atlas"
  static let environmentKey = "atlas/environment"

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case refresh
    case loaded(Atlas)
    case environmentLoaded(AtlasEnvironment)
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding(\.layer):
        state.populationMeasure = nil
        return .none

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
      }
    }
  }

  private func load(_ state: inout State, force: Bool) -> Effect<Action> {
    state.loading = .loading
    return .merge(
      // Published datasets: they change with an import, not by the hour.
      .cached(Self.atlasKey, policy: .weekly, force: force, fetch: apiClient.atlas) { .loaded($0) } failed: { .failed },
      .cached(Self.environmentKey, policy: .daily, force: force, fetch: apiClient.atlasEnvironment) { .environmentLoaded($0) } failed: { .binding(.set(\.environment, nil)) }
    )
  }
}

struct AtlasMeasure: Equatable, Identifiable {
  let key: String
  let label: String

  init(_ indicator: Atlas.IndicatorsPayloadPayload) {
    key = indicator.key
    label = indicator.labelAr
  }

  var id: String {
    key
  }
}

struct AtlasValue: Equatable, Identifiable {
  let facts: GovernorateFacts
  let value: Double
  let detail: String?

  /// The row's name: the governorate.
  var name: String {
    facts.nameAr
  }

  var id: String {
    facts.id
  }

  static func == (lhs: AtlasValue, rhs: AtlasValue) -> Bool {
    lhs.id == rhs.id && lhs.value == rhs.value && lhs.detail == rhs.detail
  }
}

// MARK: - View

struct AtlasView: View {
  @Bindable var store: StoreOf<AtlasFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.atlas == nil) {
      store.send(.refresh)
    } content: {
      let values = store.values
      let layer = store.layer
      List {
        Section {
          Picker("الطبقة", selection: $store.layer) {
            ForEach(AtlasFeature.Layer.allCases, id: \.self) { layer in
              Text(layer.label).tag(layer)
            }
          }
          .pickerStyle(.segmented)
          .listRowInsets(EdgeInsets(top: 8, leading: 12, bottom: 8, trailing: 12))

          AtlasMap(values: values, layer: layer)
            .frame(height: 280)
            .listRowInsets(EdgeInsets())
        } footer: {
          if layer == .climate, store.environment == nil {
            Text("بيانات المناخ غير متاحة الآن.")
          }
        }

        if store.measures.count > 1 {
          Section("التقدير") {
            Picker("التقدير", selection: Binding(
              get: { store.populationMeasure ?? "population_total" },
              set: { store.populationMeasure = $0 }
            )) {
              ForEach(store.measures) { measure in
                Text(measure.label).tag(measure.key)
              }
            }
            .pickerStyle(.menu)
          }
        }

        if !values.isEmpty {
          Section {
            // Hand-drawn bars: in Arabic, Swift Charts squeezes horizontal
            // bars and lets the axis labels run into them.
            let largest = max(values.map(\.value).max() ?? 1, 1)
            VStack(spacing: 7) {
              ForEach(values) { item in
                HStack(spacing: 10) {
                  Text(item.name)
                    .font(.caption)
                    .frame(width: 72, alignment: .leading)
                  GeometryReader { proxy in
                    Capsule()
                      .fill(Color(.tertiarySystemFill))
                      .overlay(alignment: .leading) {
                        Capsule()
                          .fill(layer.color.gradient)
                          .frame(width: max(proxy.size.width * max(item.value, 0) / largest, 4))
                      }
                  }
                  .frame(height: 12)
                }
              }
            }
            .padding(.vertical, 6)
            .accessibilityHidden(true)
          }
        }

        Section {
          ForEach(values) { item in
            RouteLink(state: .governorate(GovernorateDetailFeature.State(id: item.facts.id, name: item.facts.nameAr))) {
              AtlasRow(item: item, layer: layer)
            }
          }
        } header: {
          Text(layer.label)
        } footer: {
          AtlasFooter(layer: layer, dataset: store.dataset)
        }
      }
      .refreshable { await store.send(.refresh).finish() }
    }
    .navigationTitle("أطلس سوريا")
    .freshness(AtlasFeature.atlasKey)
    .task { await store.send(.task).finish() }
  }
}

private struct AtlasRow: View {
  let item: AtlasValue
  let layer: AtlasFeature.Layer

  var body: some View {
    HStack {
      VStack(alignment: .leading, spacing: 2) {
        Text(item.name).font(.body.weight(.medium))
        if let detail = item.detail {
          Text(detail).font(.caption).foregroundStyle(.secondary)
        }
      }
      Spacer()
      Text(AtlasFormat.value(item.value, layer: layer))
        .font(.callout.monospacedDigit().weight(.semibold))
        .foregroundStyle(layer.color)
    }
  }
}

private enum AtlasFormat {
  static let locale = Locale(identifier: "ar-u-nu-latn")

  static func value(_ value: Double, layer: AtlasFeature.Layer) -> String {
    switch layer {
    case .population, .displaced, .returnees:
      Int(value).formatted(.number.notation(.compactName).locale(locale))
    case .rainfall:
      "\(value.formatted(.number.precision(.fractionLength(0)).locale(locale))) مم"
    case .climate:
      "\(value.formatted(.number.precision(.fractionLength(0)).locale(locale)))°"
    }
  }
}

private struct AtlasFooter: View {
  let layer: AtlasFeature.Layer
  let dataset: Atlas.DatasetsPayloadPayload?
  @Environment(\.openURL) private var openURL

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      switch layer {
      case .rainfall:
        Text("مجموع هطول الموسم حتى آخر dekad متاح.")
      case .climate:
        Text("الحرارة الآن في مراكز المحافظات، من Open-Meteo.")
      default:
        EmptyView()
      }
      if let dataset {
        let year = dataset.referencePeriod.map { String($0.prefix(4)) }
        Text([dataset.titleAr ?? dataset.publisherAr, year].compactMap(\.self).joined(separator: " · "))
        if let url = dataset.landingUrl.flatMap(URL.init(string:)) {
          Button("المصدر") { openURL(url) }.font(.footnote)
        }
      }
    }
  }
}

/// Proportional circles at the governorate centres: no boundary shapes to
/// download, and the figures stay readable at a glance.
private struct AtlasMap: View {
  let values: [AtlasValue]
  let layer: AtlasFeature.Layer

  var body: some View {
    let maximum = max(values.map(\.value).max() ?? 1, 1)
    Map(initialPosition: .region(.syria), interactionModes: [.zoom, .pan]) {
      ForEach(values) { item in
        let fraction = layer == .climate ? 0.5 : sqrt(max(item.value, 0) / maximum)
        Annotation(item.facts.nameAr, coordinate: item.facts.center, anchor: .center) {
          Circle()
            .fill(layer.color.opacity(0.55))
            .stroke(layer.color, lineWidth: 1)
            .frame(width: 14 + 46 * fraction, height: 14 + 46 * fraction)
            .overlay {
              if layer == .climate {
                Text(AtlasFormat.value(item.value, layer: layer)).font(.caption2.bold()).foregroundStyle(.white)
              }
            }
        }
      }
    }
    .mapStyle(.standard(emphasis: .muted, pointsOfInterest: .excludingAll))
    .accessibilityLabel("خريطة \(layer.label) حسب المحافظة")
  }
}
