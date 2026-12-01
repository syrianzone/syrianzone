import ComposableArchitecture
import SwiftUI

/// السير الذاتية للمسؤولين — officials appointed since 8 December 2024, their
/// posts and CVs (the web's /govtcvs). Filtering and sorting follow the web's
/// `Pages/GovtCvs/_lib/filters.ts`.
@Reducer
struct CVsFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  enum Sort: String, CaseIterable, Identifiable, Sendable {
    case standard, newest, tenures, alpha
    var id: String {
      rawValue
    }

    var label: String {
      switch self {
      case .standard: "الافتراضي"
      case .newest: "الأحدث تعييناً"
      case .tenures: "الأكثر مناصب"
      case .alpha: "أبجدياً"
      }
    }
  }

  @ObservableState
  struct State: Equatable {
    var directory: CVDirectory?
    var loading: LoadingState = .idle
    var query = ""
    var status: String?
    var tier: String?
    var phase: String?
    var completeness: String?
    var institution: String?
    var sort: Sort = .standard

    var hasFilters: Bool {
      status != nil || tier != nil || phase != nil || completeness != nil || institution != nil
    }

    var officials: [CVOfficial] {
      guard let directory else { return [] }
      let matching = directory.officials.filter { official in
        if let status {
          // The scoreboard's "out of office" tile counts the deceased too.
          let statuses = status == "out_of_office" ? ["out_of_office", "deceased"] : [status]
          guard statuses.contains(official.officeStatus) else { return false }
        }
        if let tier, official.highestTier != tier, official.tier != tier {
          return false
        }
        if let institution, official.institutionID != institution {
          return false
        }
        if let phase, official.phase != phase {
          return false
        }
        if let completeness, official.cvCompleteness != completeness {
          return false
        }
        return official.searchText.matches(query)
      }
      switch sort {
      case .standard: return matching
      case .newest: return matching.sorted { ($0.startedAt ?? "") > ($1.startedAt ?? "") }
      case .tenures: return matching.sorted { $0.tenuresCount > $1.tenuresCount }
      case .alpha: return matching.sorted { $0.name.compare($1.name, locale: Locale(identifier: "ar")) == .orderedAscending }
      }
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case retryTapped
    case loaded(CVDirectory)
    case failed
    case clearFiltersTapped
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding:
        return .none

      case .task:
        guard state.directory == nil, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let directory):
        state.loading = .idle
        state.directory = directory
        return .none

      case .failed:
        state.loading = .failed
        return .none

      case .clearFiltersTapped:
        state.status = nil
        state.tier = nil
        state.phase = nil
        state.completeness = nil
        state.institution = nil
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("govtcvs", policy: .daily, force: force) { [apiClient] in
      try await apiClient.officials()
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

struct CVsView: View {
  @Bindable var store: StoreOf<CVsFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.directory == nil) {
      store.send(.retryTapped)
    } content: {
      if let directory = store.directory {
        List {
          Section {
            Scoreboard(directory: directory, status: $store.status, completeness: $store.completeness)
          } footer: {
            Text("المسؤولون المعيّنون منذ 8 كانون الأول 2024، مع مصادر موثّقة لكل منصب.")
          }

          if store.query.isEmpty, !store.hasFilters {
            Section {
              RouteLink(state: .cvMovements(CVMovementsFeature.State())) {
                Label("تحركات المسؤولين: التعيينات والانتقالات والمغادرات", systemImage: "arrow.left.arrow.right.circle")
              }
            }
          }

          if store.hasFilters {
            Section {
              Button("إزالة عوامل التصفية", systemImage: "xmark.circle") { store.send(.clearFiltersTapped) }
            }
          }

          Section {
            ForEach(store.officials) { official in
              RouteLink(state: Route.State.cv(CVDetailFeature.State(slug: official.slug, name: official.name))) {
                OfficialRow(official: official, directory: directory)
              }
            }
          } header: {
            Text("\(store.officials.count) مسؤولاً")
          }
        }
        .overlay {
          if store.officials.isEmpty {
            ContentUnavailableView.search(text: store.query)
          }
        }
        .toolbar {
          ToolbarItem(placement: .primaryAction) {
            FiltersMenu(store: store, directory: directory)
          }
        }
      }
    }
    .searchable(text: $store.query, placement: .navigationBarDrawer(displayMode: .always), prompt: "ابحث بالاسم أو المنصب أو الجهة")
    .refreshable { await store.send(.retryTapped).finish() }
    .navigationTitle("السير الذاتية للمسؤولين")
    .freshness("govtcvs")
    .task { await store.send(.task).finish() }
  }
}

