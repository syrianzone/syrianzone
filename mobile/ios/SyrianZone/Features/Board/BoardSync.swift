import Foundation

/// What to do when the board on the device meets the one in the account: the
/// website's table (docs/modules/board.md, section 6). A whole document wins
/// or loses. Two boards are never merged.
enum BoardSync: Equatable {
  /// Both sides hold the same board, or neither holds one the person made.
  case nothing
  /// The device's board goes to the account.
  case upload
  /// The account's board replaces the device's.
  case adopt(BoardDocument)

  /// `local` is the device's board as it was when the read of the account
  /// began, so an edit made while the answer was on its way cannot make an
  /// old board the newer one. It is nil for a board never edited here: the
  /// seeded board is not the person's work, and never replaces theirs.
  init(local: BoardDocument?, account: BoardDocument?) {
    switch (local, account) {
    case (nil, nil):
      self = .nothing
    case (_?, nil):
      self = .upload
    case (nil, let account?):
      self = .adopt(account)
    case (let local?, let account?):
      if local == account {
        self = .nothing
      } else if account.isNewer(than: local) {
        self = .adopt(account)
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

/// Sends the board to the account after a pause, the newest document only,
/// one send at a time. It belongs to no screen, so a send goes on when the
/// person leaves the board.
actor BoardSaver {
  /// Counts the calls. One that has not begun to send gives way to a newer one.
  private var newest = 0
  /// The newest call, in its pause or past it.
  private var waiting: Task<Void, Error>?
  /// The send on its way. The next begins only when it has landed, so two
  /// never overlap and an older document never lands after a newer one.
  private var sending: Task<Void, Error>?

  /// Runs `send` once `delay` has passed and no other send is on its way,
  /// unless a newer call arrives first: the replaced call throws
  /// `CancellationError`. Returns when the send has finished. A caller that
  /// stops waiting does not stop the send.
  func run(after delay: Duration, _ send: @escaping @Sendable () async throws -> Void) async throws {
    newest += 1
    let mine = newest
    waiting?.cancel()
    let work = Task {
      try await Task.sleep(for: delay)
      try await self.begin(mine, send)
    }
    waiting = work
    try await work.value
  }

  /// Takes back a document that has not begun to send, and returns when one
  /// on its way has landed: after it nothing waits and nothing is in flight.
  func settle() async {
    newest += 1
    waiting?.cancel()
    await landed()
  }

  private func begin(_ mine: Int, _ send: @escaping @Sendable () async throws -> Void) async throws {
    await landed()
    guard mine == newest else { throw CancellationError() }
    // Once it starts it is not stopped: the server may already hold it.
    let task = Task { try await send() }
    sending = task
    defer {
      if sending == task {
        sending = nil
      }
    }
    try await task.value
  }

  /// Returns when no send is on its way.
  private func landed() async {
    while let running = sending {
      _ = await running.result
      if sending == running {
        sending = nil
      }
    }
  }
}
