@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing
import UIKit

/// The signed-in paths of the account pages, on a fake client: nothing here
/// reaches the server. The account is shared state, so the tests run one at
/// a time.
@MainActor
@Suite(.serialized)
struct AccountFeaturesTests {
  private static let user = AccountUser(id: 7, name: "سارة", email: "sara@example.com", avatarURL: nil)
  private static let otherUser = AccountUser(id: 8, name: "ليلى", email: "layla@example.com", avatarURL: nil)

  @Test
  func aRefusedTokenShowsTheSignedOutStateNotARetry() async {
    let state = MyPlacesFeature.State()
    state.$account.withLock { $0 = Self.user }
    let store = TestStore(initialState: state) {
      MyPlacesFeature()
    } withDependencies: {
      $0.myAccountClient.myPlaces = { throw AccountError.signedOut }
    }
    store.exhaustivity = .off

    await store.send(.task)
    await store.receive(\.failed)
    #expect(store.state.account == nil)
    #expect(store.state.loading == .idle)
    #expect(store.state.places.isEmpty)
  }

  @Test
  func aFailedAvatarUploadSaysWhyAndKeepsTheAccount() async {
    let state = AccountFeature.State()
    state.$user.withLock { $0 = Self.user }
    let store = TestStore(initialState: state) {
      AccountFeature()
    } withDependencies: {
      $0.myAccountClient.uploadAvatar = { _ in throw AccountError.failed("تعذر معالجة الصورة") }
    }
    store.exhaustivity = .off

    let picture = Self.picture
    await store.send(.avatarPicked { picture })
    await store.receive(\.profileFailed)
    #expect(store.state.uploadingAvatar == false)
    #expect(store.state.notice == AccountNotice(field: .avatar, text: "تعذر معالجة الصورة", failed: true))
    #expect(store.state.user == Self.user)
  }

  @Test
  func anUnreadablePictureIsRefusedBeforeUpload() async {
    let state = AccountFeature.State()
    state.$user.withLock { $0 = Self.user }
    // The client is left unimplemented: calling it would fail the test.
    let store = TestStore(initialState: state) { AccountFeature() }
    store.exhaustivity = .off

    await store.send(.avatarPicked { Data("not an image".utf8) })
    await store.receive(\.profileFailed)
    #expect(store.state.notice?.field == .avatar)
    #expect(store.state.notice?.failed == true)
  }

  @Test
  func answersAfterSignOutAreDropped() async {
    let state = AccountFeature.State()
    state.$user.withLock { $0 = nil }
    let store = TestStore(initialState: state) { AccountFeature() }

    // Exhaustive: neither answer may bring the account back or change the page.
    await store.send(.renamed(Self.user))
    await store.send(.avatarUploaded(URL(string: "https://syrian.zone/avatar.jpg"), accountID: Self.user.id))
  }

  @Test
  func aRefusedManageCallClosesTheSheetAndSignsOut() async {
    var state = MyPlacesFeature.State()
    state.$account.withLock { $0 = Self.user }
    state.places = [Self.place()]
    state.managing = ManagePlaceFeature.State(place: Self.place())
    let store = TestStore(initialState: state) {
      MyPlacesFeature()
    } withDependencies: {
      $0.myAccountClient.place = { _ in throw AccountError.signedOut }
    }
    store.exhaustivity = .off

    await store.send(.managing(.presented(.task)))
    await store.receive(\.managing.presented.delegate)
    #expect(store.state.managing == nil)
    #expect(store.state.account == nil)
    #expect(store.state.places.isEmpty)
  }

  @Test
  func detailsTypedDuringASaveStayUnsaved() async {
    let clock = TestClock()
    var state = ManagePlaceFeature.State(place: Self.place())
    state.$account.withLock { $0 = Self.user }
    state.detail = Self.detail
    state.name = Self.detail.name
    state.category = .historical
    state.description = Self.detail.description
    let store = TestStore(initialState: state) {
      ManagePlaceFeature()
    } withDependencies: {
      $0.myAccountClient.updatePlace = { _, _ in try await clock.sleep(for: .seconds(1)) }
    }
    store.exhaustivity = .off

    await store.send(.binding(.set(\.name, "قلعة حلب الكبرى")))
    await store.send(.saveDetailsTapped)
    // Typed while the name is on its way: the server never gets it.
    await store.send(.binding(.set(\.description, "وصف كُتب والحفظ جارٍ، فلم يصل إلى الخادم.")))
    await clock.advance(by: .seconds(1))
    await store.receive(\.detailsSaved)
    #expect(store.state.detail?.name == "قلعة حلب الكبرى")
    #expect(store.state.changes?.name == nil)
    #expect(store.state.changes?.description == "وصف كُتب والحفظ جارٍ، فلم يصل إلى الخادم.")
  }

