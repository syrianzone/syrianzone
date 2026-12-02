@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

/// The board's reducer where it meets the account: what is read, what is
/// sent and what is kept. Each case here lost a person's board, or could
/// have, while only the pure merge rule was tested.
@MainActor
@Suite(.serialized)
struct BoardFeatureTests {
  static let now = Date(timeIntervalSince1970: 1_796_000_000)
  static let user = AccountUser(id: 7, name: "سلمى", email: "salma@example.com")

  /// A board with one note, as a device or an account holds it.
  static func board(_ stamp: String, note: String) -> BoardDocument {
    BoardDocument(
      activeId: "d_main",
      updatedAt: stamp,
      dashboards: [BoardDashboard(id: "d_main", name: "الرئيسية", widgets: [BoardWidget(i: "w_n", d: "notes", w: 6, h: 3, c: ["text": .string(note)])])]
    )
  }

  /// The account's side: what the app asked of it, and what it answers.
  final class Account: Sendable {
    /// A read waits for its answer, so a test can act while it is on its way.
    actor Answers {
      private var waiting: [CheckedContinuation<Result<BoardDocument?, URLError>, Never>] = []
      private var ready: [Result<BoardDocument?, URLError>] = []

      func next() async -> Result<BoardDocument?, URLError> {
        if !ready.isEmpty {
          return ready.removeFirst()
        }
        return await withCheckedContinuation { waiting.append($0) }
      }

      func give(_ answer: Result<BoardDocument?, URLError>) {
        if waiting.isEmpty {
          ready.append(answer)
        } else {
          waiting.removeFirst().resume(returning: answer)
        }
      }
    }

    /// The saver as the reducer meets it: a document with a pause waits
    /// until the pause ends, a newer one replaces it, or it is taken back.
    actor Saves {
      private(set) var sent: [BoardDocument] = []
      private(set) var delays: [Duration] = []
      private(set) var settles = 0
      private var waiting: CheckedContinuation<Bool, Never>?

      func save(_ document: BoardDocument, after delay: Duration) async throws {
        delays.append(delay)
        if delay != .zero {
          waiting?.resume(returning: false)
          let goes = await withCheckedContinuation { waiting = $0 }
          guard goes else { throw CancellationError() }
        }
        sent.append(document)
      }

      func settle() {
        settles += 1
        waiting?.resume(returning: false)
        waiting = nil
      }

      /// Returns when a document waits for its pause to end.
      func untilOneWaits() async {
        var tries = 0
        while waiting == nil, tries < 3000 {
          tries += 1
          try? await Task.sleep(for: .milliseconds(1))
        }
      }

      /// The pause is over: the document that waits is sent.
      func pauseEnds() async {
        await untilOneWaits()
        waiting?.resume(returning: true)
        waiting = nil
      }
    }

    let answers = Answers()
    let saves = Saves()
    let reads = LockIsolated(0)

    var client: BoardClient {
      var client = BoardClient()
      client.accountBoard = { [self] in
        reads.withValue { $0 += 1 }
        return try await answers.next().get()
      }
      client.saveAccountBoard = { [self] document, _, delay in
        try await saves.save(document, after: delay)
      }
      client.settleSaves = { [self] in
        await saves.settle()
      }
      return client
    }

    func answer(_ board: BoardDocument?) async {
      await answers.give(.success(board))
    }

    func fail() async {
      await answers.give(.failure(URLError(.notConnectedToInternet)))
    }
  }

  /// A board screen over what the device holds and who is signed in.
  func screen(
    stored: BoardDocument? = nil,
    previous: BoardDocument? = nil,
    owner: Int? = nil,
    signedIn: Bool = true,
    _ account: Account
  ) -> TestStoreOf<BoardFeature> {
    Shared(.boardDocument).withLock { $0 = stored }
    Shared(.boardPrevious).withLock { $0 = previous }
    Shared(.boardOwner).withLock { $0 = owner }
    Shared(.account).withLock { $0 = signedIn ? Self.user : nil }
    let store = TestStore(initialState: BoardFeature.State()) {
      BoardFeature()
    } withDependencies: {
      $0.boardClient = account.client
      $0.date.now = Self.now
      $0.uuid = .incrementing
    }
    store.exhaustivity = .off
    return store
  }