/// The web's four headline counts; each one filters the list.
private struct Scoreboard: View {
  let directory: CVDirectory
  @Binding var status: String?
  @Binding var completeness: String?

  var body: some View {
    HStack(spacing: 8) {
      tile("المسؤولون", directory.total, .primary, selected: status == nil && completeness == nil) {
        status = nil
        completeness = nil
      }
      tile("على رأس عمله", directory.inOffice, .green, selected: status == "in_office") {
        status = status == "in_office" ? nil : "in_office"
      }
      tile("خارج المنصب", directory.outOfOffice, .secondary, selected: status == "out_of_office") {
        status = status == "out_of_office" ? nil : "out_of_office"
      }
      tile("سيرة كاملة", directory.fullCV, .blue, selected: completeness == "full_cv") {
        completeness = completeness == "full_cv" ? nil : "full_cv"
      }
    }
    .padding(.vertical, 4)
  }

  private func tile(_ title: String, _ value: Int, _ color: Color, selected: Bool, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      VStack(spacing: 2) {
        Text("\(value)").font(.title3.bold()).foregroundStyle(color)
        Text(title).font(.caption2).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.8)
      }
      .frame(maxWidth: .infinity)
      .padding(.vertical, 8)
      .background(selected ? Color.accentColor.opacity(0.12) : .clear, in: RoundedRectangle(cornerRadius: 10))
      .contentShape(.rect(cornerRadius: 10))
    }
    .buttonStyle(.plain)
    .hoverEffect(.highlight)
    .accessibilityAddTraits(selected ? .isSelected : [])
  }
}

private struct FiltersMenu: View {
  @Bindable var store: StoreOf<CVsFeature>
  let directory: CVDirectory

  var body: some View {
    Menu {
      Picker("الترتيب", selection: $store.sort) {
        ForEach(CVsFeature.Sort.allCases) { Text($0.label).tag($0) }
      }
      picker("الحالة", options: directory.officeStatuses, selection: $store.status)
      picker("المستوى", options: directory.tiers, selection: $store.tier)
      picker("المرحلة", options: directory.phases, selection: $store.phase)
      picker("اكتمال السيرة", options: directory.completeness, selection: $store.completeness)
      picker("الجهة", options: directory.institutions, selection: $store.institution)
    } label: {
      Label("تصفية", systemImage: store.hasFilters ? "line.3.horizontal.decrease.circle.fill" : "line.3.horizontal.decrease.circle")
    }
  }

  private func picker(_ title: String, options: [CVDirectory.Option], selection: Binding<String?>) -> some View {
    Menu(title) {
      Picker(title, selection: selection) {
        Text("الكل").tag(String?.none)
        ForEach(options) { Text($0.label).tag(Optional($0.key)) }
      }
    }
  }
}

private struct OfficialRow: View {
  let official: CVOfficial
  let directory: CVDirectory

  var body: some View {
    HStack(spacing: 12) {
      RemoteImage(url: official.portrait.flatMap(URL.init(string:)), size: 52, cornerRadius: 26, systemImage: "person.fill")
      VStack(alignment: .leading, spacing: 3) {
        Text([official.honorific, official.name].compactMap(\.self).joined(separator: " "))
          .font(.body.weight(.medium))
        if let role = official.role.nonEmpty {
          Text(role).font(.subheadline).foregroundStyle(.secondary).lineLimit(2)
        }
        HStack(spacing: 6) {
          if let status = directory.label(official.officeStatus, in: directory.officeStatuses) {
            Pill(text: status, color: CVStyle.color(forStatus: official.officeStatus))
          }
          if official.cvCompleteness == "full_cv" {
            Pill(text: "سيرة كاملة", color: .blue)
          }
        }
      }
    }
    .padding(.vertical, 2)
  }
}

enum CVStyle {
  static func color(forStatus status: String) -> Color {
    switch status {
    case "in_office": .green
    case "uncertain": .orange
    default: .gray
    }
  }
}
