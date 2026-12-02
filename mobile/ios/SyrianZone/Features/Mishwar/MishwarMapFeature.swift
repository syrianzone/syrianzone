import ComposableArchitecture
import MapKit
import NukeUI
import SwiftUI

/// Every place and hotel on one map, as the website's Mishwar map shows
/// them: filter to places or hotels and by category, tap a pin for a card
/// that opens its page. A link can frame a governorate (`?gov=hama`), a
/// typed point, or one place with its card open.
@Reducer
struct MishwarMapFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var places: [PlacePin] = []
    var hotels: [HotelPin] = []
    var layer: Layer = .all
    var category: PlaceCategory?
    var selection: Selection?
    var loading: LoadingState = .idle
    var hasLoaded = false
    /// Where the camera opens; Syria as a whole when nil.
    let focus: MapFocus?

    init(focus: MapFocus? = nil) {
      self.focus = focus
      if case .place(let id, _) = focus {
        selection = .place(id)
      }
    }

    var visiblePlaces: [PlacePin] {
      guard layer != .hotels else { return [] }
      return places.filter { category == nil || $0.properties.category == category?.rawValue }
    }

    var visibleHotels: [HotelPin] {
      layer == .places || category != nil ? [] : hotels
    }
  }

  enum MapFocus: Equatable, Sendable {
    case governorate(SyrianGovernorate)
    /// A typed position, marked on the map.
    case point(PlacePoint)
    case place(Int, PlacePoint)

    var region: MKCoordinateRegion? {
      switch self {
      case .governorate(let governorate):
        // NOTE: the website frames the governorate's outline. The app has
        // only its centre, so it shows about 150 km around it.
        GovernorateFacts.all.first { $0.governorate == governorate }.map {
          MKCoordinateRegion(center: $0.center, span: MKCoordinateSpan(latitudeDelta: 1.4, longitudeDelta: 1.4))
        }
      case .point(let point), .place(_, let point):
        MKCoordinateRegion(
          center: CLLocationCoordinate2D(latitude: point.lat, longitude: point.lng),
          span: MKCoordinateSpan(latitudeDelta: 0.02, longitudeDelta: 0.02)
        )
      }
    }
  }

  enum Layer: String, CaseIterable, Sendable {
    case all, places, hotels

    var label: String {
      switch self {
      case .all: "الكل"
      case .places: "الأماكن"
      case .hotels: "الفنادق"
      }
    }
  }

  enum Selection: Hashable, Sendable {
    case place(Int)
    case hotel(Int)
  }

  static let placesKey = "places/map"
  static let hotelsKey = "hotels/map"

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case refresh
    case placesLoaded([PlacePin])
    case hotelsLoaded([HotelPin])
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding(\.layer), .binding(\.category):
        state.selection = nil
        return .none

      case .binding:
        return .none

      case .task:
        guard !state.hasLoaded, state.loading != .loading else { return .none }
        return load(&state, force: false)

      case .refresh:
        return load(&state, force: true)

      case .placesLoaded(let places):
        state.places = places
        state.hasLoaded = true
        state.loading = .idle
        return .none

      case .hotelsLoaded(let hotels):
        state.hotels = hotels
        return .none

      case .failed:
        if !state.hasLoaded {
          state.loading = .failed
        }
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool) -> Effect<Action> {
    state.loading = .loading
    return .merge(
      .cached(Self.placesKey, policy: .hourly, force: force, fetch: apiClient.placePins) { .placesLoaded($0) } failed: { .failed },
      // Hotels change only on a sync every two days.
      .cached(Self.hotelsKey, policy: .daily, force: force, fetch: apiClient.hotelPins) { .hotelsLoaded($0) } failed: { .hotelsLoaded([]) }
    )
  }
}

// MARK: - View

struct MishwarMapView: View {
  @Bindable var store: StoreOf<MishwarMapFeature>
  @State private var position: MapCameraPosition

