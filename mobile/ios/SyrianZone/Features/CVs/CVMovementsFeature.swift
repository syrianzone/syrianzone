import ComposableArchitecture
import SwiftUI

/// تحركات المسؤولين — appointments, moves and departures since 8 December
/// 2024, newest first and grouped by month, filtered by kind and by role
/// (the web's /govtcvs/movements). Each one opens the person's CV.
@Reducer
struct CVMovementsFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var movements: [Movement] = []
    var loading: LoadingState = .idle
    var query = ""
    var kind: MovementKind?
    var tier: String?

    var filtered: [Movement] {
      movements.filter { movement in
        (kind == nil || movement.movementKind == kind?.rawValue)
          && (tier == nil || movement.tier == tier)
          && (movement.officialNameAr.matches(query) || movement.roleTitleAr.matches(query)
            || movement.institutionNameAr.nonEmpty?.matches(query) == true)
      }
    }

    /// Months, newest first, with their movements.
    var months: [(id: String, title: String, movements: [Movement])] {
      let grouped = Dictionary(grouping: filtered) { movement -> String in
        movement.eventDate.map { String($0.prefix(7)) } ?? "unknown"
      }
      return grouped.keys.sorted(by: >).map { key in
        let parts = key.split(separator: "-").compactMap { Int($0) }
        let title = parts.count == 2 ? "\(SyriaCalendar.months[parts[1] - 1]) \(parts[0])" : "دون تاريخ"
        let movements = grouped[key, default: []].sorted { ($0.eventDate ?? "") > ($1.eventDate ?? "") }
        return (id: key, title: title, movements: movements)
      }
    }

    /// Roles present in the data, with the server's labels, biggest first.
    var tiers: [(id: String, label: String)] {
      Dictionary(grouping: movements, by: \.tier)
        .sorted { $0.value.count > $1.value.count }
        .map { (id: $0.key, label: $0.value.first?.tierLabel ?? $0.key) }
    }

    func total(_ kind: MovementKind) -> Int {
      movements.filter { $0.movementKind == kind.rawValue }.count
    }
  }

  enum MovementKind: String, CaseIterable, Sendable {
    case appointment, transition, exit

    var label: String {
      switch self {
      case .appointment: "تعيينات"
      case .transition: "انتقالات"
      case .exit: "مغادرات"
      }
    }

    var badge: String {
      switch self {
      case .appointment: "تعيين"
      case .transition: "انتقال / تسليم واستلام"
      case .exit: "مغادرة المنصب"
      }
    }

    var color: Color {
      switch self {
      case .appointment: .green
      case .transition: .blue
      case .exit: .orange
      }
    }

    var systemImage: String {
      switch self {
      case .appointment: "person.badge.plus"
      case .transition: "arrow.left.arrow.right"
      case .exit: "person.badge.minus"
      }
    }
  }

  static let cacheKey = "govtcvs/movements"

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case refresh
    case kindSelected(MovementKind?)
    case loaded([Movement])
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
        guard state.movements.isEmpty, state.loading != .loading else { return .none }
        return load(&state, force: false)

      case .refresh:
        return load(&state, force: true)

      case .kindSelected(let kind):
        state.kind = kind
        return .none

      case .loaded(let movements):
        state.loading = .idle
        state.movements = movements
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool) -> Effect<Action> {
    state.loading = .loading
    return .cached(Self.cacheKey, policy: .hourly, force: force, fetch: apiClient.movements) { .loaded($0) } failed: { .failed }
  }
}

// MARK: - View

struct CVMovementsView: View {
  @Bindable var store: StoreOf<CVMovementsFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.movements.isEmpty) {
      store.send(.refresh)
    } content: {
      List {
        Section {
          ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
              CategoryChip(title: "الكل (\(store.movements.count))", selected: store.kind == nil) {
                store.send(.kindSelected(nil))
              }
              ForEach(CVMovementsFeature.MovementKind.allCases, id: \.self) { kind in
                CategoryChip(title: "\(kind.label) (\(store.state.total(kind)))", selected: store.kind == kind) {
                  store.send(.kindSelected(store.kind == kind ? nil : kind))
                }
              }
            }
            .padding(.vertical, 4)
          }
        } footer: {
          Text("منذ 8 كانون الأول 2024، مع المرسوم أو المصدر لكل حركة.")
        }
        .chipRowSection()

        ForEach(store.months, id: \.id) { month in
          Section("\(month.title) · \(month.movements.count)") {
            ForEach(month.movements, id: \.id) { movement in
              RouteLink(state: .cv(CVDetailFeature.State(slug: movement.officialSlug, name: movement.officialNameAr))) {
                MovementRow(movement: movement)
              }
            }
          }
        }
      }
      .overlay {
        if store.filtered.isEmpty {
          ContentUnavailableView.search(text: store.query)
        }
      }
      .toolbar {
        ToolbarItem(placement: .primaryAction) {
          Menu {
            Picker("المنصب", selection: $store.tier) {
              Text("كل المناصب").tag(String?.none)
              ForEach(store.tiers, id: \.id) { tier in
                Text(tier.label).tag(Optional(tier.id))
              }
            }
          } label: {
            Label("المنصب", systemImage: store.tier == nil ? "line.3.horizontal.decrease.circle" : "line.3.horizontal.decrease.circle.fill")
          }
        }
      }
      .searchable(text: $store.query, placement: .navigationBarDrawer(displayMode: .always), prompt: "ابحث بالاسم أو المنصب")
      .refreshable { await store.send(.refresh).finish() }
    }
    .navigationTitle("تحركات المسؤولين")
    .freshness(CVMovementsFeature.cacheKey)
    .task { await store.send(.task).finish() }
  }
}

private struct MovementRow: View {
  let movement: Movement

  var body: some View {
    let kind = CVMovementsFeature.MovementKind(rawValue: movement.movementKind) ?? .appointment
    HStack(alignment: .top, spacing: 12) {
      RemoteImage(url: movement.officialPortraitUrl.flatMap(URL.init(string:)), size: 44, cornerRadius: 22, systemImage: "person.fill")
      VStack(alignment: .leading, spacing: 4) {
        HStack(spacing: 6) {
          Label(kind.badge, systemImage: kind.systemImage)
            .font(.caption.weight(.semibold))
            .foregroundStyle(kind.color)
          if movement.isActing {
            Pill(text: "بالوكالة", color: .secondary)
          }
        }
        Text(movement.officialNameAr).font(.body.weight(.semibold))
        Text(movement.roleTitleAr).font(.subheadline)
        if let institution = movement.institutionNameAr.nonEmpty {
          Text(institution).font(.caption).foregroundStyle(.secondary)
        }
        if let reason = movement.endReasonLabel.nonEmpty, kind != .appointment {
          Text(reason).font(.caption).foregroundStyle(.secondary)
        }
        HStack(spacing: 6) {
          if let date = movement.eventDate.flatMap(SyriaCalendar.parseISODay) {
            Text(movement.eventPrecision == "month" ? SyriaCalendar.monthLabel(date) : SyriaCalendar.label(date))
          }
          if let decree = movement.decreeRef.nonEmpty {
            Text("· \(decree)").lineLimit(1)
          }
        }
        .font(.caption)
        .foregroundStyle(.secondary)
      }
    }
    .padding(.vertical, 2)
    .accessibilityElement(children: .combine)
  }
}

extension SyriaCalendar {
  /// `تشرين الثاني 2026`.
  static func monthLabel(_ date: Date) -> String {
    let parts = gregorian.dateComponents([.year, .month], from: date)
    return "\(months[(parts.month ?? 1) - 1]) \(parts.year ?? 0)"
  }
}
