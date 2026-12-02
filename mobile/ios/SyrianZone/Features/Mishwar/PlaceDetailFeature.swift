import ComposableArchitecture
import MapKit
import NukeUI
import SwiftUI
import UIKit

/// One place: its photos, what it is, where it is on the map (with a hand-off
/// to Maps for directions), who added it, the places near it, and, signed
/// in, a report or a suggested edit for the moderators.
@Reducer
struct PlaceDetailFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.mishwarClient) private var mishwarClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    let id: Int
    /// Shown as the title while the full record loads.
    var name: String
    var detail: PlaceDetail?
    var nearby: [NearbyPlace] = []
    var loading: LoadingState = .idle
    @Presents var feedback: PlaceFeedbackFeature.State?
    @Shared(.account) var account

    init(id: Int, name: String = "") {
      self.id = id
      self.name = name
    }

    /// Signed in, the answer can hold the owner's own pending place, so it
    /// is kept per account.
    var cacheKey: String {
      account.map { "places/\(id)?user=\($0.id)" } ?? "places/\(id)"
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case retryTapped
    case loaded(PlaceDetail)
    case failed
    case sessionEnded
    case nearbyLoaded([NearbyPlace])
    case feedbackTapped(PlaceFeedbackFeature.State.Kind)
    case feedback(PresentationAction<PlaceFeedbackFeature.Action>)
  }

  private enum CancelID {
    case load
    case nearby
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        // After a move to another stack, the nearby request may have ended
        // with the old screen.
        if let detail = state.detail {
          return state.nearby.isEmpty ? loadNearby(detail) : .none
        }
        guard state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let detail):
        state.loading = .idle
        state.detail = detail
        state.name = detail.name
        return state.nearby.isEmpty ? loadNearby(detail) : .none

      case .failed:
        state.loading = .failed
        return .none

      case .sessionEnded:
        // The server refused the account's token: forget the account, as
        // AccountFeature does, and load the public page.
        state.$account.withLock { $0 = nil }
        return load(&state)

      case .nearbyLoaded(let places):
        state.nearby = Array(places.filter { $0.id != state.id }.prefix(6))
        return .none

      case .feedbackTapped(let kind):
        guard let detail = state.detail else { return .none }
        state.feedback = PlaceFeedbackFeature.State(kind: kind, place: detail)
        return .none

      case .feedback:
        return .none
      }
    }
    .ifLet(\.$feedback, action: \.feedback) { PlaceFeedbackFeature() }
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .run { [mishwarClient, key = state.cacheKey, id = state.id, signedIn = state.account != nil] send in
      let fetch: @Sendable () async throws -> PlaceDetail = { try await mishwarClient.place(id, signedIn) }
      for try await detail in CachedLoad.values(key, policy: .hourly, force: force, fetch: fetch) {
        await send(.loaded(detail))
      }
    } catch: { error, send in
      if let error = error as? AccountError, error == .signedOut || error == .banned {
        await send(.sessionEnded)
      } else if !(error is CancellationError) {
        await send(.failed)
      }
    }
    .cancellable(id: CancelID.load, cancelInFlight: true)
  }

  /// The website's place page lists up to six places within 15 km; the
  /// nearby search keeps the server's 2 km.
  private func loadNearby(_ detail: PlaceDetail) -> Effect<Action> {
    .cached("places/\(detail.id)/nearby?radius=15", policy: .hourly) { [mishwarClient] in
      try await mishwarClient.nearby(PlacePoint(lat: detail.lat, lng: detail.lng), 15)
    } loaded: {
      .nearbyLoaded($0)
    } failed: {
      .nearbyLoaded([])
    }
    .cancellable(id: CancelID.nearby, cancelInFlight: true)
  }
}

// MARK: - View

