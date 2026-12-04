import ComposableArchitecture
import MapKit
import SwiftUI

/// One route of a city: its line on a map, its fare, and its stops in order,
/// each of which hands its position to Maps for directions.
@Reducer
struct TransitRouteFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    let cityID: String
    let routeID: String
    var nameAr: String
    /// The route as the city's route list has it, as the website reads it. A
    /// route the map draws no line for (one approved without a line) still
    /// has its name, fare and stops.
    var route: TransitRoute?
    /// The city's map: the same answer the city screen loads, so it is
    /// usually on disk already.
    var map: TransitMap?
    var loading: LoadingState = .idle
    var mapLoading: LoadingState = .idle
    /// The server was asked for fresh answers, not only the saved ones.
    var forced = false

    init(cityID: String, routeID: String, nameAr: String = "", route: TransitRoute? = nil) {
      self.cityID = cityID
      self.routeID = routeID
      self.nameAr = route?.nameAr ?? nameAr
      self.route = route
    }

    var line: TransitMap.Line? {
      map?.lines.first { $0.id == routeID }
    }

    /// The route's stops, numbered in the order the map lists them, as the
    /// website numbers them.
    var stops: [TransitMap.Stop] {
      map?.stops.filter { $0.routeIDs.contains(routeID) } ?? []
    }

    /// The saved answers know nothing of this route: it was published after
    /// they were saved.
    var lacksRoute: Bool {
      route == nil || (map != nil && line == nil && stops.isEmpty)
    }

    var routesKey: String {
      "transit/cities/\(cityID)/routes"
    }

    var mapKey: String {
      "transit/cities/\(cityID)/map-data"
    }

    /// The screen moved to another stack and its requests were cancelled. A
    /// fresh request that did not finish may be asked again.
    mutating func abandonInFlight() {
      if loading == .loading {
        forced = false
      }
      loading.abandonInFlight()
      mapLoading.abandonInFlight()
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case retryTapped
    case loaded([TransitRoute])
    case routesFinished
    case mapLoaded(TransitMapData)
    case mapFailed
    case failed
  }

  private enum CancelID {
    case load
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.loading != .loading, state.route == nil || state.map == nil else { return .none }
        return load(&state, force: false)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let routes):
        // Also when the list no longer has the route: a route the server
        // removed is not found, not shown as it was.
        state.route = routes.first { $0.id == state.routeID }
        if let route = state.route {
          state.nameAr = route.nameAr
          state.loading = .idle
        }
        return refreshIfLacking(&state)

      case .routesFinished:
        state.loading = .idle
        return .none

      case .mapLoaded(let data):
        state.map = TransitMap(data, palette: TransitMap.palette)
        state.mapLoading = .idle
        return state.route == nil ? .none : refreshIfLacking(&state)

      case .mapFailed:
        state.mapLoading = .failed
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  /// A saved list or map from before the route was published would say it
  /// does not exist for up to a day: ask the server once before saying so.
  private func refreshIfLacking(_ state: inout State) -> Effect<Action> {
    guard !state.forced, state.lacksRoute else { return .none }
    return load(&state, force: true)
  }

  private func load(_ state: inout State, force: Bool) -> Effect<Action> {
    state.loading = .loading
    state.mapLoading = .loading
    if force {
      state.forced = true
    }
    let cityID = state.cityID
    return .merge(
      // The screen settles when the list has answered: a route still missing
      // then is not found.
      .cached(state.routesKey, policy: .daily, force: force) { [apiClient] in
        try await apiClient.transitRoutes(cityID)
      } loaded: {
        .loaded($0)
      } failed: {
        .failed
      } finished: {
        .routesFinished
      },
      .cached(state.mapKey, policy: .daily, force: force) { [apiClient] in
        try await apiClient.transitMap(cityID)
      } loaded: {
        .mapLoaded($0)
      } failed: {
        .mapFailed
      }
    )
    .cancellable(id: CancelID.load, cancelInFlight: true)
  }
}

