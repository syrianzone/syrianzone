import ComposableArchitecture
import SwiftUI

/// مشوار — places people found worth the trip (the web's /mishwar): a paged
/// list the server filters by governorate, category and search and sorts by
/// newest or most saved, twenty places a page. A governorate hub
/// (`/mishwar/hama[/food]`) is this list with its governorate chosen, and a
/// guide's contributions (`/mishwar?guide=7`) the list of their places.
/// Typed coordinates offer a jump to that point on the map, as the
/// website's search does.
@Reducer
struct PlacesFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient
  @Dependency(\.mishwarClient) private var mishwarClient
  @Dependency(\.continuousClock) private var clock

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var query: PlacesQuery
    /// The guide whose places these are; empty until known when a link
    /// carries only the id.
    var guideName = ""
    var searchText = ""
    var places: [PlaceSummary] = []
    var hasLoaded = false
    var lastPage = 1
    var total = 0
    var loading: LoadingState = .idle
    var loadingMore = false
    /// The first page is still on its way, perhaps after a saved copy was
    /// shown; a later page waits for it, so it can't land after and replace
    /// rows scrolled in meanwhile.
    var refreshing = false

    init(category: PlaceCategory? = nil, governorate: SyrianGovernorate? = nil, guide: Int? = nil, guideName: String = "") {
      query = PlacesQuery(category: category, governorate: governorate, guide: guide)
      self.guideName = guideName
    }

    /// The first page of each filter is kept for offline use.
    var cacheKey: String {
      "places?governorate=\(query.governorate?.rawValue ?? "")&category=\(query.category?.rawValue ?? "")&sort=\(query.sort.rawValue)"
        + (query.guide.map { "&guide=\($0)" } ?? "")
    }

    /// A typed position: the list stays unfiltered and offers the map.
    var typedPoint: PlacePoint? {
      MishwarRules.coordinates(in: searchText)
    }

    var hasMore: Bool {
      query.page < lastPage
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case retryTapped
    case categorySelected(PlaceCategory?)
    case governorateSelected(SyrianGovernorate?)
    case sortSelected(PlaceSort)
    case guideCleared
    case guideNamed(String)
    case reachedEnd
    case refreshFinished
    case loaded(PlacesPage)
    case failed
  }

  private enum CancelID {
    /// The first page (a refresh); never cancelled by scrolling.
    case load
    /// The next page.
    case more
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding(\.searchText):
        let search = state.typedPoint == nil ? state.searchText.trimmingCharacters(in: .whitespacesAndNewlines) : ""
        guard search != state.query.search else { return .none }
        state.query.search = search
        return reload(&state, debounce: true)

      case .binding:
        return .none

      case .task:
        guard !state.hasLoaded, state.loading != .loading else { return .none }
        let load = reload(&state, debounce: false)
        // A `?guide=` link carries only the id. The website looks the name
        // up in the same ranking.
        guard let id = state.query.guide, state.guideName.isEmpty else { return load }
        return .merge(load, .run { [mishwarClient] send in
          let guides = try await mishwarClient.guides(.submissions)
          await send(.guideNamed(guides.first { $0.userId == id }?.name ?? "مرشد"))
        } catch: { _, send in
          await send(.guideNamed("مرشد"))
        })

      case .retryTapped:
        return reload(&state, debounce: false, force: true)

      case .categorySelected(let category):
        guard category != state.query.category else { return .none }
        state.query.category = category
        return reload(&state, debounce: false)

      case .governorateSelected(let governorate):
        guard governorate != state.query.governorate else { return .none }
        state.query.governorate = governorate
        return reload(&state, debounce: false)

      case .sortSelected(let sort):
        guard sort != state.query.sort else { return .none }
        state.query.sort = sort
        return reload(&state, debounce: false)

      case .guideCleared:
        state.query.guide = nil
        state.guideName = ""
        return reload(&state, debounce: false)

      case .guideNamed(let name):
        state.guideName = name
        return .none

      case .reachedEnd:
        guard state.hasMore, !state.loadingMore, !state.refreshing, state.loading != .loading else { return .none }
        state.loadingMore = true
        state.query.page += 1
        return fetch(state.query, debounce: false, cacheKey: nil, force: false, id: .more)

      case .loaded(let page):
        let pagination = page.meta.pagination
        if pagination.currentPage <= 1 {
          state.places = page.data
        } else {
          let known = Set(state.places.map(\.id))
          state.places += page.data.filter { !known.contains($0.id) }
        }
        state.query.page = pagination.currentPage
        state.lastPage = pagination.lastPage
        state.total = pagination.total
        state.hasLoaded = true
        state.loading = .idle
        state.loadingMore = false
        return .none

      case .refreshFinished:
        state.refreshing = false
        return .none

      case .failed:
        state.refreshing = false
        if state.loadingMore {
          state.loadingMore = false
          state.query.page -= 1
        } else {
          state.loading = .failed
        }
        return .none
      }
    }
  }

  private func reload(_ state: inout State, debounce: Bool, force: Bool = false) -> Effect<Action> {
    state.query.page = 1
    state.loading = .loading
    state.refreshing = true
    state.loadingMore = false
    // A search isn't kept: what's worth having offline is the browsing.
    let key = state.query.search.isEmpty ? state.cacheKey : nil
    return .merge(.cancel(id: CancelID.more), fetch(state.query, debounce: debounce, cacheKey: key, force: force, id: .load))
  }

  /// A new filter cancels the first page in flight; the next page has its
  /// own id, so scrolling never cancels a refresh.
  private func fetch(_ query: PlacesQuery, debounce: Bool, cacheKey: String?, force: Bool, id: CancelID) -> Effect<Action> {
    .run { [apiClient, clock] send in
      if debounce {
        try await clock.sleep(for: .milliseconds(400))
      }
      let fetch: @Sendable () async throws -> PlacesPage = { try await apiClient.places(query) }
      if let cacheKey {
        for try await page in CachedLoad.values(cacheKey, policy: .hourly, force: force, fetch: fetch) {
          await send(.loaded(page))
        }
      } else {
        try await send(.loaded(fetch()))
      }
      if id == .load {
        await send(.refreshFinished)
      }
    } catch: { error, send in
      guard !(error is CancellationError) else { return }
      await send(.failed)
    }
    .cancellable(id: id, cancelInFlight: true)
  }
}

