import ComposableArchitecture
import SwiftUI

/// مجلس الشعب 2026 — the People's Assembly members, grouped by governorate.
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
    /// How the hemicycle groups the seats, and the group the list is
    /// narrowed to (a chip under the chart, or the toolbar's governorate).
    var dimension: HouseDimension = .selection
    var selectedGroup: String?

    /// Every governorate that has members, in Arabic alphabetical order.
    var governorates: [String] {
      Set(members.map(\.governorateName)).sorted { $0.compare($1, locale: arabic) == .orderedAscending }
    }

    /// The filtered members, one section per governorate.
    var sections: [MemberSection] {
      let matching = members.filter { member in
        (selectedGroup == nil || dimension.group(of: member) == selectedGroup)
          && (member.nameAr.matches(query)
            || member.governorateName.matches(query)
            || (member.district ?? "").matches(query)
            || (member.town ?? "").matches(query))
      }
      return Dictionary(grouping: matching, by: \.governorateName)
        .map { MemberSection(governorate: $0.key, members: $0.value.sorted { $0.nameAr.compare($1.nameAr, locale: arabic) == .orderedAscending }) }
        .sorted { $0.governorate.compare($1.governorate, locale: arabic) == .orderedAscending }
    }
  }

  struct MemberSection: Equatable {
    let governorate: String
    let members: [HouseMember]
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case retryTapped
    case loaded([HouseMember])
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

private let arabic = Locale(identifier: "ar")

/// The source the dataset is compiled from. The API's `meta.source_url` carries the
/// same link, but `APIClient.houseMembers` returns only `data`.
private let sourceURL = URL(string: "https://omrandirasat.org/maps/%D9%85%D8%AE%D8%B7%D8%B7-%D8%AA%D9%81%D8%A7%D8%B9%D9%84%D9%8A-%D9%85%D8%AC%D9%84%D8%B3-%D8%A7%D9%84%D8%B4%D8%B9%D8%A8-%D8%A7%D9%84%D8%B3%D9%88%D8%B1%D9%8A-2026/")!

struct HouseView: View {
  @Bindable var store: StoreOf<HouseFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.members.isEmpty) {
      store.send(.retryTapped)
    } content: {
      List {
        if store.query.isEmpty {
          Section { HouseSummaryView(members: store.members) }
          Section {
            HouseHemicycle(members: store.members, dimension: $store.dimension, selectedGroup: $store.selectedGroup)
              .padding(.vertical, 6)
          }
        }
        ForEach(store.sections, id: \.governorate) { section in
          Section("\(section.governorate) (\(section.members.count))") {
            ForEach(section.members, id: \.memberNumber) { member in
              RouteLink(state: Route.State.houseMember(HouseMemberFeature.State(member: member))) {
                HouseMemberRow(member: member)
              }
            }
          }
        }
        Section {
          Link(destination: sourceURL) {
            Label("المصدر: مركز عمران للدراسات الاستراتيجية", systemImage: "link")
          }
          .font(.footnote)
        }
      }
      .overlay {
        if store.sections.isEmpty {
          ContentUnavailableView.search(text: store.query)
        }
      }
      .searchable(text: $store.query, prompt: "ابحث عن عضو أو محافظة أو منطقة")
      .refreshable { await store.send(.retryTapped).finish() }
    }
    .navigationTitle("مجلس الشعب 2026")
    .freshness("house/members")
    .toolbar {
      Menu {
        Picker("المحافظة", selection: Binding(
          get: { store.dimension == .governorate ? store.selectedGroup : nil },
          set: { governorate in
            store.dimension = .governorate
            store.selectedGroup = governorate
          }
        )) {
          Text("كل المحافظات").tag(String?.none)
          ForEach(store.governorates, id: \.self) { governorate in
            Text(governorate).tag(Optional(governorate))
          }
        }
      } label: {
        Label("تصفية حسب المحافظة", systemImage: "line.3.horizontal.decrease.circle")
      }
    }
    .task { await store.send(.task).finish() }
  }
}

private struct HouseSummaryView: View {
  let members: [HouseMember]

  var body: some View {
    let women = members.count(where: { $0.gender == "F" })
    let elected = members.count(where: { $0.selectionMethod == "انتخابات" })
    let appointed = members.count(where: { $0.selectionMethod == "تعيين" })
    HStack {
      stat("الأعضاء", members.count)
      stat("منتخَبون", elected)
      stat("معيَّنون", appointed)
      stat("نساء", women)
    }
    .padding(.vertical, 4)
  }

  private func stat(_ title: String, _ value: Int) -> some View {
    VStack(spacing: 2) {
      Text("\(value)").font(.title3.bold()).monospacedDigit()
      Text(title).font(.caption).foregroundStyle(.secondary)
    }
    .frame(maxWidth: .infinity)
    .accessibilityElement(children: .combine)
  }
}

private struct HouseMemberRow: View {
  let member: HouseMember

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(member.nameAr).font(.body.weight(.medium))
      if let place = member.place {
        Text(place).font(.subheadline).foregroundStyle(.secondary)
      }
      HStack {
        if let method = member.selectionMethod.nonEmpty {
          Pill(text: method, color: member.selectionColor)
        }
        if let category = member.category.nonEmpty {
          Pill(text: category, color: .secondary)
        }
        if let position = member.managementPosition.nonEmpty {
          Pill(text: position, color: .orange)
        }
      }
    }
    .padding(.vertical, 2)
  }
}

extension HouseMember {
  /// The governorate's display name; falls back to the raw one.
  var governorateName: String {
    governorateDisplayAr.nonEmpty ?? governorateAr.nonEmpty ?? "غير محدد"
  }

  /// "district · town", or nil when neither is known.
  var place: String? {
    let parts = [district.nonEmpty, town.nonEmpty].compactMap(\.self)
    return parts.isEmpty ? nil : parts.joined(separator: " · ")
  }

  var selectionColor: Color {
    selectionMethod == "تعيين" ? .purple : .blue
  }

  var genderLabel: String? {
    switch gender {
    case "M": "ذكر"
    case "F": "أنثى"
    default: gender.nonEmpty
    }
  }

  var statusLabel: String {
    switch status {
    case "active": "نشط"
    case "resigned": "مستقيل"
    case "dead": "متوفى"
    case "inactive": "غير نشط"
    default: status
    }
  }
}
