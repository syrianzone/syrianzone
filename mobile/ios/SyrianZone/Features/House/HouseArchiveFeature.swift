import Charts
import ComposableArchitecture
import SwiftUI

/// The transitional assembly's historical lists (`Pages/House/HouseClient.tsx`):
/// the electoral bodies, the candidates, the winners and the presidential
/// third, read from the Google sheet the website reads.
@Reducer
struct HouseArchiveFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.houseArchiveClient) private var client
  @Dependency(\.date.now) private var now

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var mode: HouseArchiveMode = .voters
    var province = HouseArchive.defaultProvince
    var table = HouseArchiveTable()
    /// The table's rows in the chosen order, and those of them that match
    /// the search and the filters. A sheet can hold thousands of rows, so
    /// both are made off the main actor (`arrange`).
    var rows: [HouseArchiveRow] = []
    var shown: [HouseArchiveRow] = []
    /// The table or the order changed, and `rows` is not sorted for it yet.
    var sortPending = false
    var loading: LoadingState = .idle
    var query = ""
    var filters = HouseArchive.Filters()
    var sortColumn = "Name"
    var ascending = true

    var cacheKey: String {
      mode == .voters ? "house/archive/voters/\(province)" : "house/archive/\(mode.rawValue)"
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case retryTapped
    case loaded(HouseArchiveTable)
    case arranged(rows: [HouseArchiveRow], shown: [HouseArchiveRow])
    case failed
    case modeSelected(HouseArchiveMode)
    case provinceSelected(String)
    case resetTapped
  }

  private enum CancelID {
    case load
    case arrange
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding(\.sortColumn), .binding(\.ascending):
        return arrange(&state, sort: true)

      case .binding:
        return arrange(&state)

      case .task:
        guard state.rows.isEmpty, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let table):
        state.table = table
        return arrange(&state, sort: true)

      case .arranged(let rows, let shown):
        state.loading = .idle
        state.rows = rows
        state.shown = shown
        state.sortPending = false
        return .none

      case .failed:
        state.loading = .failed
        return .none

      case .modeSelected(let mode):
        guard mode != state.mode else { return .none }
        state.mode = mode
        // The website keeps these across lists, where they hide every row.
        state.filters.appeal = nil
        state.filters.result = nil
        state.filters.district = nil
        return reload(&state)

      case .provinceSelected(let province):
        guard province != state.province else { return .none }
        state.province = province
        return reload(&state)

      case .resetTapped:
        state.query = ""
        state.filters = HouseArchive.Filters()
        guard state.mode == .voters, state.province != HouseArchive.defaultProvince else { return arrange(&state) }
        state.province = HouseArchive.defaultProvince
        return reload(&state)
      }
    }
  }

  /// Another list: its rows, never the last list's, while it loads.
  private func reload(_ state: inout State) -> Effect<Action> {
    state.table = HouseArchiveTable()
    state.rows = []
    state.shown = []
    return .merge(.cancel(id: CancelID.arrange), load(&state))
  }

  /// Sorts the table when its order is not made yet, then searches and
  /// filters it, off the main actor. A newer call cancels an older one, and
  /// a sort still pending is made by the newer call.
  private func arrange(_ state: inout State, sort: Bool = false) -> Effect<Action> {
    state.sortPending = state.sortPending || sort
    let order = state.sortPending ? (column: state.sortColumn, ascending: state.ascending) : nil
    let (table, rows, mode, query, filters) = (state.table.rows, state.rows, state.mode, state.query, state.filters)
    return .run { send in
      let sorted = order.map { HouseArchive.sorted(table, by: $0.column, ascending: $0.ascending) } ?? rows
      await send(.arranged(rows: sorted, shown: HouseArchive.matching(sorted, mode: mode, query: query, filters: filters)))
    }
    .cancellable(id: CancelID.arrange, cancelInFlight: true)
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    let url = HouseArchive.url(state.mode, province: state.province)
    let year = SyriaCalendar.year(now)
    return Effect<Action>.cached(state.cacheKey, policy: .weekly, force: force) { [client] in
      guard let url else { throw URLError(.badURL) }
      let table = try await HouseArchive.parse(client.sheet(url), year: year)
      // An empty answer is the sheet failing. It must not replace a saved copy.
      guard !table.rows.isEmpty else { throw URLError(.zeroByteResource) }
      return table
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
    .cancellable(id: CancelID.load, cancelInFlight: true)
  }
}

/// Reads a tab of the archive's sheet as CSV, as the website's page does.
@DependencyClient
struct HouseArchiveClient: Sendable {
  var sheet: @Sendable (_ url: URL) async throws -> String
}

extension DependencyValues {
  var houseArchiveClient: HouseArchiveClient {
    get { self[HouseArchiveClient.self] }
    set { self[HouseArchiveClient.self] = newValue }
  }
}

extension HouseArchiveClient: DependencyKey {
  static let liveValue = HouseArchiveClient(
    sheet: { url in
      let (data, response) = try await URLSession.shared.data(for: URLRequest(url: url, timeoutInterval: 10))
      guard (response as? HTTPURLResponse)?.statusCode == 200, let text = String(bytes: data, encoding: .utf8) else {
        throw URLError(.badServerResponse)
      }
      return text
    }
  )
}