  static func note(in document: BoardDocument?) -> BoardJSON? {
    document?.dashboards[0].widgets.first(where: { $0.d == "notes" })?.c["text"]
  }

  // MARK: - An edit before the account answered

  @Test
  func anEditMadeWhileTheAccountIsReadDoesNotReplaceTheAccountsBoard() async {
    // A phone that never edited a board, an account with one from the website.
    let account = Account()
    let theirs = Self.board("2026-06-01T10:00:00.000Z", note: "من الموقع")
    let store = screen(account)

    await store.send(.task)
    await store.send(.widgetConfigured("w_notes", ["text": .string("حرف")]))
    await account.answer(theirs)
    await store.receive(\.accountBoardLoaded)
    await store.finish()

    let sent = await account.saves.sent
    #expect(sent.isEmpty)
    #expect(store.state.stored == theirs)
    // The edit is not lost: it waits behind the restore banner.
    #expect(Self.note(in: store.state.previous) == .string("حرف"))
  }

  @Test
  func aTapDuringTheReadDoesNotMakeAnOldBoardTheNewerOne() async {
    let account = Account()
    let mine = Self.board("2026-01-01T10:00:00.000Z", note: "قديم")
    let theirs = Self.board("2026-06-01T10:00:00.000Z", note: "أحدث")
    let store = screen(stored: mine, account)

    await store.send(.task)
    await store.send(.dashboardAdded)
    await account.answer(theirs)
    await store.receive(\.accountBoardLoaded)
    await store.finish()

    let sent = await account.saves.sent
    #expect(sent.isEmpty)
    #expect(store.state.stored == theirs)
    #expect(store.state.previous?.dashboards.count == 2)
  }

  @Test
  func anEditMadeDuringTheReadReachesAnAccountWithNoBoard() async {
    let account = Account()
    let store = screen(account)

    await store.send(.task)
    await store.send(.widgetConfigured("w_notes", ["text": .string("حرف")]))
    await account.answer(nil)
    await store.receive(\.accountBoardLoaded)
    await store.finish()

    let sent = await account.saves.sent
    #expect(sent.count == 1)
    #expect(sent.first == store.state.stored)
    #expect(Self.note(in: store.state.stored) == .string("حرف"))
    #expect(store.state.stored?.updatedAt == BoardDocument.stamp(Self.now))
    #expect(store.state.previous == nil)
  }

  // MARK: - A read that failed

  @Test
  func aFailedReadSaysSoAndItsRetryReadsBeforeAnythingIsSent() async {
    let account = Account()
    let theirs = Self.board("2026-06-01T10:00:00.000Z", note: "من الموقع")
    let store = screen(account)

    await store.send(.task)
    await account.fail()
    await store.receive(\.readFailed)
    #expect(store.state.unsaved != nil)

    // An edit stays on the device, and does not make the seeded board the newer one.
    await store.send(.widgetConfigured("w_notes", ["text": .string("حرف")]))
    #expect(store.state.stored?.updatedAt == BoardWidgets.seeded.updatedAt)

    await store.send(.retrySaveTapped)
    await account.answer(theirs)
    await store.receive(\.accountBoardLoaded)
    await store.finish()

    let sent = await account.saves.sent
    #expect(sent.isEmpty)
    #expect(account.reads.value == 2)
    #expect(store.state.unsaved == nil)
    #expect(store.state.stored == theirs)
    #expect(Self.note(in: store.state.previous) == .string("حرف"))
  }

  @Test
  func pullToRefreshReadsAgainAfterAFailedReadAndSendsWhatWaited() async {
    let account = Account()
    let mine = Self.board("2026-06-01T10:00:00.000Z", note: "على الجهاز")
    let store = screen(stored: mine, owner: 7, account)

    await store.send(.task)
    await account.fail()
    await store.receive(\.readFailed)
    await store.send(.widgetConfigured("w_n", ["text": .string("كُتب دون اتصال")]))

    await store.send(.refresh)
    await account.answer(mine)
    await store.receive(\.accountBoardLoaded)
    await store.finish()

    let sent = await account.saves.sent
    #expect(sent.count == 1)
    #expect(Self.note(in: sent.last) == .string("كُتب دون اتصال"))
    #expect(account.reads.value == 2)
    #expect(store.state.unsaved == nil)
  }

  // MARK: - Another account on the same phone

