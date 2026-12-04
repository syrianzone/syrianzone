import ComposableArchitecture
import SwiftUI

extension SharedKey where Self == InMemoryKey<Int>.Default {
  /// The bookmark syncs started in this run of the app, in any reader
  /// window. Only the newest one's answer may change the list.
  static var quranSyncs: Self {
    Self[.inMemory("quranSyncs"), default: 0]
  }
}

extension SharedKey where Self == AppStorageKey<Int>.Default {
  /// The mushaf page the reader was last on.
  static var quranPage: Self {
    Self[.appStorage("quranPage"), default: 1]
  }

  /// The reader's text size, in percent of its default. Dynamic Type scales
  /// the result again.
  static var quranTextSize: Self {
    Self[.appStorage("quranTextSize"), default: 100]
  }
}

/// القرآن الكريم: the web's reader (/muslim/quran). One page of the Madina
/// mushaf per screen, turned right to left, two facing pages on a wide
/// window. The text ships with the app, so it reads offline.
@Reducer
struct QuranFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.quranClient) private var quranClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    @Shared(.quranPage) var lastPage
    @Shared(.quranTextSize) var textSize
    @Shared(.quranBookmarks) var bookmarks
    @Shared(.quranSyncs) var syncs
    @Shared(.account) var account
    var page = 1
    /// The ayah marked on its page: the one tapped, or the one a jump or a
    /// link asked for. Turning the page forgets it.
    var selection: AyahID?
    /// Counts the jumps: at each one the page brings the marked ayah on
    /// screen, which a tap on an ayah must not do.
    var jumps = 0
    /// Focus mode: the bars are hidden and the page has the screen.
    var isFocused = false
    var showsIndex = false
    var indexTab = QuranIndexTab.surahs
    var query = ""

    /// Opens where the reader was last, or at the place a link names.
    init(place: Mushaf.Place? = nil, index: QuranIndexTab? = nil, isFocused: Bool = false) {
      page = min(max(place?.page ?? lastPage, 1), Mushaf.pageCount)
      selection = place?.ayah
      self.isFocused = isFocused
      showsIndex = index != nil
      indexTab = index ?? .surahs
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    /// A sync ended: the account's list as it was read, the bookmarks it
    /// then took, the removals it then made, and its number in `syncs`.
    case bookmarksSynced(account: [QuranBookmark], uploaded: [AyahID], confirmed: [AyahID], sync: Int)
    /// The server refused the session: signed out, as in `AccountFeature`.
    case sessionEnded
    /// The pager came to rest on a page, or a button asked for one.
    case pageChanged(Int)
    case ayahTapped(AyahID)
    /// Saves the ayah, or removes its bookmark.
    case bookmarkTapped(AyahID)
    case indexTapped
    case focusTapped
    /// A step larger or smaller, in percent.
    case textSizeTapped(Int)
    /// A row of the index, or what the search field's text leads to.
    case placeChosen(Mushaf.Place)
  }

  // MARK: - Logic

  private enum CancelID { case sync }

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding:
        return .none

      case .task:
        // A link's page is where the reader is now, read or not.
        state.$lastPage.withLock { $0 = state.page }
        return sync(&state)

      case .bookmarksSynced(let account, let uploaded, let confirmed, let sync):
        let isNewest = sync == state.syncs
        state.$bookmarks.withLock { $0.merge(account: account, uploaded: uploaded, confirmed: confirmed, isNewest: isNewest) }
        return .none

      case .sessionEnded:
        state.$account.withLock { $0 = nil }
        return .none

      case .ayahTapped(let id):
        state.selection = state.selection == id ? nil : id
        return .none

      case .bookmarkTapped(let id):
        guard let page = Mushaf.shared.ayah(id)?.page else { return .none }
        // The page's juz, as the website stores it.
        let bookmark = QuranBookmark(surah: id.surah, ayah: id.ayah, page: page, juz: Mushaf.shared.juz(ofPage: page))
        let signedIn = state.account != nil
        state.$bookmarks.withLock { $0.toggle(bookmark, signedIn: signedIn) }
        return sync(&state)

      case .pageChanged(let page):
        state.page = page
        state.selection = nil
        state.$lastPage.withLock { $0 = page }
        return .none

      case .indexTapped:
        state.query = ""
        state.showsIndex = true
        return .none

      case .focusTapped:
        state.isFocused.toggle()
        return .none

      case .textSizeTapped(let step):
        state.$textSize.withLock { $0 = min(max($0 + step, QuranFont.sizes.lowerBound), QuranFont.sizes.upperBound) }
        return .none

      case .placeChosen(let place):
        state.page = place.page
        state.selection = place.ayah
        state.jumps += 1
        state.$lastPage.withLock { $0 = place.page }
        state.showsIndex = false
        state.query = ""
        return .none
      }
    }
  }

  /// Signed in, sends the account what changed here and takes what changed
  /// there. Nothing waits for it. A change made meanwhile starts it again,
  /// so the list it answers with is never older than the device's.
  private func sync(_ state: inout State) -> Effect<Action> {
    guard let user = state.account else { return .none }
    // Before any request: another account gets nothing of the last one's.
    state.$bookmarks.withLock { $0.adopt(owner: user.id) }
    let number = state.$syncs.withLock { $0 += 1; return $0 }
    return .run { [quranClient, bookmarks = state.bookmarks] send in
      let account = try await quranClient.bookmarks()
      var confirmed: [AyahID] = []
      for id in bookmarks.pendingRemovals where await (try? quranClient.remove(id)) != nil {
        confirmed.append(id)
      }
      var uploaded: [AyahID] = []
      // Oldest first, so the account lists them in this device's order.
      for bookmark in bookmarks.missing(from: account).reversed() where await (try? quranClient.save(bookmark)) != nil {
        uploaded.append(bookmark.id)
      }
      await send(.bookmarksSynced(account: account, uploaded: uploaded, confirmed: confirmed, sync: number))
    } catch: { error, send in
      // The device's copy stands. The next visit tries again.
      if error as? AccountError == .signedOut {
        await send(.sessionEnded)
      }
    }
    .cancellable(id: CancelID.sync, cancelInFlight: true)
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
                MushafPageView(store: store, page: page, step: step)
              }
            }
            .containerRelativeFrame(.horizontal)
          }
        }
        .scrollTargetLayout()
      }
      // One page a swipe, wherever the system puts its bars.
      .scrollTargetBehavior(.viewAligned(limitBehavior: .always))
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
      // A scroll view draws under the system's bars. On a phone with a bar
      // at its side, that would be the next page's text.
      .clipped()
    }
    // The pages cap their own width: the screen's margins would shift them.
    .contentMargins(.horizontal, 0, for: .scrollContent)
    .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
    .navigationTitle("القرآن الكريم")
    .navigationBarTitleDisplayMode(.inline)
    .toolbar {
      ToolbarItemGroup(placement: .primaryAction) {
        Button("الفهرس", systemImage: "list.bullet") { store.send(.indexTapped) }
        Menu("خيارات القراءة", systemImage: "textformat.size") {
          Section("حجم النص \(store.textSize)٪") {
            Button("تكبير النص", systemImage: "textformat.size.larger") { store.send(.textSizeTapped(10)) }
              .disabled(store.textSize >= QuranFont.sizes.upperBound)
            Button("تصغير النص", systemImage: "textformat.size.smaller") { store.send(.textSizeTapped(-10)) }
              .disabled(store.textSize <= QuranFont.sizes.lowerBound)
          }
          // Several steps in a row: the menu stays open between them.
          .menuActionDismissBehavior(.disabled)
          Button("وضع التركيز", systemImage: "arrow.up.left.and.arrow.down.right") { store.send(.focusTapped) }
        }
      }
    }
    .toolbarVisibility(store.isFocused ? .hidden : .visible, for: .navigationBar, .tabBar)
    // The way back, in the gap between the page's surah and its juz.
    .overlay(alignment: .top) {
      if store.isFocused {
        Button {
          store.send(.focusTapped)
        } label: {
          Image(systemName: "arrow.down.right.and.arrow.up.left")
            .font(.footnote)
            .frame(width: 44, height: 44)
            .background(.regularMaterial, in: Circle().inset(by: 6))
        }
        .accessibilityLabel("إلغاء وضع التركيز")
      }
    }
    .sheet(isPresented: $store.showsIndex) {
      QuranIndexView(store: store)
    }
    .safeAreaInset(edge: .bottom, spacing: 0) {
      if let id = store.selection {
        let saved = store.bookmarks.contains(id)
        HStack {
          Text("سورة \(Mushaf.shared.surahs[id.surah - 1].name)، الآية \(id.ayah)")
            .font(.subheadline.weight(.medium))
            .lineLimit(1)
          Spacer()
          Button(saved ? "إزالة العلامة" : "إضافة علامة", systemImage: saved ? "bookmark.fill" : "bookmark") {
            store.send(.bookmarkTapped(id))
          }
          .buttonStyle(.bordered)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .background(.bar)
      }
    }
    .sensoryFeedback(.selection, trigger: store.bookmarks.saved.count)
    // Again when someone signs in or out while the reader is open.
    .task(id: store.account?.id) { await store.send(.task).finish() }
  }
}
