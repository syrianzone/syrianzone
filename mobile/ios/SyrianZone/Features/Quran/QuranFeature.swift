import ComposableArchitecture
import SwiftUI

extension SharedKey where Self == AppStorageKey<Int>.Default {
  /// The mushaf page the reader was last on.
  static var quranPage: Self {
    Self[.appStorage("quranPage"), default: 1]
  }
}

/// القرآن الكريم: the web's reader (/muslim/quran). One page of the Madina
/// mushaf per screen, turned right to left, two facing pages on a wide
/// window. The text ships with the app, so it reads offline.
@Reducer
struct QuranFeature: Sendable {
  // MARK: - State

  @ObservableState
  struct State: Equatable {
    @Shared(.quranPage) var lastPage
    var page = 1
    /// The ayah marked on its page: the one a jump or a link asked for.
    /// Turning the page forgets it.
    var selection: AyahID?
    var showsIndex = false
    var indexTab = QuranIndexTab.surahs
    var query = ""

    /// Opens where the reader was last, or at the place a link names.
    init(place: Mushaf.Place? = nil, index: QuranIndexTab? = nil) {
      page = min(max(place?.page ?? lastPage, 1), Mushaf.pageCount)
      selection = place?.ayah
      showsIndex = index != nil
      indexTab = index ?? .surahs
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    /// The pager came to rest on a page, or a button asked for one.
    case pageChanged(Int)
    case indexTapped
    /// A row of the index, or what the search field's text leads to.
    case placeChosen(Mushaf.Place)
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding:
        return .none

      case .pageChanged(let page):
        state.page = page
        state.selection = nil
        state.$lastPage.withLock { $0 = page }
        return .none

      case .indexTapped:
        state.query = ""
        state.showsIndex = true
        return .none

      case .placeChosen(let place):
        state.page = place.page
        state.selection = place.ayah
        state.$lastPage.withLock { $0 = place.page }
        state.showsIndex = false
        state.query = ""
        return .none
      }
    }
  }
}

// MARK: - View

struct QuranView: View {
  @Bindable var store: StoreOf<QuranFeature>
  @State private var width: CGFloat = 0
  /// The page the pager rests on, as the scroll view reports it.
  @State private var shown: Int?

  /// Two facing pages once each gets a phone's width.
  private var step: Int {
    width >= 700 ? 2 : 1
  }

  /// The first page on screen: with two facing pages, the odd one.
  private var first: Int {
    store.page - (store.page - 1) % step
  }

  var body: some View {
    ScrollViewReader { proxy in
      ScrollView(.horizontal) {
        LazyHStack(spacing: 0) {
          ForEach(Array(stride(from: 1, through: Mushaf.pageCount, by: step)), id: \.self) { start in
            HStack(spacing: 0) {
              ForEach(start..<min(start + step, Mushaf.pageCount + 1), id: \.self) { page in
                MushafPageView(page: page, step: step, selection: store.selection) { store.send(.pageChanged($0)) }
              }
            }
            .containerRelativeFrame(.horizontal)
          }
        }
        .scrollTargetLayout()
      }
      .scrollTargetBehavior(.paging)
      // The page under the middle of the screen, so a swipe names its page
      // halfway through and not on its last frame.
      .scrollPosition(id: $shown, anchor: .center)
      .scrollIndicators(.hidden)
      // Only a swipe turns the page here: folding the phone moves the
      // content too, and must not.
      .onScrollPhaseChange { old, phase in
        if phase == .idle, old != .animating, let shown, shown != first {
          store.send(.pageChanged(shown))
        }
      }
      .onChange(of: first) {
        if shown != first {
          proxy.scrollTo(first)
        }
      }
      // The first layout, and every width after it: pages are as wide as
      // the window, so the offset of a page moves with it.
      .onChange(of: width) { proxy.scrollTo(first) }
    }
    // The pages cap their own width: the screen's margins would shift them.
    .contentMargins(.horizontal, 0, for: .scrollContent)
    .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
    .navigationTitle("القرآن الكريم")
    .navigationBarTitleDisplayMode(.inline)
    .toolbar {
      ToolbarItem(placement: .primaryAction) {
        Button("الفهرس", systemImage: "list.bullet") { store.send(.indexTapped) }
      }
    }
    .sheet(isPresented: $store.showsIndex) {
      QuranIndexView(store: store)
    }
  }
}
