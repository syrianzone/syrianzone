import ComposableArchitecture
import CoreLocation
import SwiftUI

extension SharedKey where Self == FileStorageKey<BoardDocument?>.Default {
  /// The person's boards, in the website's document format. nil until the
  /// first edit: an untouched board is the seeded one and is never stored, so
  /// it can never pass for newer than a board the person made elsewhere.
  static var boardDocument: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "board.json")), default: nil]
  }
}

/// لوح: the person's own board (the web's /board): widgets on a grid, kept
/// on the device in the document format the website reads and writes. The
/// widgets that show something from the server ask through here, one request
/// a question, each through the offline cache.
@Reducer
struct BoardFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient
  @Dependency(\.boardClient) private var boardClient
  @Dependency(\.location) private var location
  @Dependency(\.date.now) private var now
  @Dependency(\.uuid) private var uuid

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    @Shared(.boardDocument) var stored
    /// The app's own governorate and prayer method (the Roznama's), which a
    /// prayer widget follows until its settings pin others.
    @Shared(.roznamaGovernorate) var governorate
    @Shared(.prayerMethod) var prayerMethod
    /// The last edit was refused: it would have made the document larger
    /// than an account stores.
    var isFull = false
    /// What the server answered, by question.
    var slots: [BoardQuery: Slot] = [:]
    /// Asked for by the nearby places widget, and kept for this visit only.
    var position: BoardPosition?
    var locating = LoadingState.idle

    var document: BoardDocument {
      stored ?? BoardWidgets.seeded
    }

    func query(for widget: BoardWidget, day: String) -> BoardQuery? {
      BoardQuery(widget, day: day, governorate: governorate, method: prayerMethod, position: position)
    }

    /// Requests cut off when the screen moved to another stack are asked
    /// again when it appears there.
    mutating func abandonInFlight() {
      for query in slots.keys {
        slots[query]?.loading.abandonInFlight()
      }
      locating.abandonInFlight()
    }
  }

  struct Slot: Equatable {
    var data: BoardData?
    var loading = LoadingState.idle
  }

  // MARK: - Action

  enum Action {
    /// A widget with this question is on screen.
    case widgetAppeared(BoardQuery)
    case retryTapped(BoardQuery)
    case refresh
    case loaded(BoardQuery, BoardData)
    case loadFinished(BoardQuery)
    case failed(BoardQuery)
    case locateTapped
    case located(BoardPosition)
    case locationFailed
    case dashboardSelected(String)
    case dashboardAdded
    case dashboardRenamed(String)
    case dashboardRemoved
    /// A widget type from the gallery, by its id.
    case widgetAdded(String)
    case widgetRemoved(String)
    case widgetMoved(String, to: String)
    case widgetResized(String, BoardSize)
    case widgetConfigured(String, [String: BoardJSON])
  }

  private enum CancelID: Hashable {
    case load(BoardQuery)
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .widgetAppeared(let query):
        guard state.slots[query]?.loading != .loading else { return .none }
        return load(query, &state)

      case .retryTapped(let query):
        return load(query, &state, force: true)

      case .refresh:
        let day = SyriaCalendar.isoDay(now)
        let queries = Set(state.document.active.widgets.compactMap { state.query(for: $0, day: day) })
        var effects: [Effect<Action>] = []
        for query in queries {
          effects.append(load(query, &state, force: true))
        }
        return .merge(effects)

      case .loaded(let query, let data):
        state.slots[query, default: Slot()].data = data
        return .none

      case .loadFinished(let query):
        state.slots[query]?.loading = .idle
        return .none

      case .failed(let query):
        state.slots[query]?.loading = .failed
        return .none

      case .locateTapped:
        guard state.locating != .loading else { return .none }
        state.locating = .loading
        return .run { [location] send in
          let coordinate = try await location.current()
          await send(.located(BoardPosition(latitude: coordinate.latitude, longitude: coordinate.longitude)))
        } catch: { _, send in
          await send(.locationFailed)
        }

      case .located(let position):
        state.locating = .idle
        state.position = position
        return .none

      case .locationFailed:
        state.locating = .failed
        return .none

      case .dashboardSelected(let id):
        edit(&state) { $0.selectDashboard(id) }

      case .dashboardAdded:
        let id = newID("d")
        edit(&state) { $0.addDashboard(named: "لوحة جديدة", id: id) }

      case .dashboardRenamed(let name):
        let id = state.document.activeId
        edit(&state) { $0.renameDashboard(id, to: name) }

      case .dashboardRemoved:
        let id = state.document.activeId
        edit(&state) { $0.removeDashboard(id) }

      case .widgetAdded(let type):
        guard let definition = BoardWidgets.definition(type) else { return .none }
        let id = newID("w")
        edit(&state) { $0.addWidget(definition, id: id) }

      case .widgetRemoved(let id):
        edit(&state) { $0.removeWidget(id) }

      case .widgetMoved(let id, let target):
        edit(&state) { $0.moveWidget(id, to: target) }

      case .widgetResized(let id, let size):
        edit(&state) { $0.resizeWidget(id, to: size) }

      case .widgetConfigured(let id, let patch):
        edit(&state) { $0.configureWidget(id, patch) }
      }
      return .none
    }
  }

  /// The saved answer at once, then the server's when the saved one is old.
  private func load(_ query: BoardQuery, _ state: inout State, force: Bool = false) -> Effect<Action> {
    state.slots[query, default: Slot()].loading = .loading
    return Effect.cached(query.cacheKey, policy: query.policy, force: force) { [apiClient, boardClient] in
      try await query.fetch(apiClient, boardClient)
    } loaded: {
      .loaded(query, $0)
    } failed: {
      .failed(query)
    } finished: {
      .loadFinished(query)
    }
    .cancellable(id: CancelID.load(query), cancelInFlight: true)
  }

  /// One edit: stamped and stored, unless it changed nothing or would grow
  /// the document past what an account stores (a board the website could
  /// not save is not one the app should make).
  private func edit(_ state: inout State, _ change: (inout BoardDocument) -> Void) {
    let before = state.document
    var document = before
    change(&document)
    guard document != before else { return }
    document.updatedAt = BoardDocument.stamp(now)
    state.isFull = !document.fitsAccount && document.requestBody.count > before.requestBody.count
    if !state.isFull {
      let edited = document
      state.$stored.withLock { $0 = edited }
    }
  }

  /// `w_3f9a1c2e`, in the shape of the website's ids.
  private func newID(_ prefix: String) -> String {
    "\(prefix)_\(uuid().uuidString.prefix(8).lowercased())"
  }
}