extension PlaceCategory {
  /// The web's labels (`resources/data/places.json`).
  var labelAr: String {
    switch self {
    case .historical: "تاريخي"
    case .natural: "طبيعي"
    case .cultural: "ثقافي"
    case .religious: "ديني"
    case .abandoned: "مهجور"
    case .viewpoint: "إطلالة"
    case .market: "سوق"
    case .food: "مأكولات"
    case .other: "آخر"
    }
  }

  var systemImage: String {
    switch self {
    case .historical: "building.columns.fill"
    case .natural: "tree.fill"
    case .cultural: "theatermasks.fill"
    case .religious: "building.2.fill"
    case .abandoned: "building.fill"
    case .viewpoint: "mountain.2.fill"
    case .market: "storefront.fill"
    case .food: "fork.knife"
    case .other: "mappin"
    }
  }
}

extension PlaceSort {
  var labelAr: String {
    switch self {
    case .newest: "الأحدث"
    case .popular: "الأكثر حفظاً"
    }
  }
}

// MARK: - View

struct PlacesView: View {
  @Bindable var store: StoreOf<PlacesFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: !store.hasLoaded) {
      store.send(.retryTapped)
    } content: {
      List {
        if let point = store.typedPoint {
          Section {
            RouteLink(state: Route.State.mishwarMap(MishwarMapFeature.State(focus: .point(point)))) {
              LabeledContent {
                Text(String(format: "%.5f, %.5f", point.lat, point.lng))
                  .monospacedDigit()
                  .environment(\.layoutDirection, .leftToRight)
              } label: {
                Label("الانتقال إلى النقطة", systemImage: "mappin.and.ellipse")
              }
            }
          }
        } else if store.query.guide != nil {
          Section {
            HStack {
              Label("الأماكن التي نشرها هذا المرشد", systemImage: "person.fill")
                .font(.subheadline)
                .foregroundStyle(.secondary)
              Spacer()
              Button("كل الأماكن") { store.send(.guideCleared) }
                .font(.subheadline)
            }
          }
        } else if store.query.governorate == nil, store.query.search.isEmpty {
          Section {
            MishwarShortcuts()
          }
          .chipRowSection()
        }
        Section {
          // A link can open the list on a category further along the row.
          ScrollViewReader { proxy in
            ScrollView(.horizontal, showsIndicators: false) {
              HStack(spacing: 8) {
                CategoryChip(title: "الكل", selected: store.query.category == nil) {
                  store.send(.categorySelected(nil))
                }
                ForEach(PlaceCategory.allCases, id: \.self) { category in
                  CategoryChip(title: category.labelAr, selected: store.query.category == category) {
                    store.send(.categorySelected(store.query.category == category ? nil : category))
                  }
                  .id(category)
                }
              }
              .padding(.vertical, 4)
            }
            .onAppear {
              if let category = store.query.category {
                proxy.scrollTo(category, anchor: .center)
              }
            }
          }
        }
        .chipRowSection()

        if store.loading == .failed {
          Button("تعذّر التحميل. إعادة المحاولة") { store.send(.retryTapped) }
        }

        Section {
          ForEach(store.places, id: \.id) { place in
            RouteLink(state: Route.State.place(PlaceDetailFeature.State(id: place.id, name: place.name))) {
              PlaceRow(place: place)
            }
          }
          if store.hasMore {
            ProgressView()
              .frame(maxWidth: .infinity)
              // Also once the refresh holding it back is done.
              .task(id: store.refreshing) { store.send(.reachedEnd) }
          }
        } header: {
          HStack {
            Text("\(store.total) مكاناً")
            Spacer()
            Menu {
              Picker("المحافظة", selection: Binding(
                get: { store.query.governorate },
                set: { store.send(.governorateSelected($0)) }
              )) {
                Text("كل المحافظات").tag(SyrianGovernorate?.none)
                ForEach(SyrianGovernorate.allCases) { governorate in
                  Text(governorate.nameAr).tag(Optional(governorate))
                }
              }
            } label: {
              Label(store.query.governorate?.nameAr ?? "المحافظة", systemImage: "map")
                .font(.footnote)
            }
            .textCase(nil)
            Menu {
              Picker("الترتيب", selection: Binding(
                get: { store.query.sort },
                set: { store.send(.sortSelected($0)) }
              )) {
                ForEach(PlaceSort.allCases, id: \.self) { sort in
                  Text(sort.labelAr).tag(sort)
                }
              }
            } label: {
              Label(store.query.sort.labelAr, systemImage: "arrow.up.arrow.down")
                .font(.footnote)
            }
            .textCase(nil)
          }
        }
      }
      .overlay {
        if store.places.isEmpty, store.loading == .idle {
          if store.query.search.isEmpty {
            ContentUnavailableView("لا أماكن في هذا التصنيف بعد", systemImage: "mappin.slash")
          } else {
            ContentUnavailableView.search(text: store.query.search)
          }
        } else if store.loading == .loading {
          ProgressView()
        }
      }
    }
    .searchable(text: $store.searchText, placement: .navigationBarDrawer(displayMode: .always), prompt: "ابحث عن مكان")
    .refreshable { await store.send(.retryTapped).finish() }
    .navigationTitle(title)
    .freshness(store.query.search.isEmpty ? store.cacheKey : nil)
    .task { await store.send(.task).finish() }
  }
}

