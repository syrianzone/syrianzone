import ComposableArchitecture
import MapKit
import NukeUI
import SwiftUI

/// One place: its photos, what it is, where it is on the map (with a hand-off
/// to Maps for directions) and who added it.
@Reducer
struct PlaceDetailFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    let id: Int
    /// Shown as the title while the full record loads.
    var name: String
    var detail: PlaceDetail?
    var loading: LoadingState = .idle

    init(id: Int, name: String = "") {
      self.id = id
      self.name = name
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case retryTapped
    case loaded(PlaceDetail)
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.detail == nil, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let detail):
        state.loading = .idle
        state.detail = detail
        state.name = detail.name
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("places/\(state.id)", policy: .hourly, force: force) { [apiClient, id = state.id] in
      try await apiClient.place(id)
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

struct PlaceDetailView: View {
  let store: StoreOf<PlaceDetailFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.detail == nil) {
      store.send(.retryTapped)
    } content: {
      if let detail = store.detail {
        content(detail)
      }
    }
    .navigationTitle(store.name)
    .navigationBarTitleDisplayMode(.inline)
    .task { await store.send(.task).finish() }
  }

  private func content(_ place: PlaceDetail) -> some View {
    let category = PlaceCategory(rawValue: place.category)
    let coordinate = CLLocationCoordinate2D(latitude: place.lat, longitude: place.lng)
    return List {
      Section {
        PlacePhotos(photos: place.photos.sorted { $0.sort < $1.sort }, fallback: place.thumbUrl)
          .listRowInsets(EdgeInsets())
        VStack(alignment: .leading, spacing: 8) {
          Text(place.name).font(.title2.bold())
          if let category {
            Label(category.labelAr, systemImage: category.systemImage)
              .font(.subheadline)
              .foregroundStyle(.secondary)
          }
          if !place.description.isEmpty {
            Text(place.description)
          }
        }
        .padding(.vertical, 4)
      }

      Section("الموقع") {
        Map(initialPosition: .region(MKCoordinateRegion(
          center: coordinate,
          span: MKCoordinateSpan(latitudeDelta: 0.04, longitudeDelta: 0.04)
        ))) {
          Marker(place.name, systemImage: category?.systemImage ?? "mappin", coordinate: coordinate)
        }
        .frame(height: 220)
        .listRowInsets(EdgeInsets())
        .accessibilityLabel("خريطة موقع \(place.name)")

        Button {
          let item = MKMapItem(placemark: MKPlacemark(coordinate: coordinate))
          item.name = place.name
          item.openInMaps()
        } label: {
          Label("افتح في الخرائط", systemImage: "arrow.triangle.turn.up.right.diamond.fill")
        }
      }

      Section {
        HStack(spacing: 12) {
          RemoteImage(url: place.user.avatarUrl.flatMap(URL.init(string:)), size: 40, cornerRadius: 20, systemImage: "person.fill")
          VStack(alignment: .leading, spacing: 2) {
            Text(place.user.name).font(.body.weight(.medium))
            Text("المستوى \(place.user.level) · \(place.user.points) نقطة")
              .font(.caption)
              .foregroundStyle(.secondary)
          }
        }
        .accessibilityElement(children: .combine)
        if place.savesCount > 0 {
          Label("حفظه \(place.savesCount) من الزوّار", systemImage: "bookmark")
            .foregroundStyle(.secondary)
        }
      } header: {
        Text("أضافه")
      } footer: {
        if let created = place.createdAt {
          Text("أضيف في \(SyriaCalendar.label(created))")
        }
      }
    }
  }
}

/// The place's photos as a swipeable strip, or its thumbnail when it has none.
private struct PlacePhotos: View {
  let photos: [PlaceDetail.PhotosPayloadPayload]
  let fallback: String?

  var body: some View {
    let urls = photos.isEmpty ? [fallback].compactMap(\.self) : photos.map(\.displayUrl)
    if !urls.isEmpty {
      TabView {
        ForEach(urls, id: \.self) { url in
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
      .tabViewStyle(.page(indexDisplayMode: urls.count > 1 ? .automatic : .never))
      .frame(height: 260)
      .accessibilityLabel(urls.count > 1 ? "\(urls.count) صور" : "صورة المكان")
    }
  }
}
