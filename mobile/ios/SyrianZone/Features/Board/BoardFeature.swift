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

  /// The device's board as it was when the account's newer one replaced it,
  /// kept until the person takes it back or lets it go.
  static var boardPrevious: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "board-previous.json")), default: nil]
  }
}

/// لوح: the person's own board (the web's /board): widgets on a grid, kept
/// on the device in the document format the website reads and writes. The
/// widgets that show something from the server ask through here, one request
/// a question, each through the offline cache. Signed in, the document also
/// lives in the account, as the website keeps it: the newer copy wins.
@Reducer
struct BoardFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient
  @Dependency(\.boardClient) private var boardClient
  @Dependency(\.location) private var location
  @Dependency(\.date.now) private var now
  @Dependency(\.uuid) private var uuid
  @Dependency(\.continuousClock) private var clock

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    @Shared(.boardDocument) var stored
    @Shared(.boardPrevious) var previous
    @Shared(.account) var account
    /// The account whose board has met the device's on this visit. Edits go
    /// to the account only after that, so nothing is sent blind.
    var syncedAccount: Int?
    /// Why the last save to the account failed. The board is still on the device.
    var unsaved: String?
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
      syncedAccount = nil
    }
  }

  struct Slot: Equatable {
    var data: BoardData?
    var loading = LoadingState.idle
  }

  // MARK: - Action

  enum Action {
    /// The screen appeared, or the person signed in or out.
    case task
    case accountBoardLoaded(BoardDocument?, account: Int)
    case saved
    case saveFailed(String)
    /// The server no longer accepts this device's session.
    case sessionEnded
    case retrySaveTapped
    case restoreTapped
    case keepTapped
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
    case read
    case save
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard let account = state.account?.id else {
          state.syncedAccount = nil
          state.unsaved = nil
          return .merge(.cancel(id: CancelID.read), .cancel(id: CancelID.save))
        }
        guard state.syncedAccount != account else { return .none }
        return .run { [boardClient] send in
          try await send(.accountBoardLoaded(boardClient.accountBoard(), account: account))
        } catch: { error, send in
          // Offline, or a board this build cannot read: the board stays on
          // the device, and nothing is sent that could replace the account's.
          if Self.endsSession(error) {
            await send(.sessionEnded)
          }
        }
        .cancellable(id: CancelID.read, cancelInFlight: true)

      case .accountBoardLoaded(let board, let account):
        guard state.account?.id == account else { return .none }
        state.syncedAccount = account
        switch BoardSync(local: state.stored, account: board) {
        case .nothing:
          return .none
        case .upload:
          return save(state, after: .zero)
        case .adopt(let document, let replaced):
          state.$stored.withLock { $0 = document }
          if let replaced {
            state.$previous.withLock { $0 = replaced }
          }
          return .none
        }

      case .saved:
        state.unsaved = nil
        return .none

      case .saveFailed(let reason):
        state.unsaved = reason
        return .none

      case .sessionEnded:
        // Signed out here too, as the account screen does: a retry would
        // only be refused again.
        state.$account.withLock { $0 = nil }
        state.syncedAccount = nil
        state.unsaved = nil
        return .merge(.cancel(id: CancelID.read), .cancel(id: CancelID.save))

      case .retrySaveTapped:
        return save(state, after: .zero)

      case .restoreTapped:
        guard let previous = state.previous else { return .none }
        state.$previous.withLock { $0 = nil }
        return edit(&state) { $0 = previous }

      case .keepTapped:
        state.$previous.withLock { $0 = nil }
        return .none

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
        return edit(&state) { $0.selectDashboard(id) }

      case .dashboardAdded:
        let id = newID("d")
        return edit(&state) { $0.addDashboard(named: "لوحة جديدة", id: id) }

      case .dashboardRenamed(let name):
        let id = state.document.activeId
        return edit(&state) { $0.renameDashboard(id, to: name) }

      case .dashboardRemoved:
        let id = state.document.activeId
        return edit(&state) { $0.removeDashboard(id) }

      case .widgetAdded(let type):
        guard let definition = BoardWidgets.definition(type) else { return .none }
        let id = newID("w")
        return edit(&state) { $0.addWidget(definition, id: id) }

      case .widgetRemoved(let id):
        return edit(&state) { $0.removeWidget(id) }

      case .widgetMoved(let id, let target):
        return edit(&state) { $0.moveWidget(id, to: target) }

      case .widgetResized(let id, let size):
        return edit(&state) { $0.resizeWidget(id, to: size) }

      case .widgetConfigured(let id, let patch):
        return edit(&state) { $0.configureWidget(id, patch) }
      }
    }
  }

  /// One request with the latest document, and only after the account's copy
  /// has met the device's.
  private func save(_ state: State, after delay: Duration) -> Effect<Action> {
    guard let document = state.stored, let account = state.account?.id, state.syncedAccount == account else { return .none }
    return .run { [boardClient, clock] send in
      try await clock.sleep(for: delay)
      try await boardClient.saveAccountBoard(document)
      await send(.saved)
    } catch: { error, send in
      if Self.endsSession(error) {
        await send(.sessionEnded)
      } else {
        await send(.saveFailed((error as? AccountError)?.errorDescription ?? "تعذّر حفظ لوحتك على الخادم، محفوظة على هذا الجهاز"))
      }
    }
    .cancellable(id: CancelID.save, cancelInFlight: true)
  }

  private static func endsSession(_ error: any Error) -> Bool {
    let error = error as? AccountError
    return error == .signedOut || error == .banned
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
  /// not save is not one the app should make). It reaches the account once
  /// the person pauses, as on the website.
  private func edit(_ state: inout State, _ change: (inout BoardDocument) -> Void) -> Effect<Action> {
    let before = state.document
    var document = before
    change(&document)
    guard document != before else { return .none }
    document.updatedAt = BoardDocument.stamp(now)
    state.isFull = !document.fitsAccount && document.requestBody.count > before.requestBody.count
    guard !state.isFull else { return .none }
    let edited = document
    state.$stored.withLock { $0 = edited }
    return save(state, after: .milliseconds(1500))
  }

  /// `w_3f9a1c2e`, in the shape of the website's ids.
  private func newID(_ prefix: String) -> String {
    "\(prefix)_\(uuid().uuidString.prefix(8).lowercased())"
  }
}

