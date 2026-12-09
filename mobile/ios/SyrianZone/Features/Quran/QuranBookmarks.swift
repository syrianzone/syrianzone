import Foundation

/// A saved ayah, as the website and `/v1/quran-bookmarks` keep it.
struct QuranBookmark: Codable, Equatable, Identifiable, Sendable {
  var surah: Int
  var ayah: Int
  var page: Int
  var juz: Int

  var id: AyahID {
    AyahID(surah: surah, ayah: ayah)
  }
}

/// The saved ayahs on this device. It is the copy the reader shows. Signed
/// in, a sync sends the account what changed here and takes what changed
/// there.
struct QuranBookmarks: Codable, Equatable, Sendable {
  /// The account answers with its newest 200 (`QuranBookmarks::LIMIT`).
  static let accountLimit = 200

  /// Newest first.
  var saved: [QuranBookmark] = []
  /// The account the list was last synced with. Another account gets none
  /// of it.
  var owner: Int?
  /// What the account had at the last sync and this device still has. A
  /// saved ayah that is not here was added on this device. One that is here
  /// and is gone from the account was removed somewhere else.
  var synced: [AyahID] = []
  /// Removed here and not yet from the account, so that a sync does not
  /// bring them back. Only a sync that sent the removal takes one out.
  var pendingRemovals: [AyahID] = []

  func contains(_ id: AyahID) -> Bool {
    saved.contains { $0.id == id }
  }

  /// Before a sync as account `id`: what another account left here goes.
  mutating func adopt(owner id: Int) {
    if let last = owner, last != id {
      self = QuranBookmarks()
    }
    owner = id
  }

  /// Saves the ayah, or removes it when it is saved.
  mutating func toggle(_ bookmark: QuranBookmark, signedIn: Bool) {
    pendingRemovals.removeAll { $0 == bookmark.id }
    guard contains(bookmark.id) else {
      saved.insert(bookmark, at: 0)
      return
    }
    saved.removeAll { $0.id == bookmark.id }
    // Signed in, the account can have it from a sync that did not end.
    if signedIn || synced.contains(bookmark.id) {
      pendingRemovals.append(bookmark.id)
    }
    synced.removeAll { $0 == bookmark.id }
  }

  /// What a sync uploads: saved here since the last sync, and not on the
  /// account.
  func missing(from account: [QuranBookmark]) -> [QuranBookmark] {
    saved.filter { bookmark in !synced.contains(bookmark.id) && !account.contains { $0.id == bookmark.id } }
  }

  /// Takes in a sync: the account's list as it was read, the bookmarks the
  /// account then took (`uploaded`) and the removals it then made
  /// (`confirmed`). The list follows the account's order, under what was
  /// added here. A sync that is not the newest (another window started one
  /// since) read the account before that one changed it: it keeps what it
  /// did and leaves the list as it is.
  mutating func merge(account: [QuranBookmark], uploaded: [AyahID], confirmed: [AyahID], isNewest: Bool = true) {
    pendingRemovals.removeAll(where: confirmed.contains)
    guard isNewest else {
      synced += uploaded.filter { id in contains(id) && !synced.contains(id) }
      return
    }
    let kept = account.filter { !confirmed.contains($0.id) && !pendingRemovals.contains($0.id) }
    let rest = saved.filter { bookmark in !kept.contains { $0.id == bookmark.id } }
    let added = rest.filter { !synced.contains($0.id) }
    // An ayah the account had and no longer lists was removed somewhere
    // else, and goes. Not so when the answer is full: it may only be older.
    let older = account.count < Self.accountLimit ? [] : rest.filter { synced.contains($0.id) }
    saved = added + kept + older
    synced = added.map(\.id).filter(uploaded.contains) + (kept + older).map(\.id)
  }
}
