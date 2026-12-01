import ComposableArchitecture
import SwiftUI

/// المنافذ الحدودية — land crossings, airports and seaports, and whether they're open.
@Reducer
struct CrossingsFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var crossings: [Crossing] = []
    var loading: LoadingState = .idle
    var query = ""

    var filtered: [Crossing] {
      crossings
        .filter { $0.nameAr.matches(query) || ($0.country ?? "").matches(query) || ($0.governorate ?? "").matches(query) }
        .sorted { $0.sortOrder < $1.sortOrder }
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case retryTapped
    case loaded([Crossing])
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
        guard state.crossings.isEmpty, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let crossings):
        state.loading = .idle
        state.crossings = crossings
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("crossings", policy: .live, force: force) { [apiClient] in
      try await apiClient.crossings()
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

struct CrossingsView: View {
  @Bindable var store: StoreOf<CrossingsFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.crossings.isEmpty) {
      store.send(.retryTapped)
    } content: {
      List(store.filtered, id: \.slug) { crossing in
        RouteLink(state: Route.State.crossing(CrossingDetailFeature.State(crossing: crossing))) {
          VStack(alignment: .leading, spacing: 4) {
            Text(crossing.nameAr).font(.body.weight(.medium))
            Text([crossing.typeLabel, crossing.country, crossing.governorate].compactMap(\.self).joined(separator: " · "))
              .font(.subheadline)
              .foregroundStyle(.secondary)
            CrossingStatusPill(crossing: crossing)
          }
          .padding(.vertical, 2)
        }
      }
      .searchable(text: $store.query, prompt: "ابحث عن منفذ أو دولة")
      .refreshable { await store.send(.retryTapped).finish() }
    }
    .navigationTitle("المنافذ الحدودية")
    .freshness("crossings")
    .task { await store.send(.task).finish() }
  }
}

/// A crossing's details. Everything comes with the list, so there's nothing to load.
@Reducer
struct CrossingDetailFeature: Sendable {
  @ObservableState
  struct State: Equatable {
    let crossing: Crossing
  }

  enum Action {}

  var body: some ReducerOf<Self> {
    EmptyReducer()
  }
}

struct CrossingDetailView: View {
  let store: StoreOf<CrossingDetailFeature>

  var body: some View {
    let crossing = store.crossing
    List {
      Section {
        VStack(alignment: .leading, spacing: 8) {
          CrossingStatusPill(crossing: crossing)
          Text(crossing.nameAr).font(.title3.bold())
          if let message = crossing.override?.message.nonEmpty {
            Text(message).foregroundStyle(.orange)
          }
        }
      }
      Section {
        InfoRow("النوع", crossing.typeLabel)
        InfoRow("الدولة", crossing.country)
        InfoRow("المحافظة", crossing.governorate)
        InfoRow("ساعات العمل", crossing.hoursAr)
        InfoRow("نوع الحركة", crossing.operationType)
      }
      if let notes = crossing.notesAr.nonEmpty {
        Section("ملاحظات") { Text(notes) }
      }
      Section {
        if let phone = crossing.phone.nonEmpty, let url = URL(string: "tel:+\(phone)") {
          Link(destination: url) { Label("اتصال", systemImage: "phone.fill") }
        }
        if let url = crossing.mapsUrl.flatMap(URL.init(string:)) {
          Link(destination: url) { Label("فتح في الخرائط", systemImage: "map.fill") }
        }
      }
    }
    .navigationTitle(crossing.nameAr)
    .navigationBarTitleDisplayMode(.inline)
  }
}

/// Whether a crossing is open right now, re-read every minute while shown.
struct CrossingStatusPill: View {
  let crossing: Crossing

  var body: some View {
    TimelineView(.everyMinute) { context in
      let status = crossing.liveStatus(at: context.date)
      Pill(text: status.label, color: status.color)
    }
  }
}

extension Crossing {
  enum LiveStatus: Equatable {
    case open, closed, opening

    var label: String {
      switch self {
      case .open: "مفتوح الآن"
      case .closed: "مغلق الآن"
      case .opening: "قيد الافتتاح"
      }
    }

    var color: Color {
      switch self {
      case .open: .green
      case .opening: .orange
      case .closed: .red
      }
    }
  }

  /// The web's `statusOf`: the stored `status` is not "open now" (ordinary
  /// crossings are stored open whatever their hours), so the state comes from
  /// `openingSoon`, then an override, then the working windows in Damascus time.
  func liveStatus(at now: Date) -> LiveStatus {
    if openingSoon {
      return .opening
    }
    if let forced = override?.status, forced == "open" || forced == "closed" {
      return forced == "open" ? .open : .closed
    }
    let parts = SyriaCalendar.gregorian.dateComponents([.hour, .minute], from: now)
    let minute = (parts.hour ?? 0) * 60 + (parts.minute ?? 0)
    return windows.contains { Self.isOpen($0, at: minute) } ? .open : .closed
  }

  private static func isOpen(_ window: WindowsPayloadPayload, at minute: Int) -> Bool {
    if window.h24 == true {
      return true
    }
    guard let start = minutes(window.start), let end = minutes(window.end) else { return false }
    if start == end {
      return true
    }
    if start < end {
      return minute >= start && minute < end
    }
    // A window past midnight, e.g. 09:00 – 05:00.
    return minute >= start || minute < end
  }

  private static func minutes(_ time: String?) -> Int? {
    let parts = (time ?? "").split(separator: ":").compactMap { Int($0) }
    return parts.count >= 2 ? parts[0] * 60 + parts[1] : nil
  }

  var typeLabel: String {
    switch _type {
    case "crossing": "منفذ بري"
    case "airport": "مطار"
    case "seaport", "port": "مرفأ"
    default: _type
    }
  }
}