  init(store: StoreOf<MishwarMapFeature>) {
    _store = Bindable(store)
    _position = State(initialValue: .region(store.focus?.region ?? .syria))
  }

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: !store.hasLoaded) {
      store.send(.refresh)
    } content: {
      Map(position: $position, selection: $store.selection) {
        ForEach(store.visiblePlaces, id: \.properties.id) { pin in
          if let coordinate = pin.geometry.coordinates.coordinate {
            let category = PlaceCategory(rawValue: pin.properties.category)
            Marker(pin.properties.name, systemImage: category?.systemImage ?? "mappin", coordinate: coordinate)
              .tint(.orange)
              .tag(MishwarMapFeature.Selection.place(pin.properties.id))
          }
        }
        ForEach(store.visibleHotels, id: \.properties.id) { pin in
          if let coordinate = pin.geometry.coordinates.coordinate {
            Marker(pin.properties.nameAr ?? pin.properties.name, systemImage: "bed.double.fill", coordinate: coordinate)
              .tint(.indigo)
              .tag(MishwarMapFeature.Selection.hotel(pin.properties.id))
          }
        }
        if case .point(let point) = store.focus {
          Marker("النقطة", systemImage: "scope", coordinate: CLLocationCoordinate2D(latitude: point.lat, longitude: point.lng))
            .tint(.gray)
        }
      }
      .mapStyle(.standard(pointsOfInterest: .excludingAll))
      .mapControls {
        MapUserLocationButton()
        MapCompass()
        MapScaleView()
      }
      .safeAreaInset(edge: .top) {
        VStack(spacing: 8) {
          Picker("العرض", selection: $store.layer) {
            ForEach(MishwarMapFeature.Layer.allCases, id: \.self) { layer in
              Text(layer.label).tag(layer)
            }
          }
          .pickerStyle(.segmented)
          if store.layer != .hotels {
            ScrollView(.horizontal, showsIndicators: false) {
              HStack(spacing: 8) {
                CategoryChip(title: "كل التصنيفات", selected: store.category == nil) { store.category = nil }
                ForEach(PlaceCategory.allCases, id: \.self) { category in
                  CategoryChip(title: category.labelAr, selected: store.category == category) {
                    store.category = store.category == category ? nil : category
                  }
                }
              }
              .padding(.vertical, 2)
            }
            // The bar's padding: chips scroll to the screen's edge.
            .chipRowBleed(12)
          }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(.bar)
      }
      .safeAreaInset(edge: .bottom) {
        if let selection = store.selection {
          MishwarPinCard(selection: selection, places: store.places, hotels: store.hotels)
            .padding(12)
            .transition(.move(edge: .bottom).combined(with: .opacity))
        }
      }
      .animation(.snappy, value: store.selection)
    }
    .navigationTitle("خريطة مشوار")
    .navigationBarTitleDisplayMode(.inline)
    .freshness(MishwarMapFeature.placesKey)
    .task { await store.send(.task).finish() }
  }
}

/// The chosen pin: its photo, name and kind, and a link to its page.
private struct MishwarPinCard: View {
  let selection: MishwarMapFeature.Selection
  let places: [PlacePin]
  let hotels: [HotelPin]

  var body: some View {
    switch selection {
    case .place(let id):
      if let pin = places.first(where: { $0.properties.id == id }) {
        let category = PlaceCategory(rawValue: pin.properties.category)
        card(
          title: pin.properties.name,
          subtitle: category?.labelAr ?? "مكان",
          imageURL: pin.properties.thumbUrl,
          symbol: category?.systemImage ?? "mappin",
          route: .place(PlaceDetailFeature.State(id: id, name: pin.properties.name))
        )
      }
    case .hotel(let id):
      if let pin = hotels.first(where: { $0.properties.id == id }) {
        let stars = pin.properties.starRating.map { String(repeating: "★", count: $0) }
        card(
          title: pin.properties.nameAr ?? pin.properties.name,
          subtitle: [pin.properties.cityAr ?? pin.properties.city, stars].compactMap(\.self).joined(separator: " · "),
          imageURL: pin.properties.thumbUrl,
          symbol: "bed.double.fill",
          route: .hotel(HotelDetailFeature.State(id: id, name: pin.properties.nameAr ?? pin.properties.name))
        )
      }
    }
  }

  private func card(title: String, subtitle: String, imageURL: String?, symbol: String, route: Route.State) -> some View {
    RouteLink(state: route) {
      HStack(spacing: 12) {
        RemoteImage(url: imageURL.flatMap(URL.init(string:)), size: 56, cornerRadius: 10, systemImage: symbol)
        VStack(alignment: .leading, spacing: 2) {
          Text(title).font(.headline).lineLimit(2)
          Text(subtitle).font(.subheadline).foregroundStyle(.secondary)
        }
        Spacer(minLength: 0)
        Image(systemName: "chevron.forward").foregroundStyle(.tertiary)
      }
      .padding(12)
      .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16))
    }
    .buttonStyle(.plain)
  }
}
