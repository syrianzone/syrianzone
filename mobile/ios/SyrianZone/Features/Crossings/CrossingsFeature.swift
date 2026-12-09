import ComposableArchitecture
import MapKit
import SwiftUI

/// المنافذ الحدودية: land crossings and seaports, and whether they're open.
@Reducer
struct CrossingsFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.crossingsClient) private var client

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var crossings: [Crossing] = []
    var source: CrossingsSource?
    var loading = LoadingState.idle
    var query = ""
    var showsMap: Bool
    /// The slug of the pin whose card the map shows.
    var selection: String?
    /// `/crossings?c=17`, the website's link to a crossing on its map: the
    /// number, kept until the person chooses a pin or searches. Each list
    /// that arrives is searched for it, so a saved copy without the row, or
    /// a refresh that failed, does not lose the link.
    var linkedNumber: Int?

    init(linkedNumber: Int? = nil) {
      self.linkedNumber = linkedNumber
      showsMap = linkedNumber != nil
    }

    var filtered: [Crossing] {
      crossings.filter { $0.nameAr.matches(query) || ($0.country ?? "").matches(query) || ($0.governorate ?? "").matches(query) }
    }
  }

  /// Shared with the crossing question in Siri, which reads the same saved list.
  static let cacheKey = "crossings"

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case retryTapped
    case loaded(CrossingsIndex)
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding(\.query):
        // The search may have taken its pin off the map.
        state.selection = nil
        state.linkedNumber = nil
        return .none

      case .binding(\.selection):
        // The person chose a pin or closed the card: the link has done its job.
        state.linkedNumber = nil
        return .none

      case .binding:
        return .none

      case .task:
        guard state.crossings.isEmpty, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let index):
        state.loading = .idle
        state.crossings = index.data
        state.source = index.source
        // NOTE: the API does not carry the website's `n`. Its rows are seeded
        // with `sort_order` equal to it, so that is what the link is read as.
        // The saved copy answers first and may not have the row yet.
        if let number = state.linkedNumber {
          state.selection = index.data.first { $0.sortOrder == number }?.slug
        }
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached(Self.cacheKey, policy: .live, force: force) { [client] in
      try await client.index()
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

// MARK: - View

struct CrossingsView: View {
  @Bindable var store: StoreOf<CrossingsFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.crossings.isEmpty, emptyTitle: "لا توجد منافذ") {
      store.send(.retryTapped)
    } content: {
      // A state changes on the minute: one timeline redraws rows, counts and pins.
      TimelineView(.everyMinute) { context in
        let minute = SyriaCalendar.minute(context.date)
        if store.filtered.isEmpty {
          ContentUnavailableView.search(text: store.query)
        } else if store.showsMap {
          CrossingsMap(crossings: store.filtered, source: store.source, minute: minute, selection: $store.selection)
        } else {
          list(minute: minute)
        }
      }
      .searchable(text: $store.query, prompt: "ابحث باسم المنفذ أو الدولة")
    }
    .navigationTitle("المنافذ الحدودية")
    // A large title would lie over the top of the map.
    .navigationBarTitleDisplayMode(store.showsMap ? .inline : .automatic)
    .freshness(CrossingsFeature.cacheKey)
    .toolbar {
      Button(store.showsMap ? "القائمة" : "الخريطة", systemImage: store.showsMap ? "list.bullet" : "map") {
        store.showsMap = !store.showsMap
      }
    }
    .task { await store.send(.task).finish() }
  }

  private func list(minute: Int) -> some View {
    List {
      Section {
        CrossingsHeader(statuses: store.crossings.map { $0.status(atMinute: minute) })
      }
      ForEach(store.filtered.byDirection, id: \.title) { group in
        // A String, not an interpolated key: a key isolates its arguments,
        // and a heading that starts with one is laid out left to right.
        Section(group.title + " (\(group.crossings.count))") {
          ForEach(group.crossings, id: \.slug) { crossing in
            RouteLink(state: Route.State.crossing(CrossingDetailFeature.State(crossing: crossing, source: store.source))) {
              CrossingRow(crossing: crossing, status: crossing.status(atMinute: minute))
            }
          }
        }
      }
      CrossingsSourceNote(source: store.source)
    }
    .refreshable { await store.send(.retryTapped).finish() }
  }
}

/// The Damascus clock and how many crossings are in each state, as the
/// website's header shows them.
private struct CrossingsHeader: View {
  let statuses: [CrossingStatus]