struct PlaceDetailView: View {
  @Bindable var store: StoreOf<PlaceDetailFeature>
  @Shared(.account) private var account
  @Environment(\.openWebPage) private var openWebPage
  @State private var photoIndex = 0
  @State private var showsPhotos = false
  @State private var copied = false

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
    .sheet(item: $store.scope(state: \.feedback, action: \.feedback)) { store in
      PlaceFeedbackView(store: store)
    }
    .task { await store.send(.task).finish() }
  }

  private func content(_ place: PlaceDetail) -> some View {
    let category = PlaceCategory(rawValue: place.category)
    let coordinate = CLLocationCoordinate2D(latitude: place.lat, longitude: place.lng)
    let photos = place.photos.isEmpty ? [place.thumbUrl].compactMap(\.self) : place.photos.sorted { $0.sort < $1.sort }.map(\.displayUrl)
    return List {
      Section {
        if !photos.isEmpty {
          PlacePhotos(urls: photos, index: $photoIndex) { showsPhotos = true }
            .listRowInsets(EdgeInsets())
        }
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

        NavigationLink(state: Route.State.mishwarMap(MishwarMapFeature.State(focus: .place(place.id, PlacePoint(lat: place.lat, lng: place.lng))))) {
          Label("افتحه على خريطة مشوار", systemImage: "map")
        }
        Button {
          MapsHandoff.open(coordinate, name: place.name)
        } label: {
          Label("افتح في الخرائط", systemImage: "arrow.triangle.turn.up.right.diamond.fill")
        }
        Button {
          UIPasteboard.general.string = "\(place.lat), \(place.lng)"
          copied = true
        } label: {
          LabeledContent("الإحداثيات") {
            HStack(spacing: 8) {
              Text(String(format: "%.5f, %.5f", place.lat, place.lng))
                .monospacedDigit()
                .environment(\.layoutDirection, .leftToRight)
              Image(systemName: copied ? "checkmark" : "doc.on.doc")
            }
          }
        }
        .accessibilityHint(copied ? "تم نسخ الإحداثيات" : "نسخ الإحداثيات")
        .sensoryFeedback(.success, trigger: copied) { _, copied in copied }
        .task(id: copied) {
          guard copied else { return }
          try? await Task.sleep(for: .seconds(1.5))
          copied = false
        }
      }

      Section {
        HStack(spacing: 12) {
          RemoteImage(url: place.user.avatarUrl.flatMap(URL.init(string:)), size: 40, cornerRadius: 20, systemImage: "person.fill")
          VStack(alignment: .leading, spacing: 2) {
            Text(place.user.name).font(.body.weight(.medium))
            Text("\(MishwarRules.rankName(level: place.user.level)) · \(place.user.points) نقطة")
              .font(.caption)
              .foregroundStyle(.secondary)
          }
        }
        .accessibilityElement(children: .combine)
        NavigationLink(state: Route.State.places(PlacesFeature.State(guide: place.user.id, guideName: place.user.name))) {
          Label("عرض مساهمات المرشد", systemImage: "person.crop.rectangle.stack")
        }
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

      if !store.nearby.isEmpty {
        Section("أماكن قريبة") {
          ForEach(store.nearby, id: \.id) { nearby in
            let category = PlaceCategory(rawValue: nearby.category)
            NavigationLink(state: Route.State.place(PlaceDetailFeature.State(id: nearby.id, name: nearby.name))) {
              ItemRow(
                title: nearby.name,
                subtitle: [category?.labelAr, MishwarRules.distance(meters: nearby.distanceM)].compactMap(\.self).joined(separator: " · "),
                imageURL: nearby.thumbUrl.flatMap(URL.init(string:)),
                systemImage: category?.systemImage ?? "mappin"
              )
            }
          }
        }
      }

      if place.status == "approved" {
        feedback(place)
      }
    }
    .fullScreenCover(isPresented: $showsPhotos) {
      PlacePhotoViewer(urls: photos, index: $photoIndex)
    }
  }

  /// Signed out, the section says what signing in unlocks. A build that
  /// cannot sign in (CI, no Google client) sends the person to the website.
  private func feedback(_ place: PlaceDetail) -> some View {
    Section {
      if account != nil {
        Button {
          store.send(.feedbackTapped(.edit))
        } label: {
          Label("اقتراح تعديل", systemImage: "square.and.pencil")
        }
        Button {
          store.send(.feedbackTapped(.report))
        } label: {
          Label("إبلاغ عن المكان", systemImage: "flag")
        }
      } else if GoogleOAuth.configured == nil, let url = Site.url(place.url) {
        Button {
          openWebPage(url)
        } label: {
          Label("اقتراح تعديل أو إبلاغ من الموقع", systemImage: "safari")
        }
      }
    } footer: {
      if account == nil {
        Text(GoogleOAuth.configured == nil
          ? "يحتاج اقتراح التعديل والإبلاغ إلى تسجيل الدخول، وهو غير متاح في هذه النسخة من التطبيق."
          : "سجّل الدخول من الإعدادات لتقترح تعديلاً على هذا المكان أو تبلّغ عنه، فيراجعه فريق الإشراف.")
      }
    }
  }
}

/// The place's photos as a swipeable strip; a tap opens them full screen.
private struct PlacePhotos: View {
  let urls: [String]
  @Binding var index: Int
  let open: () -> Void

  var body: some View {
    TabView(selection: $index) {
      ForEach(Array(urls.enumerated()), id: \.offset) { offset, url in
        LazyImage(url: URL(string: url)) { state in
          if let image = state.image {
            image.resizable().scaledToFill()
          } else {
            Color(.secondarySystemFill)
          }
        }
        .clipped()
        .contentShape(.rect)
        .onTapGesture(perform: open)
        .tag(offset)
      }
    }
    .tabViewStyle(.page(indexDisplayMode: urls.count > 1 ? .automatic : .never))
    .frame(height: 260)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(urls.count > 1 ? "\(urls.count) صور" : "صورة المكان")
    .accessibilityAddTraits(.isButton)
    .accessibilityAction(.default, open)
  }
}

/// The photos one at a time, whole, on black, as the website's lightbox.
private struct PlacePhotoViewer: View {
  let urls: [String]
  @Binding var index: Int
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    TabView(selection: $index) {
      ForEach(Array(urls.enumerated()), id: \.offset) { offset, url in
        LazyImage(url: URL(string: url)) { state in
          if let image = state.image {
            image.resizable().scaledToFit()
          } else {
            ProgressView().tint(.white)
          }
        }
        .tag(offset)
        .accessibilityLabel("الصورة \(offset + 1) من \(urls.count)")
      }
    }
    .tabViewStyle(.page(indexDisplayMode: .never))
    .background(.black)
    .overlay(alignment: .top) {
      HStack {
        if urls.count > 1 {
          Text("\(index + 1)/\(urls.count)")
            .monospacedDigit()
            .environment(\.layoutDirection, .leftToRight)
        }
        Spacer()
        Button {
          dismiss()
        } label: {
          Image(systemName: "xmark.circle.fill")
            .font(.title)
            .frame(width: 44, height: 44)
        }
        .accessibilityLabel("إغلاق")
      }
      .foregroundStyle(.white)
      .padding(.horizontal, 16)
    }
  }
}
