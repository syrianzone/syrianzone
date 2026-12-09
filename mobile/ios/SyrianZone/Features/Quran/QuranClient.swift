import ComposableArchitecture
import Foundation

extension SharedKey where Self == FileStorageKey<QuranBookmarks>.Default {
  /// The ayahs saved on this device.
  static var quranBookmarks: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "quran-bookmarks.json")), default: QuranBookmarks()]
  }
}

/// The account's side of the bookmarks (`/v1/quran-bookmarks`), called as
/// the website calls it (resources/js/Domain/quran/bookmarksApi.ts).
@DependencyClient
struct QuranClient: Sendable {
  var bookmarks: @Sendable () async throws -> [QuranBookmark]
  /// Saves the ayah, or updates the page and juz of one already saved.
  var save: @Sendable (_ bookmark: QuranBookmark) async throws -> Void
  var remove: @Sendable (_ id: AyahID) async throws -> Void
}

extension DependencyValues {
  var quranClient: QuranClient {
    get { self[QuranClient.self] }
    set { self[QuranClient.self] = newValue }
  }
}

extension QuranClient: DependencyKey {
  static let liveValue = QuranClient(
    bookmarks: {
      let account = AccountSession.shared
      try await account.renewIfNeeded()
      switch try await account.client.v1_quranBookmarks_index() {
      case .ok(let ok):
        return try ok.body.json.data.map { QuranBookmark(surah: $0.surah, ayah: $0.ayah, page: $0.page, juz: $0.juz) }
      case .unauthorized: throw account.refused()
      default: throw URLError(.badServerResponse)
      }
    },
    save: { bookmark in
      let account = AccountSession.shared
      try await account.renewIfNeeded()
      let body = Operations.V1_quranBookmarks_store.Input.Body.json(
        .init(surah: bookmark.surah, ayah: bookmark.ayah, page: bookmark.page, juz: bookmark.juz)
      )
      switch try await account.client.v1_quranBookmarks_store(body: body) {
      case .created: return
      case .unauthorized: throw account.refused()
      default: throw URLError(.badServerResponse)
      }
    },
    remove: { id in
      let account = AccountSession.shared
      try await account.renewIfNeeded()
      switch try await account.client.v1_quranBookmarks_destroy(path: .init(surah: id.surah, ayah: id.ayah)) {
      // Not on the account is as good as removed from it.
      case .noContent, .notFound: return
      case .unauthorized: throw account.refused()
      default: throw URLError(.badServerResponse)
      }
    }
  )
}
