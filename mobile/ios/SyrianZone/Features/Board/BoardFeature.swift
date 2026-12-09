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

extension SharedKey where Self == FileStorageKey<Int?>.Default {
  /// The account the device's board belongs to; nil for a guest's board. A
  /// board never follows the device into another account.
  static var boardOwner: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "board-owner.json")), default: nil]
  }
}

/// لوح: the person's own board (the web's /board): widgets on a grid, kept
/// on the device in the document format the website reads and writes. The
/// widgets that show something from the server ask through here, one request
/// a question, each through the offline cache.
///
/// Signed in, the document also lives in the account, as the website keeps
/// it: a whole document, the newer one wins. The account is read every time
/// the board comes into view, and nothing is sent until that read answers, so
/// a board left open never sends an old document over newer work.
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
    @Shared(.boardPrevious) var previous
    @Shared(.boardOwner) var owner
    @Shared(.account) var account
    /// The account whose board has met the device's since the board came
    /// into view. Edits go to the account only after that.
    var syncedAccount: Int?
    /// The account whose board is being read now. Nothing is sent meanwhile:
    /// the answer decides what is.
    var reading: Int?
    /// Why the account does not have the device's board: the last read or
    /// save failed. The board is still on the device.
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
    /// again when it appears there, the account's board among them.
    mutating func abandonInFlight() {
      for query in slots.keys {
        slots[query]?.loading.abandonInFlight()
      }
      locating.abandonInFlight()
      reading = nil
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
    /// The app came back to the front.
    case becameActive
    case refresh
    /// The account's answer, and the device's board as it was when the read began.
    case accountBoardLoaded(BoardDocument?, account: Int, local: BoardDocument?)
    case readFailed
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
        return read(&state)

      case .becameActive:
        return .merge(read(&state), reload(&state, force: false))

      case .refresh:
        return .merge(read(&state), reload(&state, force: true))

      case .accountBoardLoaded(let board, let account, let local):
        guard state.reading == account, state.account?.id == account else { return .none }
        state.reading = nil
        state.syncedAccount = account
        state.unsaved = nil
        state.$owner.withLock { $0 = account }
        switch BoardSync(local: local, account: board) {
        case .adopt(let document):
          // What the device holds now, an edit made during the read
          // included, waits behind the banner to be taken back.
          if let replaced = state.stored, replaced != document {
            state.$previous.withLock { $0 = replaced }
          }
          state.$stored.withLock { $0 = document }
          return .none
        case .upload:
          return save(&state, after: .zero)
        case .nothing:
          // An edit made during the read still has to reach the account.
          return state.stored == board ? .none : save(&state, after: .zero)
        }

      case .readFailed:
        // Nothing is sent until a read succeeds: the device may hold an old board.
        state.reading = nil
        state.syncedAccount = nil
        state.unsaved = "تعذّرت قراءة لوحتك من الحساب"
        return .none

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
        return signedOut(&state)

      case .retrySaveTapped:
        // A save that could not go because the read failed needs the read first.
        return state.syncedAccount == state.account?.id ? save(&state, after: .zero) : read(&state)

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
          // Nearby places, as Mishwar's nearby search asks for them.
          let coordinate = try await location.current(1000)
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

  // MARK: Account

  /// Reads the account's board, and `BoardSync` decides which board stays.
  /// It runs every time the board comes into view, so newer work from
  /// another device arrives before an edit here could go over it.
  private func read(_ state: inout State) -> Effect<Action> {
    guard let account = state.account?.id else { return signedOut(&state) }
    // A read already on its way keeps the copy of the device's board it began with.
    guard state.reading != account else { return .none }
    if let owner = state.owner, owner != account {
      // The board on the device is another account's. It is not shown to
      // this one, sent to it, or offered to it for restore.
      state.$stored.withLock { $0 = nil }
      state.$previous.withLock { $0 = nil }
      state.$owner.withLock { $0 = account }
    }
    state.reading = account
    let local = state.stored
    return .run { [boardClient] send in
      // A document that waits to be sent comes back unsent, and one on its
      // way lands first. The answer then shows all the account holds, and
      // only the board that wins the merge is sent.
      await boardClient.settleSaves()
      try await send(.accountBoardLoaded(boardClient.accountBoard(), account: account, local: local))
    } catch: { error, send in
      guard !(error is CancellationError) else { return }
      await send(Self.endsSession(error) ? .sessionEnded : .readFailed)
    }
    .cancellable(id: CancelID.read, cancelInFlight: true)
  }

  /// Hands the device's board to the client, which sends it after `delay`
  /// and goes on when this screen closes. Only after the account's copy has
  /// met the device's, and not while it is being read again.
  private func save(_ state: inout State, after delay: Duration) -> Effect<Action> {
    guard
      let account = state.account?.id,
      state.syncedAccount == account,
      state.reading == nil,
      var document = state.stored
    else { return .none }
    // An edit made before the board met the account kept the seeded stamp
    // (see `edit`). From here it is the person's board.
    if document.updatedAt == BoardWidgets.seeded.updatedAt {
      document.updatedAt = BoardDocument.stamp(now)
      let stamped = document
      state.$stored.withLock { $0 = stamped }
    }
    return .run { [boardClient, document] send in
      try await boardClient.saveAccountBoard(document, account, delay)
      await send(.saved)
    } catch: { error, send in
      // Replaced by a newer document, or dropped at sign-out.
      guard !(error is CancellationError) else { return }
      if Self.endsSession(error) {
        await send(.sessionEnded)
      } else {
        await send(.saveFailed((error as? AccountError)?.errorDescription ?? "تعذّر حفظ لوحتك على الخادم، محفوظة على هذا الجهاز"))
      }
    }
    .cancellable(id: CancelID.save, cancelInFlight: true)
  }

  /// Nothing more goes to the account. The board stays on the device, as on
  /// the website: clearing it here would lose edits that had not reached the
  /// account when a session ended.
  private func signedOut(_ state: inout State) -> Effect<Action> {
    state.syncedAccount = nil
    state.reading = nil
    state.unsaved = nil
    return .merge(
      .cancel(id: CancelID.read),
      .cancel(id: CancelID.save),
      .run { [boardClient] _ in await boardClient.settleSaves() }
    )
  }

  private static func endsSession(_ error: any Error) -> Bool {
    let error = error as? AccountError
    return error == .signedOut || error == .banned
  }

  // MARK: Widgets

  /// Asks again for what the open board shows: all of it when the person
  /// pulled, otherwise what the cache says is old.
  private func reload(_ state: inout State, force: Bool) -> Effect<Action> {
    let day = SyriaCalendar.isoDay(now)
    let queries = Set(state.document.active.widgets.compactMap { state.query(for: $0, day: day) })
    var effects: [Effect<Action>] = []
    for query in queries where force || state.slots[query]?.loading != .loading {
      effects.append(load(query, &state, force: force))
    }
    return .merge(effects)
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

  // MARK: Edits

  /// One edit: stamped and stored, unless it changed nothing or would grow
  /// the document past what an account stores (a board the website could
  /// not save is not one the app should make). It reaches the account once
  /// the person pauses, as on the website.
  private func edit(_ state: inout State, _ change: (inout BoardDocument) -> Void) -> Effect<Action> {
    let before = state.document
    var document = before
    change(&document)
    guard document != before else { return .none }
    // Signed in, a board that has not met the account's yet keeps the seeded
    // stamp through its edits. With a stamp of now it would pass for newer
    // than a board the person made elsewhere, and replace it.
    let unmet = state.account != nil && state.syncedAccount != state.account?.id && before.updatedAt == BoardWidgets.seeded.updatedAt
    if !unmet {
      document.updatedAt = BoardDocument.stamp(now)
    }
    state.isFull = !document.fitsAccount && document.requestBody.count > before.requestBody.count
    guard !state.isFull else { return .none }
    let edited = document
    state.$stored.withLock { $0 = edited }
    // Signed in, the board is this account's from its first edit, read or
    // no read. Without an owner it would go to the next account that signs
    // in, as a guest's board does.
    if let account = state.account?.id, state.owner != account {
      state.$owner.withLock { $0 = account }
    }
    return save(&state, after: .milliseconds(1500))
  }

  /// `w_3f9a1c2e`, in the shape of the website's ids.
  private func newID(_ prefix: String) -> String {
    "\(prefix)_\(uuid().uuidString.prefix(8).lowercased())"
  }
}
