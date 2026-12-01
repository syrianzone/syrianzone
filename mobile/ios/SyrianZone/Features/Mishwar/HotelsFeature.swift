import ComposableArchitecture
import MapKit
import NukeUI
import SwiftUI

/// Hotels, by city, as Mishwar's map lists them. The list is built from the
/// map's pins (about a hundred hotels, one cached request shared with the
/// map) instead of paging the hotels endpoint.
@Reducer
struct HotelsFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var hotels: [HotelPin] = []
    var loading: LoadingState = .idle
    var query = ""
    var city: String?

    /// Cities by how many hotels they have, in Arabic.
    var cities: [String] {
      Dictionary(grouping: hotels, by: \.cityLabel)
        .sorted { ($0.value.count, $1.key) > ($1.value.count, $0.key) }
        .map(\.key)
    }

    var sections: [(city: String, hotels: [HotelPin])] {
      let matching = hotels.filter { hotel in
        (city == nil || hotel.cityLabel == city)
          && (hotel.properties.name.matches(query) || hotel.properties.nameAr.nonEmpty?.matches(query) == true)
      }
      return cities.compactMap { city in
        let list = matching.filter { $0.cityLabel == city }
          .sorted { ($0.properties.starRating ?? 0, $1.displayName) > ($1.properties.starRating ?? 0, $0.displayName) }
        return list.isEmpty ? nil : (city: city, hotels: list)
      }
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case refresh
    case loaded([HotelPin])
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
        guard state.hotels.isEmpty, state.loading != .loading else { return .none }
        return load(&state, force: false)

      case .refresh:
        return load(&state, force: true)

      case .loaded(let hotels):
        state.loading = .idle
        state.hotels = hotels
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool) -> Effect<Action> {
    state.loading = .loading
    return .cached(MishwarMapFeature.hotelsKey, policy: .daily, force: force, fetch: apiClient.hotelPins) { .loaded($0) } failed: { .failed }
  }
}

extension HotelPin {
  var displayName: String {
    properties.nameAr.nonEmpty ?? properties.name
  }

  /// The Arabic city, folded so «حُمص» and «حمص» are one city.
  var cityLabel: String {
    let arabic = properties.cityAr.nonEmpty ?? properties.city
    return arabic.unicodeScalars.filter { !(0x064B...0x065F).contains($0.value) }.map(String.init).joined()
  }
}

// MARK: - View

struct HotelsView: View {
  @Bindable var store: StoreOf<HotelsFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.hotels.isEmpty) {
      store.send(.refresh)
    } content: {
      List {
        Section {
          ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
              CategoryChip(title: "كل المدن", selected: store.city == nil) { store.city = nil }
              ForEach(store.cities, id: \.self) { city in
                CategoryChip(title: city, selected: store.city == city) {
                  store.city = store.city == city ? nil : city
                }
              }
            }
            .padding(.vertical, 4)
          }
        }
        .chipRowSection()

        ForEach(store.sections, id: \.city) { section in
          Section("\(section.city) · \(section.hotels.count)") {
            ForEach(section.hotels, id: \.properties.id) { hotel in
              RouteLink(state: .hotel(HotelDetailFeature.State(id: hotel.properties.id, name: hotel.displayName))) {
                ItemRow(
                  title: hotel.displayName,
                  subtitle: hotel.properties.starRating.map { String(repeating: "★", count: $0) },
                  detail: hotel.displayName == hotel.properties.name ? nil : hotel.properties.name,
                  imageURL: hotel.properties.thumbUrl.flatMap(URL.init(string:)),
                  systemImage: "bed.double.fill"
                )
              }
            }
          }
        }
      }
      .overlay {
        if store.sections.isEmpty, !store.query.isEmpty {
          ContentUnavailableView.search(text: store.query)
        }
      }
      .searchable(text: $store.query, prompt: "ابحث عن فندق")
      .refreshable { await store.send(.refresh).finish() }
    }
    .navigationTitle("الفنادق")
    .freshness(MishwarMapFeature.hotelsKey)
    .task { await store.send(.task).finish() }
  }
}

// MARK: - Detail

/// One hotel: photos, stars and rating, address and contacts, amenities,
/// where it is, and the listing it comes from.
@Reducer
struct HotelDetailFeature: Sendable {
  @Dependency(\.apiClient) private var apiClient

  @ObservableState
  struct State: Equatable {
    let id: Int
    var name: String
    var detail: HotelDetail?
    var loading: LoadingState = .idle

    init(id: Int, name: String = "") {
      self.id = id
      self.name = name
    }

    var cacheKey: String {
      "hotels/\(id)"
    }
  }

  enum Action {
    case task
    case refresh
    case loaded(HotelDetail)
    case failed
  }

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.detail == nil, state.loading != .loading else { return .none }
        return load(&state, force: false)

      case .refresh:
        return load(&state, force: true)

