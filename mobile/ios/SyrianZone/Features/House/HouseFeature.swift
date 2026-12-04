import ComposableArchitecture
import SwiftUI

/// مجلس الشعب 2026: the counts, the hemicycle and its breakdowns, and the
/// members with their search and filters (`Pages/House/Index.tsx`).
@Reducer
struct HouseFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var members: [HouseMember] = []
    var loading: LoadingState = .idle
    var query = ""
    /// How the hemicycle groups the seats.
    var dimension: HouseDimension = .selection
    /// At most one chosen value per kind. The legend and the filter menu set
    /// them, and they combine, as on the website.
    var filters: [HouseDimension: String] = [:]
    var status = "active"
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case retryTapped
    case loaded([HouseMember])
    case failed
    case filterChanged(HouseDimension, String?)
    case legendTapped(String)
    case clearTapped
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding:
        return .none

      case .task:
        guard state.members.isEmpty, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let members):
        state.loading = .idle
        state.members = members
        return .none

      case .failed:
        state.loading = .failed
        return .none

      case .filterChanged(let dimension, let value):
        state.filters[dimension] = value
        return .none

      case .legendTapped(let group):
        // A second tap on the chosen group clears it.
        state.filters[state.dimension] = state.filters[state.dimension] == group ? nil : group
        return .none

      case .clearTapped:
        state.query = ""
        state.filters = [:]
        state.status = "active"
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("house/members", policy: .daily, force: force) { [apiClient] in
      try await apiClient.houseMembers()
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

/// The source the dataset is compiled from. The API's `meta.source_url` carries the
/// same link, but `APIClient.houseMembers` returns only `data`.
let houseSourceURL = URL(string: "https://omrandirasat.org/maps/%D9%85%D8%AE%D8%B7%D8%B7-%D8%AA%D9%81%D8%A7%D8%B9%D9%84%D9%8A-%D9%85%D8%AC%D9%84%D8%B3-%D8%A7%D9%84%D8%B4%D8%B9%D8%A8-%D8%A7%D9%84%D8%B3%D9%88%D8%B1%D9%8A-2026/")!

// MARK: - View

struct HouseView: View {
  @Bindable var store: StoreOf<HouseFeature>

  var body: some View {
    let year = SyriaCalendar.year(.now)
    let shown = HouseRoster.matching(store.members, query: store.query, filters: store.filters, status: store.status, year: year)
    LoadingContainer(state: store.loading, isEmpty: store.members.isEmpty) {
      store.send(.retryTapped)
    } content: {
      List {
        if store.query.isEmpty {
          Section {
            HouseHeadline(members: store.members)
            Link(destination: houseSourceURL) {
              Label("المصدر: مركز عمران، المخطط التفاعلي لمجلس الشعب السوري 2026", systemImage: "link")
            }
            .font(.footnote)
            RouteLink(state: .houseArchive(HouseArchiveFeature.State())) {
              Label {
                VStack(alignment: .leading, spacing: 2) {
                  Text("البيانات التاريخية")
                  Text("الهيئات الناخبة، المرشحون، الفائزون، الثلث الرئاسي").font(.caption).foregroundStyle(.secondary)
                }
              } icon: {
                Image(systemName: "archivebox").legibleTint()
              }
            }
          }
          Section {
            HouseHemicycle(members: store.members, year: year, dimension: $store.dimension, selected: store.filters[store.dimension]) {
              store.send(.legendTapped($0))
            }
            .padding(.vertical, 6)
          }
        }
        Section {
          chips
        } header: {
          Text("قائمة الأعضاء (\(shown.count))")
        }
        .chipRowSection()
        if shown.isEmpty {
          Section {
            ContentUnavailableView {
              Label("لا توجد نتائج", systemImage: "magnifyingglass")
            } description: {
              Text("لا يطابق أي عضو البحث أو التصفية المختارة.")
            } actions: {
              Button("مسح البحث والتصفية") { store.send(.clearTapped) }
                .buttonStyle(.bordered)
            }
          }
        }
        ForEach(HouseRoster.byGovernorate(shown), id: \.label) { group in
          Section("\(group.label) (\(group.members.count))") {
            ForEach(group.members, id: \.stableID) { member in
              RouteLink(state: .houseMember(HouseMemberFeature.State(member: member))) {
                HouseMemberRow(member: member)
              }
            }
          }
        }
      }
      .searchable(text: $store.query, prompt: "ابحث بالاسم")
      .refreshable { await store.send(.retryTapped).finish() }
    }
    .navigationTitle("مجلس الشعب 2026")
    .freshness("house/members")
    .toolbar {
      Menu {
        ForEach(HouseDimension.allCases, id: \.self) { dimension in
          Picker(dimension.title, selection: Binding(
            get: { store.filters[dimension] },
            set: { store.send(.filterChanged(dimension, $0)) }
          )) {
            Text("الكل").tag(String?.none)
            ForEach(dimension.options(store.members), id: \.self) { option in
              Text(option.label).tag(Optional(option.value))
            }
          }
          .pickerStyle(.menu)
        }
      } label: {
        Label("تصفية", systemImage: store.filters.isEmpty ? "line.3.horizontal.decrease.circle" : "line.3.horizontal.decrease.circle.fill")
      }
    }
    .task { await store.send(.task).finish() }
  }

  /// The statuses with their counts, then each chosen filter: a tap removes it.
  private var chips: some View {
    let counts = HouseRoster.statusCounts(store.members)
    return ScrollView(.horizontal, showsIndicators: false) {
      HStack(spacing: 8) {
        ForEach(HouseRoster.statuses, id: \.self) { status in
          CategoryChip(title: "\(status.label) (\(counts[status.value, default: 0]))", selected: store.status == status.value) {
            store.send(.binding(.set(\.status, status.value)))
          }
        }
        ForEach(HouseDimension.allCases.filter { store.filters[$0] != nil }, id: \.self) { dimension in
          let label = "\(dimension.title): \(dimension.filterLabel(store.filters[dimension] ?? ""))"
          CategoryChip(title: "\(label) ×", selected: true) {
            store.send(.filterChanged(dimension, nil))
          }
          .accessibilityLabel(label)
          .accessibilityHint("يزيل هذه التصفية")
        }
      }
      .padding(.vertical, 4)
    }
    .sensoryFeedback(.selection, trigger: store.status)
  }
}

/// The page header's numbers (`Hero2026.tsx`).
private struct HouseHeadline: View {
  let members: [HouseMember]

  var body: some View {
    let count = HouseRoster.headcount(members)
    HStack {
      stat("عضواً", count.total)
      stat("ذكور", count.male)
      stat("إناث", count.female)
    }
    .padding(.vertical, 4)
  }

  private func stat(_ title: String, _ value: Int) -> some View {
    VStack(spacing: 2) {
      // A number shrinks before it splits across lines at large text sizes.
      Text("\(value)").font(.system(.title2, design: .rounded).bold().monospacedDigit())
        .lineLimit(1)
        .minimumScaleFactor(0.5)
      Text(title).font(.caption).foregroundStyle(.secondary)
        .lineLimit(1)
        .minimumScaleFactor(0.7)
    }
    .frame(maxWidth: .infinity)
    .accessibilityElement(children: .combine)
  }
}

private struct HouseMemberRow: View {
  let member: HouseMember

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(member.nameAr).font(.body.weight(.medium)).lineLimit(2)
      let place = [member.district.nonEmpty, member.managementPosition.nonEmpty].compactMap(\.self).joined(separator: " · ")
      if !place.isEmpty {
        Text(place).font(.subheadline).foregroundStyle(.secondary)
      }
      HStack(spacing: 8) {
        if let method = member.selectionMethod.nonEmpty {
          Pill(text: method, color: member.selectionColor)
        }
        Text([member.gender == "F" ? "أنثى" : "ذكر", member.birthYear.map(String.init)].compactMap(\.self).joined(separator: " · "))
          .font(.caption.monospacedDigit())
          .foregroundStyle(.secondary)
      }
    }
    .padding(.vertical, 2)
    .accessibilityElement(children: .combine)
  }
}

extension HouseMember: HouseRecord {
  /// The governorate's name in the governorates table, else as the member spells it.
  var governorateName: String {
    governorateDisplayAr.nonEmpty ?? governorateAr.nonEmpty ?? HouseDimension.unknown
  }

  var stableID: String {
    memberNumber ?? id.map(String.init) ?? nameAr
  }

  var selectionColor: Color {
    selectionMethod == "تعيين" ? .purple : .blue
  }

  var genderLabel: String? {
    switch gender {
    case "M": "ذكر"
    case "F": "أنثى"
    default: nil
    }
  }

  var statusLabel: String {
    HouseRoster.statuses.first { $0.value == status }?.label ?? status
  }
}
