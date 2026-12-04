@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

/// The reader's reducer where it meets the account: what a sync sends, and
/// what it may change on the device.
@MainActor
@Suite(.serialized)
struct QuranFeatureTests {
  static let salma = AccountUser(id: 7, name: "سلمى", email: "salma@example.com")
  static let kursi = QuranBookmark(surah: 2, ayah: 255, page: 42, juz: 3)
  static let kahf = QuranBookmark(surah: 18, ayah: 1, page: 293, juz: 15)
  static let yasin = QuranBookmark(surah: 36, ayah: 1, page: 440, juz: 22)

  /// The account's side: what it answers a read with, and what the app asked
  /// it to save and to remove. A read waits for its answer, so a test can
  /// act while it is on its way.
  final class Account: Sendable {
    actor Answers {
      private var waiting: [CheckedContinuation<[QuranBookmark], Never>] = []
      private var ready: [[QuranBookmark]] = []

      func next() async -> [QuranBookmark] {
        if !ready.isEmpty {
          return ready.removeFirst()
        }
        return await withCheckedContinuation { waiting.append($0) }
      }

      func give(_ answer: [QuranBookmark]) {
        if waiting.isEmpty {
          ready.append(answer)
        } else {
          waiting.removeFirst().resume(returning: answer)
        }
      }
    }

    let answers = Answers()
    let saves = LockIsolated<[QuranBookmark]>([])
    let removals = LockIsolated<[AyahID]>([])
    /// Whether a save or a removal reaches the account.
    let isReachable = LockIsolated(true)

    var client: QuranClient {
      var client = QuranClient()
      client.bookmarks = { [self] in
        let list = await answers.next()
        // As a request does when its task was cancelled meanwhile.
        try Task.checkCancellation()
        return list
      }
      client.save = { [self] bookmark in
        guard isReachable.value else { throw URLError(.notConnectedToInternet) }
        saves.withValue { $0.append(bookmark) }
      }
      client.remove = { [self] id in
        guard isReachable.value else { throw URLError(.notConnectedToInternet) }
        removals.withValue { $0.append(id) }
      }
      return client
    }

    func answer(_ list: [QuranBookmark]) async {
      await answers.give(list)
    }
  }

  /// A reader over what the device holds, with Salma signed in.
  func reader(_ device: QuranBookmarks, _ account: Account, place: Mushaf.Place? = nil) -> TestStoreOf<QuranFeature> {
    let store: TestStoreOf<QuranFeature> = withDependencies {
      // Storage of its own: what another suite keeps does not reach these tests.
      $0.defaultFileStorage = .inMemory
    } operation: {
      Shared(.quranBookmarks).withLock { $0 = device }
      Shared(.account).withLock { $0 = Self.salma }
      return TestStore(initialState: QuranFeature.State(place: place)) {
        QuranFeature()
      } withDependencies: {
        $0.quranClient = account.client
      }
    }
    store.exhaustivity = .off
    return store
  }

  // MARK: - Two windows and a link

  @Test
  func anOlderSyncsAnswerDoesNotUndoWhatANewerSyncSaved() async {
    let account = Account()
    let store = reader(QuranBookmarks(), account)

    // This window's sync reads the account while it is still empty.
    await store.send(.task)
    // Meanwhile another window saves 2:255, and its own sync ends first.
    store.state.$syncs.withLock { $0 += 1 }
    store.state.$bookmarks.withLock { $0 = QuranBookmarks(saved: [Self.kursi], owner: Self.salma.id, synced: [Self.kursi.id]) }

    await account.answer([])
    await store.receive(\.bookmarksSynced)
    await store.finish()
    #expect(store.state.bookmarks.saved == [Self.kursi])
  }

  @Test
  func aLinkedPageIsWhereTheReaderOpensNextTime() async {
    let account = Account()
    let store = reader(QuranBookmarks(), account, place: Mushaf.Place(page: 106))

    await account.answer([])
    await store.send(.task)
    await store.receive(\.bookmarksSynced)
    await store.finish()
    #expect(store.state.lastPage == 106)
  }

  // MARK: - What a sync sends (B)

  @Test
  func aBookmarkRemovedOnTheWebsiteIsNotSentBack() async {
    let account = Account()
    let store = reader(QuranBookmarks(saved: [Self.kursi, Self.kahf], synced: [Self.kursi.id, Self.kahf.id]), account)

    // The website removed 2:255 since the last sync.
    await account.answer([Self.kahf])
    await store.send(.task)
    await store.receive(\.bookmarksSynced)
    await store.finish()

    #expect(store.state.bookmarks.saved == [Self.kahf])
    #expect(account.saves.value.isEmpty)
    #expect(account.removals.value.isEmpty)
  }

