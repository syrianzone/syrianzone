import ComposableArchitecture
import SwiftUI

/// الحياة البرية — Syria's mammals, birds and reptiles, with their global
/// Red List category and their standing in Syria.
@Reducer
struct WildlifeFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var index: WildlifeIndex?
    var loading: LoadingState = .idle
    var query = ""

    /// The species matching the search, grouped in the guide's order.
    var sections: [SpeciesGroup] {
      let matching = (index?.species ?? []).filter { species in
        species.nameAr.matches(query)
          || species.nameEn.matches(query)
          || species.scientific.matches(query)
          || species.altNamesAr.contains { $0.matches(query) }
      }
      let grouped = Dictionary(grouping: matching, by: \.group)
      return grouped.keys
        .sorted { WildlifeLabels.groupOrder($0) < WildlifeLabels.groupOrder($1) }
        .map { SpeciesGroup(group: $0, species: grouped[$0] ?? []) }
    }
  }

  struct SpeciesGroup: Identifiable {
    let group: String
    let species: [Species]
    var id: String {
      group
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case retryTapped
    case loaded(WildlifeIndex)
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding:
        return .none

      case .task:
        guard state.index == nil, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let index):
        state.loading = .idle
        state.index = index
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("wildlife", policy: .daily, force: force) { [apiClient] in
      try await apiClient.wildlife()
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

struct WildlifeView: View {
  @Bindable var store: StoreOf<WildlifeFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.index == nil) {
      store.send(.retryTapped)
    } content: {
      List {
        if let stats = store.index?.stats, store.query.isEmpty {
          Section { WildlifeStatsView(stats: stats) }
        }
        ForEach(store.sections) { section in
          Section(WildlifeLabels.group(section.group)) {
            ForEach(section.species, id: \.slug) { species in
              RouteLink(state: Route.State.species(SpeciesDetailFeature.State(slug: species.slug, name: species.nameAr))) {
                SpeciesRow(
                  nameAr: species.nameAr,
                  scientific: species.scientific,
                  category: species.iucn.category,
                  commonsFile: species.image.commonsFile
                )
              }
            }
          }
        }
        if let sources = store.index?.sources, !sources.isEmpty, store.query.isEmpty {
          Section("المراجع الرئيسية") {
            ForEach(sources, id: \.url) { source in
              SourceLink(title: source.title, url: source.url)
            }
          }
        }
      }
      .overlay {
        if store.sections.isEmpty {
          ContentUnavailableView.search(text: store.query)
        }
      }
      .searchable(text: $store.query, prompt: "ابحث بالاسم العربي أو الإنجليزي أو العلمي")
      .refreshable { await store.send(.retryTapped).finish() }
    }
    .navigationTitle("الحياة البرية")
    .freshness("wildlife")
    .task { await store.send(.task).finish() }
  }
}

private struct WildlifeStatsView: View {
  let stats: WildlifeIndex.StatsPayload

  var body: some View {
    HStack {
      stat("الأنواع في الدليل", stats.total, .primary)
      stat("مهددة عالمياً", stats.threatened, .red)
      stat("المصادر", stats.sources, .blue)
    }
  }

  private func stat(_ title: String, _ value: Int, _ color: Color) -> some View {
    VStack(spacing: 2) {
      Text("\(value)").font(.title3.bold()).foregroundStyle(color)
      Text(title).font(.caption2).foregroundStyle(.secondary)
    }
    .frame(maxWidth: .infinity)
    .accessibilityElement(children: .combine)
  }
}

// MARK: - Shared within the Wildlife folder

/// A species row: thumbnail, Arabic and scientific names, and the IUCN pill.
/// Used by the list and by the detail's related species.
struct SpeciesRow: View {
  let nameAr: String
  let scientific: String
  let category: String
  let commonsFile: String

  var body: some View {
    HStack(spacing: 12) {
      RemoteImage(url: WildlifeImage.url(commonsFile, width: 160), size: 56, systemImage: "pawprint")
      VStack(alignment: .leading, spacing: 4) {
        Text(nameAr).font(.body.weight(.medium))
        Text(scientific).font(.subheadline).italic().foregroundStyle(.secondary)
        IucnPill(category: category)
      }
    }
    .padding(.vertical, 2)
    .accessibilityElement(children: .combine)
  }
}