  @Test
  func anotherAccountsBoardIsNeverShownSentOrOfferedToThisOne() async {
    let account = Account()
    let other = Self.board("2026-11-01T10:00:00.000Z", note: "حساب آخر")
    let theirs = Self.board("2026-06-01T10:00:00.000Z", note: "حسابي")
    let store = screen(stored: other, previous: other, owner: 3, account)

    await store.send(.task)
    #expect(store.state.stored == nil)
    #expect(store.state.previous == nil)
    await account.answer(theirs)
    await store.receive(\.accountBoardLoaded)
    await store.finish()

    let sent = await account.saves.sent
    #expect(sent.isEmpty)
    #expect(store.state.stored == theirs)
    #expect(store.state.previous == nil)
    #expect(store.state.owner == 7)
  }

  @Test
  func anotherAccountsBoardDoesNotGoToAnAccountWithNoBoard() async {
    let account = Account()
    let other = Self.board("2026-11-01T10:00:00.000Z", note: "حساب آخر")
    let store = screen(stored: other, owner: 3, account)

    await store.send(.task)
    await account.answer(nil)
    await store.receive(\.accountBoardLoaded)
    await store.finish()

    let sent = await account.saves.sent
    #expect(sent.isEmpty)
    #expect(store.state.stored == nil)
  }

  @Test
  func aGuestsBoardGoesToTheAccountThatSignsIn() async {
    let account = Account()
    let mine = Self.board("2026-06-01T10:00:00.000Z", note: "ضيف")
    let store = screen(stored: mine, account)

    await store.send(.task)
    await account.answer(nil)
    await store.receive(\.accountBoardLoaded)
    await store.finish()

    let sent = await account.saves.sent
    let delays = await account.saves.delays
    #expect(sent == [mine])
    #expect(delays == [.zero])
    #expect(store.state.owner == 7)
  }

  @Test
  func signedOutTheBoardStaysOnTheDeviceAndNothingIsAsked() async {
    let account = Account()
    let mine = Self.board("2026-06-01T10:00:00.000Z", note: "لي")
    let store = screen(stored: mine, owner: 7, signedIn: false, account)

    await store.send(.task)
    await store.send(.widgetConfigured("w_n", ["text": .string("ضيف")]))
    await store.finish()

    let delays = await account.saves.delays
    let settles = await account.saves.settles
    #expect(account.reads.value == 0)
    #expect(delays.isEmpty)
    // A document that waited to be sent is taken back.
    #expect(settles == 1)
    #expect(Self.note(in: store.state.stored) == .string("ضيف"))
    // A guest's edit does not change whose board it is.
    #expect(store.state.owner == 7)
  }

  @Test
  func editsMadeWhileTheFirstReadFailedNeverReachAnotherAccount() async {
    let account = Account()
    let store = screen(account)

    await store.send(.task)
    await account.fail()
    await store.receive(\.readFailed)
    await store.send(.widgetConfigured("w_notes", ["text": .string("خاص")]))
    // The board is this account's from its first edit, read or no read.
    #expect(store.state.owner == 7)

    // The person signs out, and another signs in on the same phone.
    Shared(.account).withLock { $0 = nil }
    await store.send(.task)
    Shared(.account).withLock { $0 = AccountUser(id: 9, name: "هدى", email: "huda@example.com") }
    await store.send(.task)
    await account.answer(nil)
    await store.receive(\.accountBoardLoaded)
    await store.finish()

    let sent = await account.saves.sent
    #expect(sent.isEmpty)
    #expect(store.state.stored == nil)
    #expect(store.state.previous == nil)
    #expect(store.state.owner == 9)
  }

  // MARK: - A board left open