  @Test
  func onlyABookmarkAddedHereIsUploaded() async {
    let account = Account()
    let store = reader(QuranBookmarks(saved: [Self.yasin, Self.kursi], synced: [Self.kursi.id]), account)

    await account.answer([Self.kursi])
    await store.send(.task)
    await store.receive(\.bookmarksSynced)
    await store.finish()

    #expect(account.saves.value == [Self.yasin])
    #expect(store.state.bookmarks.saved == [Self.yasin, Self.kursi])
    #expect(store.state.bookmarks.synced == [Self.yasin.id, Self.kursi.id])
  }

  @Test
  func aBookmarkSavedByATapIsNotSentAgainAfterTheWebsiteRemovesIt() async {
    let account = Account()
    let store = reader(QuranBookmarks(), account)

    await account.answer([])
    await store.send(.bookmarkTapped(Self.kursi.id))
    await store.receive(\.bookmarksSynced)
    await store.finish()
    #expect(account.saves.value == [Self.kursi])

    // The website removes it. The next visit must not put it back.
    await account.answer([])
    await store.send(.task)
    await store.receive(\.bookmarksSynced)
    await store.finish()
    #expect(account.saves.value == [Self.kursi])
    #expect(store.state.bookmarks.saved.isEmpty)
  }

  // MARK: - A removal and a sync at the same time (D)

  @Test
  func aRemovalMadeDuringASyncIsNotUndoneByItsOldList() async {
    let account = Account()
    let store = reader(QuranBookmarks(saved: [Self.kursi], synced: [Self.kursi.id]), account)

    // The sync has asked for the account's list, and the answer is on its way.
    await store.send(.task)
    await store.send(.bookmarkTapped(Self.kursi.id))
    // One answer for the read the tap dropped, one for the read that replaced it.
    await account.answer([Self.kursi])
    await account.answer([Self.kursi])
    await store.receive(\.bookmarksSynced)
    await store.finish()

    #expect(store.state.bookmarks.saved.isEmpty)
    #expect(store.state.bookmarks.pendingRemovals.isEmpty)
    #expect(account.removals.value == [Self.kursi.id])
    #expect(account.saves.value.isEmpty)
  }

  @Test
  func aRemovalTheAccountDidNotHearOfIsKeptAndSentAgain() async {
    let account = Account()
    let store = reader(QuranBookmarks(saved: [Self.kursi], synced: [Self.kursi.id]), account)

    // Offline for the removal: the account keeps the ayah, and still lists it.
    account.isReachable.setValue(false)
    await account.answer([Self.kursi])
    await store.send(.bookmarkTapped(Self.kursi.id))
    await store.receive(\.bookmarksSynced)
    await store.finish()
    #expect(store.state.bookmarks.saved.isEmpty)
    #expect(store.state.bookmarks.pendingRemovals == [Self.kursi.id])

    account.isReachable.setValue(true)
    await account.answer([Self.kursi])
    await store.send(.task)
    await store.receive(\.bookmarksSynced)
    await store.finish()
    #expect(store.state.bookmarks.saved.isEmpty)
    #expect(store.state.bookmarks.pendingRemovals.isEmpty)
    #expect(account.removals.value == [Self.kursi.id])
  }

  // MARK: - Another account on the same phone (C)

  @Test
  func anotherAccountGetsNothingOfTheLastOne() async {
    let account = Account()
    // Account 3 used this phone: its bookmark, and a removal it never sent.
    let left = QuranBookmarks(saved: [Self.kursi], owner: 3, synced: [Self.kursi.id], pendingRemovals: [Self.kahf.id])
    let store = reader(left, account)

    await store.send(.task)
    // Before the read is answered, so before any request could act on it.
    #expect(store.state.bookmarks == QuranBookmarks(owner: 7))
    await account.answer([Self.kahf, Self.yasin])
    await store.receive(\.bookmarksSynced)
    await store.finish()

    #expect(account.saves.value.isEmpty)
    #expect(account.removals.value.isEmpty)
    #expect(store.state.bookmarks.saved == [Self.kahf, Self.yasin])
  }

  @Test
  func bookmarksMadeSignedOutGoToTheAccountThatSignsIn() async {
    let account = Account()
    let store = reader(QuranBookmarks(saved: [Self.kursi]), account)

    await account.answer([Self.kahf])
    await store.send(.task)
    await store.receive(\.bookmarksSynced)
    await store.finish()

    #expect(account.saves.value == [Self.kursi])
    #expect(store.state.bookmarks == QuranBookmarks(saved: [Self.kursi, Self.kahf], owner: 7, synced: [Self.kursi.id, Self.kahf.id]))
  }
}
