@testable import SyrianZone
import Foundation
import Testing

/// When the board on the device meets the one in the account: the website's
/// merge table (docs/modules/board.md, section 6) and its `pickWinner`.
struct BoardSyncTests {
  static func board(_ stamp: String, note: String = "") -> BoardDocument {
    BoardDocument(
      activeId: "d_main",
      updatedAt: stamp,
      dashboards: [BoardDashboard(id: "d_main", name: "الرئيسية", widgets: [BoardWidget(i: "w_n", d: "notes", w: 6, h: 3, c: ["text": .string(note)])])]
    )
  }

  @Test
  func theNewerWholeDocumentWins() {
    let older = Self.board("2026-11-14T10:00:00.000Z", note: "هنا")
    let newer = Self.board("2026-11-14T11:00:00.000Z", note: "هناك")

    // The account is newer: it replaces the device's.
    #expect(BoardSync(local: older, account: newer) == .adopt(newer))
    // The device is newer, or the two are as old as each other: the device's goes up.
    #expect(BoardSync(local: newer, account: older) == .upload)
    #expect(BoardSync(local: older, account: Self.board(older.updatedAt, note: "هناك")) == .upload)
    // The same board on both sides needs no request.
    #expect(BoardSync(local: older, account: older) == .nothing)
  }

  @Test
  func aBoardNeverEditedHereNeverReplacesTheAccounts() {
    let account = Self.board("2020-01-01T00:00:00.000Z", note: "قديمة")
    #expect(BoardSync(local: nil, account: account) == .adopt(account))
    #expect(BoardSync(local: nil, account: nil) == .nothing)
    // A guest's board becomes the account's first one.
    #expect(BoardSync(local: account, account: nil) == .upload)
  }

  @Test
  func aStampThatCannotBeReadIsNeverTheNewerOne() {
    let dated = Self.board("2026-11-14T10:00:00.000Z")
    #expect(!Self.board("not a date").isNewer(than: dated))
    #expect(!dated.isNewer(than: Self.board("not a date")))
    // Whole seconds and an offset are stamps too.
    #expect(Self.board("2026-11-14T10:00:01Z").isNewer(than: dated))
    #expect(Self.board("2026-11-14T13:00:01+02:00").isNewer(than: dated))
    #expect(!Self.board("2026-11-14T12:00:00+03:00").isNewer(than: dated))
  }
}

/// The pause before a save, and what happens to a save that is waiting or on
/// its way when a newer one, a closed screen or a sign-out arrives.
struct BoardSaverTests {
  /// What was sent, in order.
  actor Log {
    private(set) var entries: [String] = []

    func add(_ entry: String) {
      entries.append(entry)
    }
  }

  @Test
  func theNewestDocumentReplacesOneStillWaiting() async throws {
    let saver = BoardSaver()
    let log = Log()
    let first = Task { try await saver.run(after: .milliseconds(600)) { await log.add("first") } }
    try await Task.sleep(for: .milliseconds(100))
    try await saver.run(after: .milliseconds(20)) { await log.add("second") }

    await #expect(throws: CancellationError.self) { try await first.value }
    let sent = await log.entries
    #expect(sent == ["second"])
  }

  @Test
  func aSendOnItsWayFinishesBeforeTheNextStarts() async throws {
    let saver = BoardSaver()
    let log = Log()
    let first = Task {
      try await saver.run(after: .zero) {
        await log.add("first begins")
        try await Task.sleep(for: .milliseconds(400))
        await log.add("first ends")
      }
    }
    try await Task.sleep(for: .milliseconds(150))
    try await saver.run(after: .zero) { await log.add("second") }
    try await first.value

    let sent = await log.entries
    #expect(sent == ["first begins", "first ends", "second"])
  }

  @Test
  func theSendGoesOnWhenItsCallerStops() async throws {
    // The person left the board inside the pause.
    let saver = BoardSaver()
    let log = Log()
    let screen = Task { try await saver.run(after: .milliseconds(200)) { await log.add("sent") } }
    try await Task.sleep(for: .milliseconds(50))
    screen.cancel()
    try await Task.sleep(for: .milliseconds(600))

    let sent = await log.entries
    #expect(sent == ["sent"])
  }

  @Test
  func signingOutDropsADocumentStillWaiting() async throws {
    let saver = BoardSaver()
    let log = Log()
    let waiting = Task { try await saver.run(after: .milliseconds(300)) { await log.add("sent") } }
    try await Task.sleep(for: .milliseconds(50))
    await saver.settle()

    await #expect(throws: CancellationError.self) { try await waiting.value }
    try await Task.sleep(for: .milliseconds(500))
    let sent = await log.entries
    #expect(sent.isEmpty)
  }

  @Test
  func threeSavesWhileOneIsSendingEndWithTheNewestAndNeverOverlap() async throws {
    let saver = BoardSaver()
    let log = Log()
    // A is on its way for a while.
    let first = Task {
      try await saver.run(after: .zero) {
        await log.add("A begins")
        try await Task.sleep(for: .milliseconds(700))
        await log.add("A ends")
      }
    }
    try await Task.sleep(for: .milliseconds(150))
    // B waits out its pause, and C takes its place.
    let second = Task { try await saver.run(after: .milliseconds(400)) { await log.add("B") } }
    try await Task.sleep(for: .milliseconds(100))
    try await saver.run(after: .milliseconds(20)) {
      await log.add("C begins")
      try await Task.sleep(for: .milliseconds(50))
      await log.add("C ends")
    }
    try await first.value

    await #expect(throws: CancellationError.self) { try await second.value }
    let sent = await log.entries
    #expect(sent == ["A begins", "A ends", "C begins", "C ends"])
  }

  @Test
  func aDocumentPastItsPauseStillGivesWayToANewerOne() async throws {
    let saver = BoardSaver()
    let log = Log()
    let first = Task {
      try await saver.run(after: .zero) {
        await log.add("A begins")
        try await Task.sleep(for: .milliseconds(700))
        await log.add("A ends")
      }
    }
    try await Task.sleep(for: .milliseconds(150))
    // B's pause ends while A is on its way, then C arrives: both wait for A.
    let second = Task { try await saver.run(after: .milliseconds(20)) { await log.add("B") } }
    try await Task.sleep(for: .milliseconds(150))
    try await saver.run(after: .milliseconds(20)) { await log.add("C") }
    try await first.value

    await #expect(throws: CancellationError.self) { try await second.value }
    let sent = await log.entries
    #expect(sent == ["A begins", "A ends", "C"])
  }

  @Test
  func settlingTakesBackWhatWaitsAndReturnsWhenTheSendOnItsWayHasLanded() async throws {
    // Before the account is read again: its answer must show all that was sent.
    let saver = BoardSaver()
    let log = Log()
    let first = Task {
      try await saver.run(after: .zero) {
        await log.add("A begins")
        try await Task.sleep(for: .milliseconds(500))
        await log.add("A ends")
      }
    }
    try await Task.sleep(for: .milliseconds(150))
    let second = Task { try await saver.run(after: .milliseconds(300)) { await log.add("B") } }
    try await Task.sleep(for: .milliseconds(50))
    await saver.settle()
    await log.add("settled")
    try await first.value

    await #expect(throws: CancellationError.self) { try await second.value }
    try await Task.sleep(for: .milliseconds(500))
    let sent = await log.entries
    #expect(sent == ["A begins", "A ends", "settled"])
  }
}