extension PlacesView {
  fileprivate var title: String {
    if store.query.guide != nil {
      return "مساهمات \(store.guideName.isEmpty ? "المرشد" : store.guideName)"
    }
    return store.query.governorate.map { "مشوار \($0.nameAr)" } ?? "مشوار"
  }
}

/// The rest of Mishwar: adding a place, the map (with hotels), what's near,
/// the photo wall and the guides who added the places.
private struct MishwarShortcuts: View {
  var body: some View {
    ScrollView(.horizontal, showsIndicators: false) {
      HStack(spacing: 10) {
        shortcut("أضف مكاناً", "plus", .teal, .addPlace(AddPlaceFeature.State()))
        shortcut("الخريطة", "map.fill", .blue, .mishwarMap(MishwarMapFeature.State()))
        shortcut("بالقرب مني", "location.fill", .green, .nearbyPlaces(NearbyPlacesFeature.State()))
        shortcut("الصور", "photo.on.rectangle.angled", .purple, .placePhotos(PlacePhotosFeature.State()))
        shortcut("الفنادق", "bed.double.fill", .indigo, .hotels(HotelsFeature.State()))
        shortcut("الأدلّاء", "trophy.fill", .orange, .guides(GuidesFeature.State()))
      }
      .padding(.vertical, 2)
    }
  }

  private func shortcut(_ title: String, _ symbol: String, _ color: Color, _ route: Route.State) -> some View {
    RouteLink(state: route) {
      VStack(spacing: 6) {
        Image(systemName: symbol)
          .font(.title3)
          .foregroundStyle(.white)
          .frame(width: 48, height: 48)
          .background(color.gradient, in: RoundedRectangle(cornerRadius: 14))
        Text(title).font(.caption.weight(.medium)).foregroundStyle(.primary)
      }
      .frame(minWidth: 64)
    }
    .buttonStyle(.plain)
  }
}

private struct PlaceRow: View {
  let place: PlaceSummary

  var body: some View {
    let category = PlaceCategory(rawValue: place.category)
    ItemRow(
      title: place.name,
      subtitle: [category?.labelAr, place.savesCount > 0 ? "حفظه \(place.savesCount)" : nil]
        .compactMap(\.self)
        .joined(separator: " · "),
      detail: place.description,
      imageURL: place.thumbUrl.flatMap(URL.init(string:)),
      systemImage: category?.systemImage ?? "mappin"
    )
  }
}
