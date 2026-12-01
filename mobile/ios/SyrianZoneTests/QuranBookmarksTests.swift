@testable import SyrianZone
import Foundation
import Testing

/// The device's bookmarks and what a sync with the account may change.
struct QuranBookmarksTests {
  let kursi = QuranBookmark(surah: 2, ayah: 255, page: 42, juz: 3)
  let kahf = QuranBookmark(surah: 18, ayah: 1, page: 293, juz: 15)

  @Test
  func togglingSavesThenRemoves() {
    var bookmarks = QuranBookmarks()
    bookmarks.toggle(kursi, signedIn: false)
    bookmarks.toggle(kahf, signedIn: false)
    #expect(bookmarks.saved == [kahf, kursi])
    bookmarks.toggle(kursi, signedIn: false)
    #expect(bookmarks.saved == [kahf])
    #expect(bookmarks.pendingRemovals.isEmpty)
  }

  @Test
  func aSyncAddsWhatTheAccountHasAndUploadsWhatItLacks() {
    var bookmarks = QuranBookmarks(saved: [kursi])
    #expect(bookmarks.missing(from: [kahf]) == [kursi])
    bookmarks.merge(account: [kahf, kursi], confirmed: [])
    #expect(bookmarks.saved == [kursi, kahf])
  }

  @Test
  func aRemovalTheAccountHasNotHeardOfDoesNotComeBack() {
    var bookmarks = QuranBookmarks(saved: [kursi, kahf])
    bookmarks.toggle(kursi, signedIn: true)
    #expect(bookmarks.pendingRemovals == [kursi.id])
    // The account could not be reached: its list still has the ayah.
    bookmarks.merge(account: [kursi, kahf], confirmed: [])
    #expect(bookmarks.saved == [kahf])
    #expect(bookmarks.pendingRemovals == [kursi.id])
    // The next sync removes it there too.
    bookmarks.merge(account: [kursi, kahf], confirmed: [kursi.id])
    #expect(bookmarks.saved == [kahf])
    #expect(bookmarks.pendingRemovals.isEmpty)
  }

  @Test
  func savingAgainForgetsTheRemoval() {
    var bookmarks = QuranBookmarks(saved: [kursi])
    bookmarks.toggle(kursi, signedIn: true)
    bookmarks.toggle(kursi, signedIn: true)
    #expect(bookmarks.saved == [kursi])
    #expect(bookmarks.pendingRemovals.isEmpty)
  }
}
