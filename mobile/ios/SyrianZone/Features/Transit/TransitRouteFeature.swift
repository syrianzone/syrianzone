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
    /// The city's map: the same answer the city screen loads, so it is
    /// usually on disk already.
    var map: TransitMap?
    var loading: LoadingState = .idle

    init(cityID: String, routeID: String, nameAr: String = "") {
      self.cityID = cityID
      self.routeID = routeID
      self.nameAr = nameAr
    }

    var line: TransitMap.Line? {
      map?.lines.first { $0.id == routeID }
    }

    /// The route's stops, numbered in the order the map lists them, as the
    /// website numbers them.
    var stops: [TransitMap.Stop] {
      map?.stops.filter { $0.routeIDs.contains(routeID) } ?? []
    }

    var mapKey: String {
      "transit/cities/\(cityID)/map-data"
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case retryTapped
    case loaded(TransitMapData)
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.map == nil, state.loading != .loading else { return .none }
        return load(&state, force: false)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let data):
        state.loading = .idle
        state.map = TransitMap(data, palette: TransitMap.palette)
        if let line = state.line {
          state.nameAr = line.nameAr
        }
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool) -> Effect<Action> {
    state.loading = .loading
    return .cached(state.mapKey, policy: .daily, force: force) { [apiClient, cityID = state.cityID] in
      try await apiClient.transitMap(cityID)
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

// MARK: - View

struct TransitRouteView: View {
  let store: StoreOf<TransitRouteFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.line == nil, emptyTitle: "المسار غير موجود") {
      store.send(.retryTapped)
    } content: {
      if let line = store.line {
        let stops = store.stops
        List {
          Section {
            TransitLinesMap(lines: [line], stops: stops, region: store.map?.region(for: line.id))
              .frame(height: 280)
              .listRowInsets(EdgeInsets())
          }
          Section {
            RouteHeader(line: line)
            if let price = line.priceNew, price > 0 {
              LabeledContent("سعر الركوب", value: TransitMap.price(price))
            }
            if let old = line.priceOld, old > 0 {
              LabeledContent("السعر القديم", value: TransitMap.price(old))
            }
            LabeledContent("المواقف", value: "\(stops.count) موقف")
          }
          Section {
            if stops.isEmpty {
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
      }
    }
    .navigationTitle(store.nameAr)
    .navigationBarTitleDisplayMode(.inline)
    .freshness(store.mapKey)
    .task { await store.send(.task).finish() }
  }
}

private struct RouteHeader: View {
  let line: TransitMap.Line

  var body: some View {
    HStack(spacing: 12) {
      Image(systemName: "bus.fill")
        .font(.caption)
        .foregroundStyle(.white)
        .frame(width: 32, height: 32)
        .background(Color(hex: line.colorHex) ?? .accentColor, in: Circle())
        .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 4) {
        Text(line.nameAr).font(.headline)
        if let nameEn = line.nameEn.nonEmpty, nameEn != line.nameAr {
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

  var body: some View {
    HStack(spacing: 12) {
      Text("\(number)")
        .font(.caption.weight(.semibold).monospacedDigit())
        .foregroundStyle(Color.secondary)
        .frame(width: 28, height: 28)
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
