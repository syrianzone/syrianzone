@testable import SyrianZone
import Foundation
import Testing

/// The device's bookmarks and what a sync with the account may change.
struct QuranBookmarksTests {
  let kursi = QuranBookmark(surah: 2, ayah: 255, page: 42, juz: 3)
  let kahf = QuranBookmark(surah: 18, ayah: 1, page: 293, juz: 15)
  let yasin = QuranBookmark(surah: 36, ayah: 1, page: 440, juz: 22)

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
  func aSyncUploadsOnlyWhatWasAddedHere() {
    let bookmarks = QuranBookmarks(saved: [yasin, kursi], synced: [kursi.id])
    #expect(bookmarks.missing(from: [kursi]) == [yasin])
    // The account lost 2:255 since: that is a removal, not something to send.
    #expect(bookmarks.missing(from: []) == [yasin])
    // The account has 36:1 from somewhere else already.
    #expect(bookmarks.missing(from: [yasin, kursi]).isEmpty)
  }

  @Test
  func aBookmarkRemovedSomewhereElseLeavesTheDevice() {
    var bookmarks = QuranBookmarks(saved: [kursi, kahf], synced: [kursi.id, kahf.id])
    bookmarks.merge(account: [kahf], uploaded: [], confirmed: [])
    #expect(bookmarks == QuranBookmarks(saved: [kahf], synced: [kahf.id]))
  }

  @Test
  func theListFollowsTheAccountsOrderUnderWhatWasAddedHere() {
    // 36:1 was saved on the website after the last sync, 1:1 here.
    let fatiha = QuranBookmark(surah: 1, ayah: 1, page: 1, juz: 1)
    var bookmarks = QuranBookmarks(saved: [fatiha, kursi, kahf], synced: [kursi.id, kahf.id])
    bookmarks.merge(account: [yasin, kursi, kahf], uploaded: [fatiha.id], confirmed: [])
    #expect(bookmarks.saved == [fatiha, yasin, kursi, kahf])
    #expect(bookmarks.synced == [fatiha.id, yasin.id, kursi.id, kahf.id])
  }

  @Test
  func anOlderSyncKeepsWhatItDidAndLeavesTheList() {
    // A newer sync saved 2:255; an older one read the account before that.
    var bookmarks = QuranBookmarks(saved: [kursi, yasin], synced: [kursi.id], pendingRemovals: [kahf.id])
    bookmarks.merge(account: [], uploaded: [yasin.id], confirmed: [kahf.id], isNewest: false)
    #expect(bookmarks == QuranBookmarks(saved: [kursi, yasin], synced: [kursi.id, yasin.id]))
  }

  @Test
  func anUploadThatFailedIsTriedAgain() {
    var bookmarks = QuranBookmarks(saved: [yasin])
    bookmarks.merge(account: [], uploaded: [], confirmed: [])
    #expect(bookmarks.saved == [yasin])
    #expect(bookmarks.missing(from: []) == [yasin])
  }

  @Test
  func aRemovalStaysPendingUntilASyncConfirmsIt() {
    var bookmarks = QuranBookmarks(saved: [kursi, kahf], synced: [kursi.id, kahf.id])
    bookmarks.toggle(kursi, signedIn: true)
    #expect(bookmarks.pendingRemovals == [kursi.id])
    // A list read before the account removed it does not bring it back.
    bookmarks.merge(account: [kursi, kahf], uploaded: [], confirmed: [])
    #expect(bookmarks.saved == [kahf])
    #expect(bookmarks.pendingRemovals == [kursi.id])
    bookmarks.merge(account: [kursi, kahf], uploaded: [], confirmed: [kursi.id])
    #expect(bookmarks == QuranBookmarks(saved: [kahf], synced: [kahf.id]))
  }

  @Test
  func aRemovalMadeSignedOutIsSentWhenTheAccountHadTheAyah() {
    var bookmarks = QuranBookmarks(saved: [kursi, kahf], synced: [kursi.id])
    bookmarks.toggle(kursi, signedIn: false)
    bookmarks.toggle(kahf, signedIn: false)
    #expect(bookmarks.pendingRemovals == [kursi.id])
  }

  @Test
  func savingAgainForgetsTheRemovalAndUploads() {
    var bookmarks = QuranBookmarks(saved: [kursi], synced: [kursi.id])
    bookmarks.toggle(kursi, signedIn: true)
    bookmarks.toggle(kursi, signedIn: true)
    #expect(bookmarks.saved == [kursi])
    #expect(bookmarks.pendingRemovals.isEmpty)
    // The account may have removed it in between.
    #expect(bookmarks.missing(from: []) == [kursi])
  }

  @Test
  func aFullAnswerDoesNotDropWhatItHasNoRoomFor() {
    // The account lists its newest 200. An older one is not a removed one.
    let newest = (1...QuranBookmarks.accountLimit).map { QuranBookmark(surah: 2, ayah: $0, page: 2, juz: 1) }
    var bookmarks = QuranBookmarks(saved: newest + [kahf], synced: (newest + [kahf]).map(\.id))
    bookmarks.merge(account: newest, uploaded: [], confirmed: [])
    #expect(bookmarks.saved == newest + [kahf])
    #expect(bookmarks.synced.contains(kahf.id))
  }

  @Test
  func anotherAccountStartsWithAnEmptyList() {
    var bookmarks = QuranBookmarks(saved: [kursi], owner: 3, synced: [kursi.id], pendingRemovals: [kahf.id])
    bookmarks.adopt(owner: 3)
    #expect(bookmarks.saved == [kursi])
    bookmarks.adopt(owner: 7)
    #expect(bookmarks == QuranBookmarks(owner: 7))
  }

  @Test
  func theFirstAccountKeepsWhatWasSavedSignedOut() {
    var bookmarks = QuranBookmarks(saved: [kursi])
    bookmarks.adopt(owner: 7)
    #expect(bookmarks == QuranBookmarks(saved: [kursi], owner: 7))
  }
}
