import Charts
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
    /// Which population dataset is shown, by `source_id`; the newest by default.
    var populationSource: Int?
    var loading: LoadingState = .idle

    /// The datasets the chosen layer can show, newest first.
    var sources: [AtlasSource] {
      guard let key = layer.groupKey, let groups = atlas?.groups.additionalProperties[key] else { return [] }
      return groups.map(AtlasSource.init).sorted { ($0.date ?? "", $0.id) > ($1.date ?? "", $1.id) }
    }

    /// The chosen dataset; by default the newest that covers every
    /// governorate (city counts are not governorate figures).
    var source: AtlasSource? {
      let sources = sources
      return sources.first { $0.id == populationSource } ?? sources.first(where: \.isGovernorateLevel) ?? sources.first
    }

    /// One value per governorate for the chosen layer, largest first.
    var values: [AtlasValue] {
      switch layer {
      case .population, .displaced, .returnees:
        guard let source else { return [] }
        var byGovernorate: [String: AtlasValue] = [:]
        for (name, value) in source.values {
          guard let facts = GovernorateFacts.matching(name), byGovernorate[facts.id] == nil else { continue }
          byGovernorate[facts.id] = AtlasValue(
            facts: facts,
            value: Double(value),
            detail: nil,
            isCity: !source.isGovernorateLevel
          )
        }
        return byGovernorate.values.sorted { $0.value > $1.value }

      case .rainfall:
        return GovernorateFacts.all.compactMap { facts in
          guard let years = atlas?.rainfallData.additionalProperties[facts.pcode], let latest = years.max(by: { $0.year < $1.year }) else { return nil }
          return AtlasValue(facts: facts, value: latest.rainfall, detail: "عام \(latest.year)")
        }
        .sorted { $0.value > $1.value }

      case .climate:
        guard let cities = environment?.cities.additionalProperties else { return [] }
        return cities.compactMap { name, city in
          guard let facts = GovernorateFacts.matching(name), let temperature = city.currentConditions.temperatureCelsius else { return nil }
          let detail = [
            city.currentConditions.weatherDescription.flatMap { RoznamaData.shared.weather.descriptions[$0.lowercased()] },
            city.droughtRisk.droughtRisk.map { "خطر الجفاف: \(Self.droughtLabel($0))" }
          ].compactMap(\.self).joined(separator: " · ")
          return AtlasValue(facts: facts, value: temperature, detail: detail.isEmpty ? nil : detail)
        }
        .sorted { $0.value > $1.value }
      }
    }

    /// Rainfall years for a governorate, for the chart under the list.
    func rainfall(_ pcode: String) -> [(year: Int, rainfall: Double, average: Double)] {
      (atlas?.rainfallData.additionalProperties[pcode] ?? []).map { ($0.year, $0.rainfall, $0.rainfallAvg) }.sorted { $0.year < $1.year }
    }

    private static func droughtLabel(_ risk: String) -> String {
      switch risk.lowercased() {
      case "very high": "مرتفع جداً"
      case "high": "مرتفع"
      case "moderate", "medium": "متوسط"
      case "low": "منخفض"
      default: risk
      }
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

    /// The atlas group the layer reads (`groups.population`, …).
    var groupKey: String? {
      switch self {
      case .population: "population"
      case .displaced: "idp"
      case .returnees: "idp_returnees"
      case .rainfall, .climate: nil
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
        state.populationSource = nil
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

struct AtlasSource: Equatable, Identifiable {
  let id: Int
  let note: String?
  let date: String?
  let url: URL?
  let values: [String: Int]

  init(_ group: Atlas.GroupsPayload.AdditionalPropertiesPayloadPayload) {
    id = group.sourceId
    note = group.note
    date = group.date
    url = group.sourceUrl.flatMap(URL.init(string:))
    values = group.cities.additionalProperties
  }

  /// Every governorate has a figure: a governorate dataset. Otherwise the
  /// figures are cities' (no Rural Damascus, Aleppo city ≠ governorate).
  var isGovernorateLevel: Bool {
    Set(values.keys.compactMap { GovernorateFacts.matching($0)?.id }).count >= GovernorateFacts.all.count
  }

  var label: String {
    let year = date.map { String($0.prefix(4)) }
    return [note.map { Self.arabicNotes[$0] ?? $0 }, year].compactMap(\.self).joined(separator: " · ")
  }

  /// The datasets' notes, which the atlas publishes in English.
  private static let arabicNotes = [
    "City population estimates": "تقديرات سكان المدن",
    "City proper population": "سكان المدن ضمن حدودها",
    "Governorate populations": "سكان المحافظات",
    "Population within 15km radius": "السكان ضمن دائرة 15 كم",
    "WHO data for 2024 projections": "توقعات منظمة الصحة العالمية لعام 2024",
    "OCHA UNHCR": "مكتب تنسيق الشؤون الإنسانية والمفوضية",
    "UNHCR": "مفوضية اللاجئين",
    "UNHCR Refugee Returnees from abroad": "مفوضية اللاجئين: العائدون من الخارج"
  ]
}

struct AtlasValue: Equatable, Identifiable {
  let facts: GovernorateFacts
  let value: Double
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

        if store.sources.count > 1 {
          Section("مصدر البيانات") {
            Picker("المصدر", selection: Binding(get: { store.source?.id }, set: { store.populationSource = $0 })) {
              ForEach(store.sources) { source in
                Text(source.label).tag(Optional(source.id))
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
            // A city's figure is not its governorate's: no link to the governorate page.
            if item.isCity {
              AtlasRow(item: item, layer: layer)
            } else {
              RouteLink(state: .governorate(GovernorateDetailFeature.State(id: item.facts.id, name: item.facts.nameAr))) {
                AtlasRow(item: item, layer: layer)
              }
            }
          }
        } header: {
          Text(values.first?.isCity == true ? "\(layer.label) · المدن الرئيسية" : layer.label)
        } footer: {
          AtlasFooter(layer: layer, source: store.source)
        }

        if layer == .rainfall, let first = values.first {
          Section("الهطول في \(first.facts.nameAr) عبر السنين") {
            Chart(store.state.rainfall(first.facts.pcode), id: \.year) { year in
              BarMark(x: .value("العام", String(year.year)), y: .value("الهطول", year.rainfall))
                .foregroundStyle(.cyan.gradient)
            }
            .frame(height: 160)
            .padding(.vertical, 6)
          }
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
  let source: AtlasSource?
  @Environment(\.openURL) private var openURL

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      switch layer {
      case .rainfall:
        Text("مجموع الهطول السنوي لآخر عام متاح.")
      case .climate:
        Text("الحرارة الآن في مراكز المحافظات، من Open-Meteo وNASA POWER.")
      default:
        if let source {
          Text(source.label)
          if let url = source.url {
            Button("المصدر") { openURL(url) }.font(.footnote)
          }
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
