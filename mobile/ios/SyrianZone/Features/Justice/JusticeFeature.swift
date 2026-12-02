import ComposableArchitecture
import NukeUI
import SwiftUI

/// العدالة الانتقالية — the former regime's people the Ministry of Interior
/// announced as detained (how many, by rank, and the best known of them) and
/// the regime's blacklist, each name marked when it's among the detained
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

// MARK: - Ranks

/// Where a rank sits, for the chart's colours: officers, then non-commissioned
/// officers, then the rank and file.
enum RankClass: String, CaseIterable {
  case officers = "ضباط"
  case nonCommissioned = "صف ضباط"
  case enlisted = "أفراد"

  init(_ rank: String) {
    switch rank {
    case "عماد", "لواء", "عميد", "عقيد", "مقدم", "رائد", "نقيب", "ملازم أول", "ملازم": self = .officers
    case "عنصر": self = .enlisted
    default: self = .nonCommissioned
    }
  }

  var color: Color {
    switch self {
    case .officers: .red
    case .nonCommissioned: .orange
    case .enlisted: .gray
    }
  }
}

// MARK: - View

struct JusticeView: View {
  @Bindable var store: StoreOf<JusticeFeature>
  /// Who the detail sheet shows: view state only, nothing to keep.
  @State private var person: JusticeFeature.Person?

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 18) {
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
}

// MARK: - Detainees

struct DetaineesTab: View {
  let store: StoreOf<JusticeFeature>
  let show: (JusticeFeature.Person) -> Void
  private let columns = [GridItem(.adaptive(minimum: 150), spacing: 12)]

  var body: some View {
    let data = store.data
    if store.query.isEmpty {
      SummaryCard(meta: data.meta)
      RankChart(ranks: data.ranks, rankedTotal: data.meta.rankedTotal)
    }

    VStack(alignment: .leading, spacing: 4) {
      Text("أبرز الموقوفين").font(.title3.bold())
      Text("\(store.individuals.count) من رموز النظام").font(.subheadline).foregroundStyle(.secondary)
    }
    .padding(.top, 4)

    if store.individuals.isEmpty {
      ContentUnavailableView.search(text: store.query)
    }
    LazyVGrid(columns: columns, spacing: 12) {
      ForEach(store.individuals, id: \.name) { person in
        Button {
          show(JusticeFeature.Person(
            name: person.name,
            role: person.role,
            photoURL: person.photoUrl.flatMap(URL.init(string:)),
            detained: true,
            group: nil
          ))
        } label: {
          PortraitCard(name: person.name, role: person.role, photoURL: person.photoUrl.flatMap(URL.init(string:)), detained: true)
        }
        .buttonStyle(.plain)
      }
    }
  }
}

/// The headline: how many were announced, how many by rank, as of when, and
/// from whom.
struct SummaryCard: View {
  let meta: Justice.MetaPayload
  @Environment(\.openURL) private var openURL

  var body: some View {
    let locale = Locale(identifier: "ar-u-nu-latn")
    VStack(alignment: .leading, spacing: 12) {
      Text("إجمالي الموقوفين").font(.subheadline.weight(.semibold)).foregroundStyle(.secondary)
      Text(meta.totalDetainees.formatted(.number.locale(locale)))
        .font(.system(size: 56, weight: .heavy, design: .rounded).monospacedDigit())
        .foregroundStyle(.red.gradient)
      Text("منهم \(meta.rankedTotal.formatted(.number.locale(locale))) من أصحاب الرتب العسكرية، أعلنت عنهم \(meta.source) ضمن حملة «المخطط يليق بك».")
        .font(.subheadline)
      HStack {
        if let date = SyriaCalendar.parseISODay(meta.asOf) {
          Label("محدّث حتى \(SyriaCalendar.label(date))", systemImage: "calendar")
        }
        Spacer()
        if let url = URL(string: meta.sourceUrl) {
          Button("@\(meta.sourceHandle)") { openURL(url) }
            .environment(\.layoutDirection, .leftToRight)
        }
      }
      .font(.caption)
      .foregroundStyle(.secondary)
    }
    .padding(18)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 22))
  }
}

/// The ranked detainees, highest rank first, coloured by class of rank.
struct RankChart: View {
  let ranks: [Justice.RanksPayloadPayload]
  let rankedTotal: Int

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Text("أصحاب الرتب العسكرية").font(.headline)
      HStack(spacing: 12) {
        ForEach(RankClass.allCases, id: \.self) { rankClass in
          let total = ranks.filter { RankClass($0.nameAr) == rankClass }.map(\.count).reduce(0, +)
          VStack(alignment: .leading, spacing: 2) {
            Text("\(total)").font(.headline.monospacedDigit()).foregroundStyle(rankClass.color)
            Text(rankClass.rawValue).font(.caption).foregroundStyle(.secondary)
          }
          .frame(maxWidth: .infinity, alignment: .leading)
        }
      }
      // Hand-drawn bars: in Arabic, Swift Charts squeezes horizontal bars
      // and lets the axis labels run into them.
      let largest = max(ranks.map(\.count).max() ?? 1, 1)
      VStack(spacing: 6) {
        ForEach(ranks, id: \.nameAr) { rank in
          HStack(spacing: 10) {
            Text(rank.nameAr)
              .font(.caption)
              .frame(width: 68, alignment: .leading)
            GeometryReader { proxy in
              Capsule()
                .fill(Color(.tertiarySystemFill))
                .overlay(alignment: .leading) {
                  Capsule()
                    .fill(RankClass(rank.nameAr).color.gradient)
                    .frame(width: max(proxy.size.width * Double(rank.count) / Double(largest), 4))
                }
            }
            .frame(height: 12)
            Text("\(rank.count)")
              .font(.caption.monospacedDigit())
              .foregroundStyle(.secondary)
              .frame(width: 40, alignment: .trailing)
          }
        }
      }
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(ranks.map { "\($0.nameAr) \($0.count)" }.joined(separator: "، "))
    }
    .padding(18)
    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 22))
  }
}
