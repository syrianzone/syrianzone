import ComposableArchitecture
import SwiftUI

/// العدالة الانتقالية: the former regime's people the Ministry of Interior
/// announced as detained (how many, by rank, and the best known of them) and
/// the regime's blacklist, each name marked when it is among the detained
/// (the web's /justice).
@Reducer
struct JusticeFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    /// Bundled, refreshed weekly from `/v1/justice`.
    var data: Justice = .bundled
    var tab: Tab = .detainees
    var query = ""
    var group: String?

    var individuals: [Justice.IndividualsPayloadPayload] {
      data.individuals.filter { JusticeRules.matches(name: $0.name, role: $0.role, query: query) }
    }

    var groups: [Justice.HierarchyPayload.GroupsPayloadPayload] {
      JusticeRules.groups(data.hierarchy.groups, chosen: group, query: query)
    }

    /// The head of the regime tops the list unless a group is chosen or the
    /// search leaves them out.
    var showsRoot: Bool {
      let root = data.hierarchy.root
      return group == nil && JusticeRules.matches(name: root.name, role: root.role, query: query)
    }

    var anyMarked: Bool {
      JusticeRules.anyMarked(root: data.hierarchy.root, groups: data.hierarchy.groups)
    }
  }

  enum Tab: Hashable, Sendable {
    case detainees
    case regimeList
  }

  /// One person, as the detail sheet shows them.
  struct Person: Equatable, Identifiable, Sendable {
    let name: String
    let role: String?
    let photoURL: URL?
    let detained: Bool
    let group: String?

    var id: String {
      name
    }
  }

  static let cacheKey = "justice"

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case loaded(Justice)
    case ignore
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding, .ignore:
        return .none

      case .task:
        return .cached(Self.cacheKey, policy: .weekly, fetch: apiClient.justice) { .loaded($0) } failed: { .ignore }

      case .loaded(let data):
        guard data.meta.totalDetainees > 0 else { return .none }
        state.data = data
        return .none
      }
    }
  }
}

extension Justice {
  /// The copy shipped in the app (`Resources/justice.json`, the API's shape).
  static let bundled: Justice = {
    guard
      let url = Bundle.main.url(forResource: "justice", withExtension: "json"),
      let data = try? Data(contentsOf: url),
      let decoded = try? JSONDecoder().decode(Justice.self, from: data)
    else {
      fatalError("Resources/justice.json is missing or no longer matches the API spec; run scripts/generate.sh.")
    }
    return decoded
  }()
}

// MARK: - View

struct JusticeView: View {
  @Bindable var store: StoreOf<JusticeFeature>
  /// Who the detail sheet shows: view state only, nothing to keep.
  @State private var person: JusticeFeature.Person?

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 16) {
        // The website's page header.
        VStack(alignment: .leading, spacing: 4) {
          Text("قائمة بأبرز مجرمي نظام الأسد الموقوفين لدى وزارة الداخلية السورية ضمن حملة \"المخطط يليق بك\".")
            .font(.subheadline)
            .foregroundStyle(.secondary)
          Text("محدّث حتى \(updated)")
            .font(.caption.monospacedDigit())
            .foregroundStyle(.secondary)
        }

        Picker("العرض", selection: $store.tab) {
          Text("الموقوفون").tag(JusticeFeature.Tab.detainees)
          Text("القائمة السوداء").tag(JusticeFeature.Tab.regimeList)
        }
        .pickerStyle(.segmented)

        switch store.tab {
        case .detainees:
          DetaineesTab(store: store) { person = $0 }
        case .regimeList:
          RegimeListTab(store: store) { person = $0 }
        }
      }
      .padding(.horizontal)
      .padding(.bottom, 24)
      .animation(.snappy, value: store.tab)
    }
    .background(Color(.systemGroupedBackground))
    .searchable(text: $store.query, prompt: "ابحث بالاسم أو المنصب")
    .navigationTitle("العدالة الانتقالية")
    .sheet(item: $person) { PersonSheet(person: $0) }
    .task { await store.send(.task).finish() }
  }

  /// The website's `formatGregorianSyrianShort(meta.asOf)`, which shows the
  /// raw text when it is not a day.
  private var updated: String {
    let asOf = store.data.meta.asOf
    return SyriaCalendar.parseISODay(asOf).map { SyriaCalendar.label($0) } ?? asOf
  }
}

// MARK: - Detainees

struct DetaineesTab: View {
  let store: StoreOf<JusticeFeature>
  let show: (JusticeFeature.Person) -> Void
  private let columns = [GridItem(.adaptive(minimum: 150), spacing: 12)]

  var body: some View {
    let data = store.data
    if !JusticeRules.isSearching(store.query) {
      StatsCard(meta: data.meta, ranks: data.ranks)
    }

    VStack(alignment: .leading, spacing: 4) {
      Text("أبرز الموقوفين").font(.title3.bold())
      Text("\(JusticeRules.count(data.individuals.count)) من رموز النظام").font(.subheadline).foregroundStyle(.secondary)
    }
    .padding(.top, 4)

    if store.individuals.isEmpty {
      ContentUnavailableView.search(text: store.query)
    }
    LazyVGrid(columns: columns, spacing: 12) {
      ForEach(store.individuals, id: \.name) { person in
        let photoURL = person.photoUrl.flatMap(URL.init(string:))
        Button {
          show(JusticeFeature.Person(name: person.name, role: person.role, photoURL: photoURL, detained: true, group: nil))
        } label: {
          PortraitCard(name: person.name, role: person.role, photoURL: photoURL)
        }
        .buttonStyle(.plain)
      }
    }
  }
}

/// The website's stats card: how many were announced, how many of them hold
/// a military rank, and the count for each rank.
struct StatsCard: View {
  let meta: Justice.MetaPayload
  let ranks: [Justice.RanksPayloadPayload]
  /// Grows with the text, so large sizes get fewer, wider tiles.
  @ScaledMetric(relativeTo: .title2) private var tileWidth = 88.0

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      VStack(alignment: .leading, spacing: 4) {
        Text("إجمالي الموقوفين").font(.headline)
        Text("منهم \(JusticeRules.count(meta.rankedTotal)) من أصحاب الرتب العسكرية")
          .font(.subheadline)
          .foregroundStyle(.secondary)
      }
      Text(JusticeRules.count(meta.totalDetainees))
        .font(.system(size: 56, weight: .heavy, design: .rounded).monospacedDigit())
        .foregroundStyle(.tint)

      Text("أصحاب الرتب العسكرية من الموقوفين")
        .font(.subheadline.weight(.semibold))
        .foregroundStyle(.secondary)
      LazyVGrid(columns: [GridItem(.adaptive(minimum: tileWidth), spacing: 8)], spacing: 8) {
        ForEach(ranks, id: \.nameAr) { rank in
          VStack(spacing: 4) {
            // Never broken in two: "1,438" on two lines reads as two numbers.
            Text(JusticeRules.count(rank.count))
              .font(.title2.weight(.heavy).monospacedDigit())
              .lineLimit(1)
              .minimumScaleFactor(0.5)
            // Whole: "ملازم أول" cut to "ملازم…" reads as the next tile.
            Text(rank.nameAr)
              .font(.caption)
              .foregroundStyle(.secondary)
              .multilineTextAlignment(.center)
              .fixedSize(horizontal: false, vertical: true)
          }
          .frame(maxWidth: .infinity)
          .padding(.horizontal, 4)
          .padding(.vertical, 12)
          .background(Color(.tertiarySystemFill), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
          .accessibilityElement(children: .combine)
        }
      }
    }
    .padding(20)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
  }
}
