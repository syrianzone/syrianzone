import ComposableArchitecture
import SwiftUI

/// مشوار — places people found worth the trip (the web's /mishwar): a paged
/// list the server filters by category and search and sorts by newest or
/// most saved, twenty places a page.
@Reducer
struct PlacesFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient
  @Dependency(\.continuousClock) private var clock

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var query: PlacesQuery
    var searchText = ""
    var places: [PlaceSummary] = []
    var hasLoaded = false
    var lastPage = 1
    var total = 0
    var loading: LoadingState = .idle
    var loadingMore = false

    init(category: PlaceCategory? = nil) {
      query = PlacesQuery(category: category)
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
    case sortSelected(PlaceSort)
    case reachedEnd
    case loaded(PlacesPage)
    case failed
  }

  private enum CancelID {
    case load
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding(\.searchText):
        let search = state.searchText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard search != state.query.search else { return .none }
        state.query.search = search
        return reload(&state, debounce: true)

      case .binding:
        return .none

      case .task:
        guard !state.hasLoaded, state.loading != .loading else { return .none }
        return reload(&state, debounce: false)

      case .retryTapped:
        return reload(&state, debounce: false)

      case .categorySelected(let category):
        guard category != state.query.category else { return .none }
        state.query.category = category
        return reload(&state, debounce: false)

      case .sortSelected(let sort):
        guard sort != state.query.sort else { return .none }
        state.query.sort = sort
        return reload(&state, debounce: false)

      case .reachedEnd:
        guard state.hasMore, !state.loadingMore, state.loading != .loading else { return .none }
        state.loadingMore = true
        state.query.page += 1
        return fetch(state.query, debounce: false)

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

      case .failed:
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

  private func reload(_ state: inout State, debounce: Bool) -> Effect<Action> {
    state.query.page = 1
    state.loading = .loading
    state.loadingMore = false
    return fetch(state.query, debounce: debounce)
  }

  /// One request at a time: a new filter cancels the page in flight.
  private func fetch(_ query: PlacesQuery, debounce: Bool) -> Effect<Action> {
    .run { [apiClient, clock] send in
      if debounce {
        try await clock.sleep(for: .milliseconds(400))
      }
      try await send(.loaded(apiClient.places(query)))
    } catch: { error, send in
      guard !(error is CancellationError) else { return }
      await send(.failed)
    }
    .cancellable(id: CancelID.load, cancelInFlight: true)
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
        .listRowInsets(EdgeInsets(top: 4, leading: 12, bottom: 4, trailing: 12))

        if store.loading == .failed {
          Button("تعذّر التحميل. إعادة المحاولة") { store.send(.retryTapped) }
        }

        Section {
          ForEach(store.places, id: \.id) { place in
            NavigationLink(state: Route.State.place(PlaceDetailFeature.State(id: place.id, name: place.name))) {
              PlaceRow(place: place)
            }
          }
          if store.hasMore {
            ProgressView()
              .frame(maxWidth: .infinity)
              .onAppear { store.send(.reachedEnd) }
          }
        } header: {
          HStack {
            Text("\(store.total) مكاناً")
            Spacer()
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
    .navigationTitle("مشوار")
    .task { await store.send(.task).finish() }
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