// MARK: - View

struct BoardView: View {
  let store: StoreOf<BoardFeature>
  @State private var isEditing = false
  /// The website's 76 pixel row, growing with the text size.
  @ScaledMetric(relativeTo: .body) private var rowHeight: CGFloat = 76

  var body: some View {
    let document = store.document
    // Once a minute is enough for the day and the next prayer; the clock and
    // the timer tick inside their own cards.
    TimelineView(.everyMinute) { context in
      ScrollView {
        VStack(alignment: .leading, spacing: 12) {
          if store.isFull {
            Label("بلغت اللوحة أكبر حجم يحفظه الحساب. احذف نصاً أو ويدجت لتضيف غيره.", systemImage: "exclamationmark.triangle.fill")
              .font(.footnote)
              .foregroundStyle(.orange)
          }
          if document.dashboards.count > 1 {
            ScrollView(.horizontal) {
              HStack(spacing: 8) {
                ForEach(document.dashboards) { dashboard in
                  CategoryChip(title: dashboard.name, selected: dashboard.id == document.activeId) {
                    store.send(.dashboardSelected(dashboard.id))
                  }
                }
              }
            }
            .scrollIndicators(.hidden)
            .chipRowBleed(16)
          }
          if document.active.widgets.isEmpty {
            ContentUnavailableView {
              Label("اللوحة فارغة", systemImage: "rectangle.3.group")
            } description: {
              Text("أضف ما تريد أن تراه كل يوم: الطقس، مواقيت الصلاة، مهامك، الأخبار.")
            } actions: {
              Button("إضافة ويدجت", systemImage: "plus") { isEditing = true }
                .buttonStyle(.borderedProminent)
                .labelStyle(.titleAndIcon)
            }
          } else {
            BoardGrid(sizes: document.active.widgets.map { BoardSize(w: $0.w, h: $0.h) }, rowHeight: rowHeight) {
              ForEach(document.active.widgets) { widget in
                BoardWidgetView(store: store, widget: widget, now: context.date)
              }
            }
          }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
      }
    }
    .refreshable { await store.send(.refresh).finish() }
    .background(Color(.systemGroupedBackground))
    .scrollDismissesKeyboard(.interactively)
    .navigationTitle("لوح")
    .toolbar {
      ToolbarItem(placement: .primaryAction) {
        Button("تخصيص", systemImage: "slider.horizontal.3") { isEditing = true }
      }
    }
    .sheet(isPresented: $isEditing) {
      BoardEditor(store: store)
    }
  }
}

/// The website's grid: 2, 6 or 12 columns by the width at hand, rows of one
/// height, widgets placed in list order (`BoardLayout`). SwiftUI mirrors a
/// layout in a right-to-left environment, so the first widget lands on the
/// right, as on the website.
struct BoardGrid: Layout {
  let sizes: [BoardSize]
  let rowHeight: CGFloat
  var gap: CGFloat = 12

  func sizeThatFits(proposal: ProposedViewSize, subviews _: Subviews, cache _: inout ()) -> CGSize {
    let width = proposal.width ?? 0
    let rows = frames(width).map { $0.row + $0.rows }.max() ?? 0
    return CGSize(width: width, height: max(0, CGFloat(rows) * (rowHeight + gap) - gap))
  }

  func placeSubviews(in bounds: CGRect, proposal _: ProposedViewSize, subviews: Subviews, cache _: inout ()) {
    let columns = CGFloat(BoardLayout.columns(forWidth: bounds.width))
    let cell = (bounds.width - gap * (columns - 1)) / columns
    for (subview, frame) in zip(subviews, frames(bounds.width)) {
      subview.place(
        at: CGPoint(x: bounds.minX + CGFloat(frame.column) * (cell + gap), y: bounds.minY + CGFloat(frame.row) * (rowHeight + gap)),
        proposal: ProposedViewSize(width: CGFloat(frame.span) * (cell + gap) - gap, height: CGFloat(frame.rows) * (rowHeight + gap) - gap)
      )
    }
  }

  private func frames(_ width: CGFloat) -> [BoardLayout.Frame] {
    BoardLayout.pack(sizes, columns: BoardLayout.columns(forWidth: width))
  }
}
