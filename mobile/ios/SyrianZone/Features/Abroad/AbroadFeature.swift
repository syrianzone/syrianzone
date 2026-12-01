import ComposableArchitecture
import SwiftUI

/// السوريون في الخارج — the host countries the directory covers, each with
/// its Syrian missions and the bodies that help Syrians there, plus the
/// sources that apply wherever a Syrian lives (the web's /abroad).
@Reducer
struct AbroadFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var countries: [AbroadCountry] = []
    var loading: LoadingState = .idle
    var query = ""

    var matching: [AbroadCountry] {
      countries.filter { $0.nameAr.matches(query) || $0.nameEn.matches(query) || $0.slug.matches(query) }
    }
  }

  static let cacheKey = "abroad/countries"

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case refresh
    case loaded([AbroadCountry])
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
        guard state.countries.isEmpty, state.loading != .loading else { return .none }
        return load(&state, force: false)

      case .refresh:
        return load(&state, force: true)

      case .loaded(let countries):
        state.loading = .idle
        state.countries = countries
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool) -> Effect<Action> {
    state.loading = .loading
    return .cached(Self.cacheKey, policy: .daily, force: force, fetch: apiClient.abroadCountries) { .loaded($0) } failed: { .failed }
  }
}

// MARK: - Vocabulary

/// The directory's labels (`resources/data/abroad-vocabulary.json`), bundled.
struct AbroadVocabulary: Decodable, Sendable {
  struct Kind: Decodable, Sendable {
    let key: String
    let labelAr: String
    let badgeAr: String
  }

  struct Label: Decodable, Sendable {
    let key: String
    let labelAr: String
  }

  let kinds: [Kind]
  let topics: [Label]
  let languages: [Label]

  static let shared: AbroadVocabulary = Bundled.load("abroad-vocabulary")

  func kindLabel(_ key: String) -> String {
    kinds.first { $0.key == key }?.labelAr ?? key
  }

  func topicLabel(_ key: String) -> String {
    topics.first { $0.key == key }?.labelAr ?? key
  }

  func languageLabel(_ key: String) -> String {
    languages.first { $0.key == key }?.labelAr ?? key
  }

  /// Kinds in the order a country page lists them.
  func order(_ key: String) -> Int {
    kinds.firstIndex { $0.key == key } ?? kinds.count
  }
}

extension String {
  /// `tr` → 🇹🇷.
  var flagEmoji: String {
    uppercased().unicodeScalars.compactMap { Unicode.Scalar(127_397 + $0.value) }.map(String.init).joined()
  }
}

// MARK: - View

struct AbroadView: View {
  @Bindable var store: StoreOf<AbroadFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.countries.isEmpty) {
      store.send(.refresh)
    } content: {
      List {
        if store.query.isEmpty {
          Section {
            RouteLink(state: .abroadCountry(AbroadCountryFeature.State(slug: AbroadCountryFeature.globalSlug, name: "لكل السوريين في الخارج"))) {
              Label {
                VStack(alignment: .leading, spacing: 2) {
                  Text("لكل السوريين في الخارج").font(.body.weight(.medium))
                  Text("مصادر تخدم السوريين أينما كانوا").font(.caption).foregroundStyle(.secondary)
                }
              } icon: {
                Image(systemName: "globe.europe.africa.fill").foregroundStyle(.tint)
              }
            }
          }
        }
        Section {
          ForEach(store.matching, id: \.slug) { country in
            RouteLink(state: .abroadCountry(AbroadCountryFeature.State(slug: country.slug, name: country.nameAr, iso2: country.iso2))) {
              AbroadCountryRow(country: country)
            }
          }
        } header: {
          Text("بلدان الإقامة")
        } footer: {
          Text("مصادر رسمية وموثّقة، مع تاريخ آخر مراجعة لكل منها.")
        }
      }
      .overlay {
        if store.matching.isEmpty, !store.query.isEmpty {
          ContentUnavailableView.search(text: store.query)
        }
      }
      .searchable(text: $store.query, prompt: "ابحث عن بلد")
      .refreshable { await store.send(.refresh).finish() }
    }
    .navigationTitle("السوريون في الخارج")
    .freshness(AbroadFeature.cacheKey)
    .task { await store.send(.task).finish() }
  }
}

private struct AbroadCountryRow: View {
  let country: AbroadCountry

  var body: some View {
    HStack(spacing: 12) {
      Text(country.iso2.flagEmoji)
        .font(.largeTitle)
        .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 2) {
        Text(country.nameAr).font(.body.weight(.medium))
        Text(detail).font(.caption).foregroundStyle(.secondary)
      }
    }
    .accessibilityElement(children: .combine)
  }

  private var detail: String {
    var parts: [String] = []
    if country.missionCount > 0 {
      parts.append(country.missionCount == 1 ? "بعثة سورية" : "\(country.missionCount) بعثات سورية")
    }
    parts.append("\(country.resourceCount) مصدراً")
    return parts.joined(separator: " · ")
  }
}
