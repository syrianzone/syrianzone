import Foundation

/// What to do when the board on the device meets the one in the account: the
/// website's table (docs/modules/board.md, section 6). A whole document wins
/// or loses. Two boards are never merged.
enum BoardSync: Equatable {
  /// Both sides hold the same board, or neither holds one the person made.
  case nothing
  /// The device's board goes to the account.
  case upload
  /// The account's board replaces the device's. `replaced` is what the device
  /// had, kept so the person can take it back.
  case adopt(BoardDocument, replaced: BoardDocument?)

  /// `local` is nil for a board that was never edited here: the seeded board
  /// is not the person's work, so it never replaces a board in the account.
  init(local: BoardDocument?, account: BoardDocument?) {
    switch (local, account) {
    case (nil, nil):
      self = .nothing
    case (_?, nil):
      self = .upload
    case (nil, let account?):
      self = .adopt(account, replaced: nil)
    case (let local?, let account?):
      if local == account {
        self = .nothing
      } else if account.isNewer(than: local) {
        self = .adopt(account, replaced: local)
      } else {
        self = .upload
      }
    }
  }
}

extension BoardDocument {
  /// The website's `Date.parse(a) > Date.parse(b)`: a stamp that cannot be
  /// read is never the newer one, so the device's board wins a doubt.
  func isNewer(than other: BoardDocument) -> Bool {
    guard let mine = Self.date(updatedAt), let theirs = Self.date(other.updatedAt) else { return false }
    return mine > theirs
  }

  private static func date(_ stamp: String) -> Date? {
    (try? Date(stamp, strategy: Date.ISO8601FormatStyle(includingFractionalSeconds: true))) ?? (try? Date(stamp, strategy: .iso8601))
  }
}