  @Test
  func everyReturnToTheBoardReadsTheAccountBeforeAnEditCanGoOverIt() async {
    let account = Account()
    let mine = Self.board("2026-06-01T10:00:00.000Z", note: "الاثنين")
    let theirs = Self.board("2026-06-02T10:00:00.000Z", note: "الثلاثاء، من الموقع")
    let store = screen(stored: mine, owner: 7, account)

    await store.send(.task)
    await account.answer(mine)
    await store.receive(\.accountBoardLoaded)

    // The board changed on the website while the app was in the background.
    await store.send(.becameActive)
    await account.answer(theirs)
    await store.receive(\.accountBoardLoaded)

    #expect(account.reads.value == 2)
    #expect(store.state.stored == theirs)
    #expect(store.state.previous == mine)

    // An edit now goes to the account, after the pause, over the website's work.
    await store.send(.widgetAdded("clock"))
    await account.saves.pauseEnds()
    await store.finish()

    let sent = await account.saves.sent
    let delays = await account.saves.delays
    #expect(sent.count == 1)
    #expect(delays == [.milliseconds(1500)])
    #expect(Self.note(in: sent.first) == .string("الثلاثاء، من الموقع"))
    #expect(sent.first?.dashboards[0].widgets.count == 2)
  }

  @Test
  func aReadOnItsWayIsNotStartedAgain() async {
    // A second read would begin with the edited board, and lose the first one's copy.
    let account = Account()
    let mine = Self.board("2026-01-01T10:00:00.000Z", note: "قديم")
    let theirs = Self.board("2026-06-01T10:00:00.000Z", note: "أحدث")
    let store = screen(stored: mine, owner: 7, account)

    await store.send(.task)
    await store.send(.dashboardAdded)
    await store.send(.becameActive)
    await account.answer(theirs)
    await store.receive(\.accountBoardLoaded)
    await store.finish()

    let sent = await account.saves.sent
    #expect(sent.isEmpty)
    #expect(account.reads.value == 1)
    #expect(store.state.stored == theirs)
  }

  // MARK: - A read while a save waits

  @Test
  func aRefreshTakesBackTheDocumentThatWaitsAndTheReadDecides() async {
    let account = Account()
    let mine = Self.board("2026-06-01T10:00:00.000Z", note: "على الجهاز")
    // Saved by another device after this one's edit, before this one's save went.
    let theirs = Self.board("2026-12-25T10:00:00.000Z", note: "من جهاز آخر")
    let store = screen(stored: mine, owner: 7, account)

    await store.send(.task)
    await account.answer(mine)
    await store.receive(\.accountBoardLoaded)

    await store.send(.widgetConfigured("w_n", ["text": .string("تعديل")]))
    await account.saves.untilOneWaits()
    await store.send(.refresh)
    await account.answer(theirs)
    await store.receive(\.accountBoardLoaded)
    await store.finish()

    // The edit never went over the newer board: it waits behind the banner.
    let sent = await account.saves.sent
    #expect(sent.isEmpty)
    #expect(store.state.stored == theirs)
    #expect(Self.note(in: store.state.previous) == .string("تعديل"))
  }

  @Test
  func afterARefreshOnlyTheWinnerIsSentAndOnlyOnce() async {
    let account = Account()
    let mine = Self.board("2026-06-01T10:00:00.000Z", note: "على الجهاز")
    let store = screen(stored: mine, owner: 7, account)

    await store.send(.task)
    await account.answer(mine)
    await store.receive(\.accountBoardLoaded)

    await store.send(.widgetConfigured("w_n", ["text": .string("تعديل")]))
    await account.saves.untilOneWaits()
    await store.send(.refresh)
    // The account still holds the older board: the device's wins.
    await account.answer(mine)
    await store.receive(\.accountBoardLoaded)
    await store.finish()

    let sent = await account.saves.sent
    let delays = await account.saves.delays
    #expect(sent.count == 1)
    #expect(Self.note(in: sent.first) == .string("تعديل"))
    #expect(delays == [.milliseconds(1500), .zero])
  }

  // MARK: - A board at the size an account stores

  @Test
  func anEditTheBoardHasNoRoomForIsRefusedAndSaysSo() async {
    // The notes and to-do widgets read `isFull` after their edit, and keep
    // the typed text when it is set.
    let account = Account()
    let mine = Self.board("2026-06-01T10:00:00.000Z", note: String(repeating: "ا", count: 32000))
    let store = screen(stored: mine, signedIn: false, account)

    await store.send(.widgetConfigured("w_n", ["more": .string(String(repeating: "ا", count: 1000))]))
    #expect(store.state.isFull)
    #expect(store.state.stored == mine)

    await store.send(.widgetConfigured("w_n", ["text": .string("قصير")]))
    await store.finish()
    #expect(!store.state.isFull)
    #expect(Self.note(in: store.state.stored) == .string("قصير"))
  }
}
