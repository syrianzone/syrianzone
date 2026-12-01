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

    // The account is newer: it replaces the device's, which is kept to take back.
    #expect(BoardSync(local: older, account: newer) == .adopt(newer, replaced: older))
    // The device is newer, or the two are as old as each other: the device's goes up.
    #expect(BoardSync(local: newer, account: older) == .upload)
    #expect(BoardSync(local: older, account: Self.board(older.updatedAt, note: "هناك")) == .upload)
    // The same board on both sides needs no request.
    #expect(BoardSync(local: older, account: older) == .nothing)
  }

  @Test
  func aBoardNeverEditedHereNeverReplacesTheAccounts() {
    let account = Self.board("2020-01-01T00:00:00.000Z", note: "قديمة")
    #expect(BoardSync(local: nil, account: account) == .adopt(account, replaced: nil))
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
