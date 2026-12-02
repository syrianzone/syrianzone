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

  @Test
  func aRefusedTokenShowsTheSignedOutStateNotARetry() async {
    var state = MyPlacesFeature.State()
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
    var state = AccountFeature.State()
    state.$user.withLock { $0 = Self.user }
    let store = TestStore(initialState: state) {
      AccountFeature()
    } withDependencies: {
      $0.myAccountClient.uploadAvatar = { _ in throw AccountError.failed("تعذر معالجة الصورة") }
    }
    store.exhaustivity = .off

    await store.send(.avatarPicked(Self.picture))
    await store.receive(\.profileFailed)
    #expect(store.state.uploadingAvatar == false)
    #expect(store.state.notice == AccountNotice(field: .avatar, text: "تعذر معالجة الصورة", failed: true))
    #expect(store.state.user == Self.user)
  }

  @Test
  func anUnreadablePictureIsRefusedBeforeUpload() async {
    var state = AccountFeature.State()
    state.$user.withLock { $0 = Self.user }
    // The client is left unimplemented: calling it would fail the test.
    let store = TestStore(initialState: state) { AccountFeature() }
    store.exhaustivity = .off

    await store.send(.avatarPicked(Data("not an image".utf8)))
    await store.receive(\.profileFailed)
    #expect(store.state.notice?.field == .avatar)
    #expect(store.state.notice?.failed == true)
  }

  @Test
  func answersAfterSignOutAreDropped() async {
    var state = AccountFeature.State()
    state.$user.withLock { $0 = nil }
    let store = TestStore(initialState: state) { AccountFeature() }

    // Exhaustive: neither answer may bring the account back or change the page.
    await store.send(.renamed(Self.user))
    await store.send(.avatarUploaded(URL(string: "https://syrian.zone/avatar.jpg")))
  }

  @Test
  func aRefusedManageCallClosesTheSheetAndSignsOut() async {
    var state = MyPlacesFeature.State()
    state.$account.withLock { $0 = Self.user }
    state.places = [Self.place]
    state.managing = ManagePlaceFeature.State(place: Self.place)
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

  /// A 300 by 300 pixel PNG.
  private static var picture: Data {
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    return UIGraphicsImageRenderer(size: CGSize(width: 300, height: 300), format: format).pngData { context in
      context.fill(CGRect(x: 0, y: 0, width: 300, height: 300))
    }
  }

  private static let place = MyPlace(
    id: 12,
    name: "قلعة حلب",
    category: "historical",
    description: "قلعة تاريخية في قلب مدينة حلب.",
    lat: 36.1993,
    lng: 37.1626,
    thumbUrl: nil,
    savesCount: 0,
    url: "/mishwar/12-qalat-halab",
    status: "rejected",
    rejectionReason: "الصور غير واضحة",
    createdAt: nil
  )
}