// MARK: - View

struct HouseArchiveView: View {
  @Bindable var store: StoreOf<HouseArchiveFeature>

  var body: some View {
    let shown = store.shown
    let columns = HouseArchive.columns(store.table, shown: shown)
    LoadingContainer(state: store.loading, isEmpty: store.rows.isEmpty) {
      store.send(.retryTapped)
    } content: {
      List {
        Section {
          Text(store.mode.summary).font(.subheadline)
          VStack(alignment: .leading, spacing: 4) {
            Text("هذه مبادرة فردية غير حكومية. البيانات مجمعة من موقع اللجنة العليا للانتخابات.")
              .foregroundStyle(.orange)
            Link("hcepa.gov.sy", destination: URL(string: "https://hcepa.gov.sy")!)
              .bold()
              .environment(\.layoutDirection, .leftToRight)
          }
          .font(.footnote)
        }
        filters
        if store.mode.hasStatistics {
          Section {
            HouseArchiveStats(stats: HouseArchive.stats(shown), showsAppeals: store.mode == .voters, womenOnly: store.filters.sex == "أنثى")
          }
        }
        let names = HouseArchive.newNames(store.table, shown: shown, mode: store.mode)
        if !names.isEmpty {
          Section {
            DisclosureGroup {
              ForEach(names.indices, id: \.self) { Text(names[$0]) }
            } label: {
              VStack(alignment: .leading, spacing: 2) {
                Label("أسماء جديدة (\(names.count))", systemImage: "sparkles")
                Text("وردت في القوائم النهائية ولكنها لم تظهر في القوائم الأولية").font(.caption).foregroundStyle(.secondary)
              }
            }
          }
        }
        Section {
          if shown.isEmpty {
            ContentUnavailableView {
              Label("لا توجد نتائج", systemImage: "magnifyingglass")
            } description: {
              Text("لا توجد بيانات مطابقة لبحثك أو خيارات التصفية")
            } actions: {
              Button("إعادة ضبط التصفية") { store.send(.resetTapped) }
                .buttonStyle(.bordered)
            }
          }
          ForEach(shown) { row in
            HouseArchiveRowView(row: row, columns: columns)
          }
        } header: {
          Text("القائمة الرئيسية: \(shown.count) سجل")
        }
      }
      .searchable(text: $store.query, prompt: "ابحث بالاسم أو المكان")
      .refreshable { await store.send(.retryTapped).finish() }
    }
    .safeAreaInset(edge: .top, spacing: 0) { lists }
    .navigationTitle("البيانات التاريخية")
    .navigationBarTitleDisplayMode(.inline)
    .freshness(store.cacheKey)
    .toolbar {
      Menu {
        Picker("ترتيب حسب", selection: $store.sortColumn) {
          ForEach(columns, id: \.self) { Text(Self.label($0)).tag($0) }
        }
        Picker("الاتجاه", selection: $store.ascending) {
          Text("تصاعدي").tag(true)
          Text("تنازلي").tag(false)
        }
      } label: {
        Label("ترتيب", systemImage: "arrow.up.arrow.down")
      }
    }
    .task { await store.send(.task).finish() }
  }

  /// The four lists, and the voters' governorate.
  private var lists: some View {
    VStack(spacing: 4) {
      ScrollView(.horizontal, showsIndicators: false) {
        HStack(spacing: 8) {
          ForEach(HouseArchiveMode.allCases, id: \.self) { mode in
            CategoryChip(title: mode.title, selected: store.mode == mode) {
              store.send(.modeSelected(mode))
            }
          }
        }
        .padding(.vertical, 4)
      }
      .contentMargins(.horizontal, 16, for: .scrollContent)
      if store.mode == .voters {
        HStack {
          Text("المحافظة").font(.subheadline).foregroundStyle(.secondary)
          Spacer()
          Picker("المحافظة", selection: Binding(get: { store.province }, set: { store.send(.provinceSelected($0)) })) {
            ForEach(HouseArchive.provinces, id: \.self) { Text($0.label).tag($0.key) }
          }
          .pickerStyle(.menu)
        }
        .padding(.horizontal, 16)
      }
    }
    .padding(.vertical, 4)
    .background(.bar)
    .sensoryFeedback(.selection, trigger: store.mode)
  }

