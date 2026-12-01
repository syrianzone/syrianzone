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

/// The saved ayahs on this device. It is the copy the reader shows: the
/// account hears of each change, and catches up at the next sync when it
/// could not be reached.
struct QuranBookmarks: Codable, Equatable, Sendable {
  /// Newest first.
  var saved: [QuranBookmark] = []
  /// Removed here while signed in and not yet from the account, so that a
  /// sync does not bring them back.
  var pendingRemovals: [AyahID] = []

  func contains(_ id: AyahID) -> Bool {
    saved.contains { $0.id == id }
  }

  /// Saves the ayah, or removes it when it is saved.
  mutating func toggle(_ bookmark: QuranBookmark, signedIn: Bool) {
    pendingRemovals.removeAll { $0 == bookmark.id }
    if contains(bookmark.id) {
      saved.removeAll { $0.id == bookmark.id }
      if signedIn {
        pendingRemovals.append(bookmark.id)
      }
    } else {
      saved.insert(bookmark, at: 0)
    }
  }

  /// What the account lacks.
  func missing(from account: [QuranBookmark]) -> [QuranBookmark] {
    saved.filter { bookmark in !account.contains { $0.id == bookmark.id } }
  }

  /// Takes in the account's list, as it was before `confirmed` were removed
  /// from it: adds what this device lacks and did not remove.
  mutating func merge(account: [QuranBookmark], confirmed: [AyahID]) {
    let new = account.filter { !contains($0.id) && !pendingRemovals.contains($0.id) }
    saved += new
    pendingRemovals.removeAll(where: confirmed.contains)
  }
}