  @Test
  func anotherAccountReplacesThePreviousAccountsPlaces() async {
    var state = MyPlacesFeature.State()
    state.$account.withLock { $0 = Self.user }
    state.places = [Self.place()]
    state.loadedFor = Self.user.id
    // Another window signs out and signs in with another account.
    state.$account.withLock { $0 = Self.otherUser }
    let theirs = Self.place(id: 30)
    let store = TestStore(initialState: state) {
      MyPlacesFeature()
    } withDependencies: {
      $0.myAccountClient.myPlaces = {
        MyPlacesPage(data: [theirs], meta: .init(pagination: .init(currentPage: 1, lastPage: 1, perPage: 20, total: 1)))
      }
    }
    store.exhaustivity = .off

    await store.send(.task)
    await store.receive(\.loaded)
    #expect(store.state.places.map(\.id) == [30])
    #expect(store.state.loadedFor == Self.otherUser.id)
  }

  @Test
  func theNameFieldFollowsTheAccountNowSignedIn() async {
    var state = AccountFeature.State()
    state.name = Self.user.name
    state.nameAccountID = Self.user.id
    state.$user.withLock { $0 = Self.otherUser }
    let store = TestStore(initialState: state) { AccountFeature() }

    // Exhaustive: the field filled for the last account cannot rename this one.
    await store.send(.saveNameTapped)
    await store.send(.userLoaded(Self.otherUser)) {
      $0.name = Self.otherUser.name
      $0.nameAccountID = Self.otherUser.id
    }
  }

  @Test
  func aPlacePhotoThatFailsToLoadSaysSoUnderTheSpinner() async {
    let state = ManagePlaceFeature.State(place: Self.place())
    state.$account.withLock { $0 = Self.user }
    let store = TestStore(initialState: state) { ManagePlaceFeature() }

    // Exhaustive: busy shows at once, and the load error reaches the notice.
    await store.send(.photoPicked { throw URLError(.notConnectedToInternet) }) {
      $0.busy = .addingPhoto
    }
    await store.receive(\.failed) {
      $0.busy = nil
      $0.notice = AccountNotice(field: .photos, text: "تعذّر تحميل الصورة من مكتبة الصور.", failed: true)
    }
  }

  @Test
  func aPhotoPickedDuringAnotherChangeSaysToWait() async {
    var state = ManagePlaceFeature.State(place: Self.place())
    state.$account.withLock { $0 = Self.user }
    state.busy = .details
    let store = TestStore(initialState: state) { ManagePlaceFeature() }

    await store.send(.photoPicked { Data() }) {
      $0.notice = AccountNotice(field: .photos, text: "انتظر حتى ينتهي التعديل الجاري، ثم اختر الصورة من جديد.", failed: true)
    }
  }

  @Test
  func anAvatarThatFailsToLoadSaysSo() async {
    let state = AccountFeature.State()
    state.$user.withLock { $0 = Self.user }
    let store = TestStore(initialState: state) { AccountFeature() }

    await store.send(.avatarPicked { throw URLError(.notConnectedToInternet) }) {
      $0.uploadingAvatar = true
    }
    await store.receive(\.profileFailed) {
      $0.uploadingAvatar = false
      $0.notice = AccountNotice(field: .avatar, text: "تعذّر تحميل الصورة من مكتبة الصور.", failed: true)
    }
  }

  /// A 300 by 300 pixel PNG.
  private static var picture: Data {
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    return UIGraphicsImageRenderer(size: CGSize(width: 300, height: 300), format: format).pngData { context in
      context.fill(CGRect(x: 0, y: 0, width: 300, height: 300))
    }
  }

  private static func place(id: Int = 12) -> MyPlace {
    MyPlace(
      id: id,
      name: "قلعة حلب",
      category: "historical",
      description: "قلعة تاريخية في قلب مدينة حلب.",
      lat: 36.1993,
      lng: 37.1626,
      thumbUrl: nil,
      savesCount: 0,
      url: "/mishwar/\(id)",
      status: "rejected",
      rejectionReason: "الصور غير واضحة",
      createdAt: nil
    )
  }

  private static let detail = PlaceDetail(
    id: 12,
    name: "قلعة حلب",
    category: "historical",
    description: "قلعة تاريخية في قلب مدينة حلب.",
    lat: 36.1993,
    lng: 37.1626,
    thumbUrl: nil,
    savesCount: 0,
    url: "/mishwar/12",
    status: "rejected",
    user: .init(id: 7, name: "سارة", avatarUrl: nil, level: 1, points: 0),
    photos: [],
    savedByMe: false,
    createdAt: nil
  )
}