// MARK: - View

struct BoardView: View {
  let store: StoreOf<BoardFeature>
  /// The website's 76 pixel row, growing with the text size.
  @ScaledMetric(relativeTo: .body) private var rowHeight: CGFloat = 76

  #if DEBUG
  /// scripts/screenshots.sh photographs one screenful a link, and reaches
  /// nothing behind a tap. So its link can ask more of the board:
  /// `board?show=66` opens it scrolled 66% of the way down, `board?edit=1`
  /// with the editor open, `board?edit=w_clock` on that widget's settings.
  static func screenshotOption(_ name: String) -> String? {
    UserDefaults.standard.string(forKey: "link")
      .flatMap { URLComponents(string: $0) }?
      .queryItems?
      .first { $0.name == name }?
      .value
  }

  private static let screenshotAnchor = screenshotOption("show").flatMap { Double($0) }.map { UnitPoint(x: 0.5, y: $0 / 100) }
  @State private var isEditing = BoardView.screenshotOption("edit") != nil
  #else
  @State private var isEditing = false
  #endif

  var body: some View {
    let document = store.document
    // Once a minute is enough for the day and the next prayer; the clock and
    // the timer tick inside their own cards.
    TimelineView(.everyMinute) { context in
      ScrollView {
        VStack(alignment: .leading, spacing: 12) {
          if store.previous != nil {
            VStack(alignment: .leading, spacing: 8) {
              Text("تم استبدال هذه اللوحة بنسخة أحدث من جهاز آخر").font(.subheadline)
              HStack(spacing: 12) {
                Button("استعادة النسخة السابقة") { store.send(.restoreTapped) }
                  .buttonStyle(.bordered)
                Button("تجاهل") { store.send(.keepTapped) }
              }
              .controlSize(.small)
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(.orange.opacity(0.12), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
          }
          if let unsaved = store.unsaved {
            // Not an alarm: the device already has the board.
            Button { store.send(.retrySaveTapped) } label: {
              Label {
                VStack(alignment: .leading, spacing: 2) {
                  Text("غير محفوظ في الحساب، اضغط لإعادة المحاولة")
                  Text(unsaved).font(.caption)
                }
                .multilineTextAlignment(.leading)
              } icon: {
                Image(systemName: "icloud.slash")
              }
              .font(.footnote)
            }
            .foregroundStyle(.secondary)
          }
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
      #if DEBUG
      .defaultScrollAnchor(Self.screenshotAnchor)
      #endif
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
    .task(id: store.account?.id) { store.send(.task) }
  }
}