// MARK: - View

struct TransitRouteView: View {
  let store: StoreOf<TransitRouteFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.route == nil && store.loading != .idle) {
      store.send(.retryTapped)
    } content: {
      if let route = store.route {
        let stops = store.stops
        List {
          if let line = store.line {
            Section {
              TransitLinesMap(lines: [line], stops: stops, region: store.map?.region(for: line.id))
                .frame(height: 280)
                .listRowInsets(EdgeInsets())
            }
          }
          Section {
            RouteHeader(route: route)
            if let price = route.priceNew, price > 0 {
              LabeledContent("سعر الركوب", value: TransitMap.price(price))
            }
            if let old = route.priceOld, old > 0 {
              LabeledContent("السعر القديم", value: TransitMap.price(old))
            }
            LabeledContent("المواقف", value: "\(store.map == nil ? route.stopsCount : stops.count) موقف")
          }
          Section {
            if store.map == nil {
              TransitMapStatus(failed: store.mapLoading == .failed) { store.send(.retryTapped) }
            } else if stops.isEmpty {
              Text("لا توجد مواقف مسجلة لهذا الخط").foregroundStyle(.secondary)
            }
            ForEach(Array(stops.enumerated()), id: \.element.id) { index, stop in
              Button {
                MapsHandoff.open(stop.coordinate, name: stop.nameAr)
              } label: {
                StopRow(number: index + 1, name: stop.nameAr)
              }
              .accessibilityHint("يفتح الاتجاهات إلى الموقف في الخرائط")
            }
          } header: {
            Text("المواقف")
          } footer: {
            if !stops.isEmpty {
              Text("اضغط على موقف لفتح الاتجاهات إليه في الخرائط.")
            }
          }
        }
        .refreshable { await store.send(.retryTapped).finish() }
      } else {
        ContentUnavailableView {
          Label("المسار غير موجود", systemImage: "tray")
        } description: {
          Text("ربما حُذف هذا الخط أو تغيّر رابطه.")
        } actions: {
          Button("أعد المحاولة") { store.send(.retryTapped) }
            .buttonStyle(.bordered)
        }
      }
    }
    .navigationTitle(store.nameAr)
    .navigationBarTitleDisplayMode(.inline)
    .freshness(store.routesKey)
    .task { await store.send(.task).finish() }
  }
}

private struct RouteHeader: View {
  let route: TransitRoute

  var body: some View {
    HStack(spacing: 12) {
      Image(systemName: "bus.fill")
        .font(.caption)
        .foregroundStyle(.white)
        .frame(width: 32, height: 32)
        .background(TransitMap.color(route.colorIndex), in: Circle())
        .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 4) {
        Text(route.nameAr).font(.headline)
        if let nameEn = route.nameEn.nonEmpty, nameEn != route.nameAr {
          Text(nameEn).font(.subheadline).foregroundStyle(.secondary)
        }
      }
    }
    .padding(.vertical, 4)
    .accessibilityElement(children: .combine)
  }
}

private struct StopRow: View {
  let number: Int
  let name: String
  /// The badge grows with the text, so two or three digits fit at every size.
  @ScaledMetric(relativeTo: .caption) private var badgeSize: CGFloat = 28

  var body: some View {
    HStack(spacing: 12) {
      Text("\(number)")
        .font(.caption.weight(.semibold).monospacedDigit())
        .foregroundStyle(Color.secondary)
        .frame(width: badgeSize, height: badgeSize)
        .background(Color(.tertiarySystemFill), in: Circle())
        .accessibilityLabel("الموقف \(number)")
      // A button tints `.primary`. The label colour keeps the name plain text.
      Text(name)
        .foregroundStyle(Color.primary)
        .lineLimit(2)
      Spacer(minLength: 8)
      Image(systemName: "arrow.triangle.turn.up.right.diamond")
        .foregroundStyle(.tint)
        .accessibilityHidden(true)
    }
    .accessibilityElement(children: .combine)
  }
}