  var body: some View {
    let open = statuses.count(where: { $0 == .open })
    let closed = statuses.count(where: { $0 == .closed })
    let opening = statuses.count - open - closed
    VStack(alignment: .leading, spacing: 12) {
      TimelineView(.periodic(from: .now, by: 1)) { context in
        HStack(alignment: .firstTextBaseline) {
          Text("توقيت سوريا (\(SyriaCalendar.zoneLabel(context.date)))")
            .font(.subheadline)
            .foregroundStyle(.secondary)
          Spacer()
          Text(SyriaCalendar.clock(context.date))
            .font(.title3.weight(.bold))
            .monospacedDigit()
        }
      }
      HStack(spacing: 8) {
        Pill(text: "مفتوح \(open)", color: .green)
        Pill(text: "مغلق \(closed)", color: .red)
        if opening > 0 {
          Pill(text: "قيد الافتتاح \(opening)", color: .orange)
        }
      }
    }
    .padding(.vertical, 4)
    .accessibilityElement(children: .combine)
  }
}

private struct CrossingRow: View {
  let crossing: Crossing
  let status: CrossingStatus
  @Environment(\.dynamicTypeSize) private var dynamicTypeSize

  var body: some View {
    // At the accessibility sizes a pill beside the name takes half the row
    // and cuts the name, so it goes under the text.
    let stacked = dynamicTypeSize.isAccessibilitySize
    let pill = Pill(text: status.label, color: status.color)
    HStack(spacing: 12) {
      VStack(alignment: .leading, spacing: 4) {
        Text(crossing.nameAr).font(.body.weight(.medium)).lineLimit(stacked ? nil : 2)
        Text([crossing.country ?? crossing.typeLabel, crossing.hoursSummary].compactMap(\.self).joined(separator: " · "))
          .font(.subheadline)
          .foregroundStyle(.secondary)
        if stacked {
          pill
        }
      }
      Spacer(minLength: 0)
      if !stacked {
        // The name wraps before the state does.
        pill.fixedSize()
      }
    }
    .padding(.vertical, 2)
    .accessibilityElement(children: .combine)
  }
}

/// Every crossing as a pin in its state's colour. Choosing one shows its
/// card, which opens its page.
private struct CrossingsMap: View {
  let crossings: [Crossing]
  let source: CrossingsSource?
  let minute: Int
  @Binding var selection: String?
  @State private var position: MapCameraPosition = .automatic
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  var body: some View {
    Map(position: $position, selection: $selection) {
      ForEach(crossings, id: \.slug) { crossing in
        if let coordinate = crossing.coordinate {
          Marker(crossing.nameAr, systemImage: crossing.isPort ? "ferry.fill" : "road.lanes", coordinate: coordinate)
            .tint(crossing.status(atMinute: minute).color)
            .tag(crossing.slug)
        }
      }
    }
    .mapStyle(.standard(pointsOfInterest: .excludingAll))
    .safeAreaInset(edge: .bottom) {
      if let crossing = crossings.first(where: { $0.slug == selection }) {
        RouteLink(state: Route.State.crossing(CrossingDetailFeature.State(crossing: crossing, source: source))) {
          HStack(spacing: 12) {
            CrossingRow(crossing: crossing, status: crossing.status(atMinute: minute))
            Image(systemName: "chevron.forward").foregroundStyle(.tertiary)
          }
          .padding(12)
          .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        .buttonStyle(.plain)
        .padding(12)
        .transition(.move(edge: .bottom).combined(with: .opacity))
      }
    }
    .animation(reduceMotion ? nil : .snappy, value: selection)
    .sensoryFeedback(.selection, trigger: selection)
  }
}

/// The website's note under the list: how a state is worked out, whose data
/// it is and its date.
struct CrossingsSourceNote: View {
  let source: CrossingsSource?

  var body: some View {
    let asOf = source?.asOf.flatMap(SyriaCalendar.parseISODay).map { " البيانات محدّثة حتى \(SyriaCalendar.label($0))." }
    Section {
      if let name = source?.source.nonEmpty, let url = source?.sourceUrl.flatMap(URL.init(string:)) {
        Link(destination: url) {
          Label("المصدر: \(name)", systemImage: "link")
        }
        .font(.footnote)
      }
    } footer: {
      Text("الحالة إرشادية، تُحسب بمقارنة توقيت سوريا بساعات العمل." + (asOf ?? ""))
    }
  }
}

extension CrossingStatus {
  var color: Color {
    switch self {
    case .open: .green
    case .closed: .red
    case .opening: .orange
    }
  }
}

extension Crossing {
  var coordinate: CLLocationCoordinate2D? {
    guard let lat, let lng else { return nil }
    return CLLocationCoordinate2D(latitude: lat, longitude: lng)
  }
}