      case .loaded(let detail):
        state.loading = .idle
        state.detail = detail
        state.name = detail.nameAr.nonEmpty ?? detail.name
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool) -> Effect<Action> {
    state.loading = .loading
    return .cached(state.cacheKey, policy: .daily, force: force) { [apiClient, id = state.id] in
      try await apiClient.hotel(id)
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

struct HotelDetailView: View {
  let store: StoreOf<HotelDetailFeature>
  @Environment(\.openURL) private var openURL

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.detail == nil) {
      store.send(.refresh)
    } content: {
      if let hotel = store.detail {
        content(hotel)
      }
    }
    .navigationTitle(store.name)
    .navigationBarTitleDisplayMode(.inline)
    .freshness(store.cacheKey)
    .task { await store.send(.task).finish() }
  }

  private func content(_ hotel: HotelDetail) -> some View {
    let coordinate = CLLocationCoordinate2D(latitude: hotel.lat, longitude: hotel.lng)
    let name = hotel.nameAr.nonEmpty ?? hotel.name
    return List {
      Section {
        if !hotel.images.isEmpty {
          TabView {
            ForEach(hotel.images, id: \.self) { url in
              LazyImage(url: URL(string: url)) { state in
                if let image = state.image {
                  image.resizable().scaledToFill()
                } else {
                  Color(.secondarySystemFill)
                }
              }
              .clipped()
            }
          }
          .tabViewStyle(.page(indexDisplayMode: hotel.images.count > 1 ? .automatic : .never))
          .frame(height: 240)
          .listRowInsets(EdgeInsets())
          .accessibilityLabel("صور الفندق")
        }
        VStack(alignment: .leading, spacing: 6) {
          Text(name).font(.title2.bold())
          if hotel.nameAr != nil {
            Text(hotel.name).font(.subheadline).foregroundStyle(.secondary)
          }
          HStack(spacing: 8) {
            if let stars = hotel.starRating, stars > 0 {
              Text(String(repeating: "★", count: stars))
                .foregroundStyle(.yellow)
                .accessibilityLabel("\(stars) نجوم")
            }
            if let rating = hotel.rating, rating > 0 {
              Text("التقييم \(rating.formatted(.number.precision(.fractionLength(1)))) (\(hotel.reviewCount))")
                .font(.subheadline)
                .foregroundStyle(.secondary)
            }
          }
          if let description = hotel.descriptionAr.nonEmpty ?? hotel.description.nonEmpty {
            Text(description).font(.subheadline)
          }
        }
        .padding(.vertical, 4)
      }

      Section("التواصل") {
        InfoRow("المدينة", hotel.cityAr.nonEmpty ?? hotel.city)
        InfoRow("العنوان", hotel.addressAr.nonEmpty ?? hotel.address)
        if let phone = hotel.phone.nonEmpty, let url = URL(string: "tel:\(phone.filter { $0.isNumber || $0 == "+" })") {
          Button { openURL(url) } label: {
            LabeledContent("الهاتف") { Text(phone).environment(\.layoutDirection, .leftToRight) }
          }
        }
        if let email = hotel.email.nonEmpty, let url = URL(string: "mailto:\(email)") {
          Button { openURL(url) } label: { LabeledContent("البريد", value: email) }
        }
      }

      let amenities = amenities(hotel)
      if !amenities.isEmpty {
        Section("المرافق") {
          FlowTags(tags: amenities)
        }
      }

      Section("الموقع") {
        Map(initialPosition: .region(MKCoordinateRegion(center: coordinate, span: MKCoordinateSpan(latitudeDelta: 0.02, longitudeDelta: 0.02)))) {
          Marker(name, systemImage: "bed.double.fill", coordinate: coordinate).tint(.indigo)
        }
        .frame(height: 200)
        .listRowInsets(EdgeInsets())
        .accessibilityLabel("خريطة موقع \(name)")
        Button {
          MapsHandoff.open(coordinate, name: name)
        } label: {
          Label("افتح في الخرائط", systemImage: "arrow.triangle.turn.up.right.diamond.fill")
        }
      }

      if let source = URL(string: hotel.sourceUrl) {
        Section {
          Button { openURL(source) } label: {
            Label("صفحة الفندق في هلا سوريا", systemImage: "arrow.up.forward.square")
          }
        } footer: {
          Text("بيانات الفنادق من موقع هلا سوريا، وتُحدَّث كل يومين.")
        }
      }
    }
  }

  private func amenities(_ hotel: HotelDetail) -> [String] {
    [
      (hotel.hasRestaurant, "مطعم"),
      (hotel.hasSwimmingPool, "مسبح"),
      (hotel.hasSpa, "سبا"),
      (hotel.hasFitnessCenter, "نادٍ رياضي"),
      (hotel.hasParking, "موقف سيارات"),
      (hotel.hasAirportShuttle, "نقل من المطار"),
      (hotel.hasBar, "بار"),
      (hotel.hasRoomService, "خدمة الغرف")
    ].filter(\.0).map(\.1)
  }
}