  private var filters: some View {
    Section("التصفية") {
      Picker("الجنس", selection: $store.filters.sex) {
        Text("الكل").tag(String?.none)
        Text("ذكر").tag(Optional("ذكر"))
        Text("أنثى").tag(Optional("أنثى"))
      }
      Picker("العمر", selection: $store.filters.age) {
        Text("الكل").tag(String?.none)
        ForEach(HouseArchive.ageGroups, id: \.self) { Text($0.label).tag(Optional($0.value)) }
      }
      switch store.mode {
      case .voters:
        Picker("حالة الطعن", selection: $store.filters.appeal) {
          Text("الكل").tag(String?.none)
          Text("مطعون").tag(Optional("appealed"))
          Text("سليم").tag(Optional("notAppealed"))
        }
      case .candidates:
        Picker("النتيجة", selection: $store.filters.result) {
          Text("الكل").tag(String?.none)
          Text("فائز").tag(Optional("winner"))
          Text("غير فائز").tag(Optional("notWinner"))
        }
      case .winners:
        Picker("الدائرة الانتخابية", selection: $store.filters.district) {
          Text("الكل").tag(String?.none)
          ForEach(HouseArchive.districts(store.table.rows), id: \.self) { Text($0).tag(Optional($0)) }
        }
      case .presidential:
        EmptyView()
      }
      Button("إعادة ضبط التصفية", systemImage: "arrow.counterclockwise") { store.send(.resetTapped) }
    }
  }

  /// The sheet's English headers in Arabic. Other headers are Arabic already.
  static func label(_ column: String) -> String {
    [
      "Name": "الاسم",
      "BirthYear": "سنة الميلاد",
      "Age 2025": "العمر (2025)",
      "Age": "العمر",
      "Sex": "الجنس",
      "Place": "المكان",
      HouseArchive.districtColumn: "الدائرة الانتخابية"
    ][column] ?? column
  }
}

/// A record: its name, whether it was appealed or won, then every other
/// column the list shows.
private struct HouseArchiveRowView: View {
  let row: HouseArchiveRow
  let columns: [String]

  var body: some View {
    let details = columns.filter { !["Name", "الاسم", "name"].contains($0) }
      .compactMap { column in row.cells[column].nonEmpty.map { "\(HouseArchiveView.label(column)): \($0)" } }
    VStack(alignment: .leading, spacing: 4) {
      HStack(alignment: .firstTextBaseline) {
        Text(row.name.isEmpty ? "سجل دون اسم" : row.name).font(.body.weight(.medium)).lineLimit(2)
        Spacer(minLength: 8)
        if row.isAppealed {
          Pill(text: "مطعون", color: .red)
        }
        if row.isWinner {
          Pill(text: "فائز", color: .green)
        }
      }
      Text(details.joined(separator: " · ")).font(.caption).foregroundStyle(.secondary)
    }
    .padding(.vertical, 2)
    .accessibilityElement(children: .combine)
  }
}

/// The totals, the share of men and women, and the age groups of the shown rows.
private struct HouseArchiveStats: View {
  let stats: HouseArchive.Stats
  let showsAppeals: Bool
  /// The website draws the bars in the women's colour when only women show.
  let womenOnly: Bool

  private static let men = Color(hex: "#556A4E") ?? .green
  private static let women = Color(hex: "#A73F46") ?? .red
  private static let bars = ["<30", "30-39", "40-49", "50-59", "60+"]

  var body: some View {
    VStack(spacing: 16) {
      HStack(alignment: .top) {
        tile("الإجمالي", stats.total, share: nil)
        tile("ذكور", stats.male, share: HouseRoster.percent(stats.male, of: stats.total))
        tile("إناث", stats.female, share: HouseRoster.percent(stats.female, of: stats.total))
        if showsAppeals {
          tile("مطعونين", stats.appealed, share: HouseRoster.percent(stats.appealed, of: stats.total))
        }
      }
      HStack(spacing: 16) {
        Chart {
          SectorMark(angle: .value("العدد", stats.male), innerRadius: .ratio(0.6), angularInset: 1).foregroundStyle(Self.men)
          SectorMark(angle: .value("العدد", stats.female), innerRadius: .ratio(0.6), angularInset: 1).foregroundStyle(Self.women)
        }
        .frame(width: 96, height: 96)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("توزيع الجنس")
        .accessibilityValue("ذكور \(stats.male)، إناث \(stats.female)")

        Chart {
          ForEach(Self.bars.indices, id: \.self) { index in
            BarMark(x: .value("الفئة", Self.bars[index]), y: .value("العدد", stats.ages[index]))
              .foregroundStyle(womenOnly ? Self.women : Self.men)
          }
        }
        .frame(height: 120)
        .environment(\.layoutDirection, .leftToRight)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("توزيع الأعمار")
        .accessibilityValue(Self.bars.indices.map { "\(Self.bars[$0]): \(stats.ages[$0])" }.joined(separator: "، "))
      }
    }
    .padding(.vertical, 4)
  }

  private func tile(_ title: String, _ value: Int, share: String?) -> some View {
    VStack(spacing: 2) {
      // A number shrinks before it splits across lines at large text sizes.
      Text(title).font(.caption).foregroundStyle(.secondary)
        .lineLimit(1)
        .minimumScaleFactor(0.7)
      Text("\(value)").font(.system(.title3, design: .rounded).bold().monospacedDigit())
        .lineLimit(1)
        .minimumScaleFactor(0.5)
      if let share {
        Text("\(share)%").font(.caption2.monospacedDigit()).foregroundStyle(.secondary)
      }
    }
    .frame(maxWidth: .infinity)
    .accessibilityElement(children: .combine)
  }
}