/// The global Red List category as a coloured pill.
struct IucnPill: View {
  let category: String

  var body: some View {
    Pill(text: WildlifeLabels.iucn(category), color: WildlifeLabels.iucnColor(category))
      .accessibilityLabel("التصنيف العالمي: \(WildlifeLabels.iucn(category))")
  }
}

/// A cited source as a tappable link.
struct SourceLink: View {
  var number: Int?
  let title: String
  let url: String

  var body: some View {
    let label = HStack(alignment: .firstTextBaseline, spacing: 6) {
      if let number {
        Text("\(number).").font(.caption.monospacedDigit()).foregroundStyle(.secondary)
      }
      Text(title).font(.footnote).multilineTextAlignment(.leading)
    }
    if let url = URL(string: url) {
      Link(destination: url) { label }
    } else {
      label
    }
  }
}

/// Small Wikimedia Commons renditions; the original file is never loaded.
enum WildlifeImage {
  /// What `encodeURIComponent` leaves alone, ASCII only.
  private static let allowed = CharacterSet(
    charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.!~*'()"
  )

  static func url(_ commonsFile: String, width: Int) -> URL? {
    guard let file = commonsFile.addingPercentEncoding(withAllowedCharacters: allowed), !file.isEmpty else {
      return nil
    }
    return URL(string: "https://commons.wikimedia.org/wiki/Special:FilePath/\(file)?width=\(width)")
  }
}

/// How the guide names its groups, categories, statuses and places in Arabic.
enum WildlifeLabels {
  private static let groups = ["mammal", "bird", "reptile", "amphibian", "fish", "invertebrate"]

  static func groupOrder(_ group: String) -> Int {
    groups.firstIndex(of: group) ?? groups.count
  }

  static func group(_ group: String) -> String {
    switch group {
    case "mammal": "الثدييات"
    case "bird": "الطيور"
    case "reptile": "الزواحف"
    case "amphibian": "البرمائيات"
    case "fish": "الأسماك"
    case "invertebrate": "اللافقاريات"
    default: group
    }
  }

  static func iucn(_ category: String) -> String {
    switch category {
    case "EX": "منقرض"
    case "EW": "منقرض في البرية"
    case "CR": "مهدد بشدة"
    case "EN": "مهدد بالانقراض"
    case "VU": "معرّض للخطر"
    case "NT": "قريب من التهديد"
    case "LC": "غير مهدد"
    case "DD": "بيانات ناقصة"
    case "NE": "غير مقيَّم"
    default: category
    }
  }

  static func iucnColor(_ category: String) -> Color {
    switch category {
    case "EX", "EW": .primary
    case "CR": .red
    case "EN": .orange
    case "VU": .yellow
    case "NT": .teal
    case "LC": .green
    default: .gray
    }
  }

  static func syriaStatus(_ status: String) -> String {
    switch status {
    case "resident": "مقيم"
    case "breeding-visitor": "زائر للتكاثر"
    case "passage-migrant": "عابر في الهجرة"
    case "winter-visitor": "زائر شتوي"
    case "uncertain": "وجوده غير مؤكد"
    case "possibly-extinct": "يُرجَّح انقراضه في سوريا"
    case "extinct-in-syria": "منقرض في سوريا"
    default: status
    }
  }

  static func habitat(_ habitat: String) -> String {
    switch habitat {
    case "steppe": "البادية والسهوب"
    case "mountains": "الجبال والغابات"
    case "farmland": "الأراضي الزراعية"
    case "wetlands": "الأنهار والأراضي الرطبة"
    case "coast": "الساحل والبحر"
    default: habitat
    }
  }

  static func governorate(_ id: String) -> String {
    switch id {
    case "damascus": "دمشق"
    case "rural-damascus": "ريف دمشق"
    case "aleppo": "حلب"
    case "homs": "حمص"
    case "hama": "حماة"
    case "latakia": "اللاذقية"
    case "tartus": "طرطوس"
    case "deir-ez-zor": "دير الزور"
    case "idlib": "إدلب"
    case "daraa": "درعا"
    case "quneitra": "القنيطرة"
    case "sweida": "السويداء"
    case "hasakah": "الحسكة"
    case "raqqa": "الرقة"
    default: id
    }
  }
}
