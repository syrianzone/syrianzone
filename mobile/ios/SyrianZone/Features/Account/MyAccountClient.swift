import ComposableArchitecture
import Foundation
import ImageIO
import OpenAPIRuntime
import SwiftUI
import UniformTypeIdentifiers

typealias MyPlacesPage = Operations.V1_my_places_index.Output.Ok.Body.JsonPayload
typealias MyPlace = MyPlacesPage.DataPayloadPayload
typealias SavedPlacesPage = Operations.V1_my_saves_index.Output.Ok.Body.JsonPayload
typealias SavedPlace = SavedPlacesPage.DataPayloadPayload
typealias MyPlacePhoto = PlaceDetail.PhotosPayloadPayload
typealias RotatedPhoto = Operations.V1_my_placePhotos_rotate.Output.Ok.Body.JsonPayload.DataPayload
typealias MyPlaceChanges = Operations.V1_my_places_update.Input.Body.JsonPayload
/// Loads a picked photo's data. An original kept only in iCloud downloads
/// here, so it runs inside the upload's effect, under its spinner.
typealias PhotoLoad = @Sendable () async throws -> Data?

/// The account pages' own signed-in calls: the profile, deleting the
/// account, the account's saves, and the places the person submitted to
/// Mishwar. Every call renews the token first and forgets it on a 401.
@DependencyClient
struct MyAccountClient: Sendable {
  var rename: @Sendable (_ name: String) async throws -> AccountUser
  /// Uploads a JPEG; returns the new picture's address.
  var uploadAvatar: @Sendable (_ jpeg: Data) async throws -> URL?
  var deleteAccount: @Sendable () async throws -> Void
  var savedPlaces: @Sendable (_ page: Int) async throws -> SavedPlacesPage
  var myPlaces: @Sendable () async throws -> MyPlacesPage
  /// The place as its owner sees it, pending or rejected included.
  var place: @Sendable (_ id: Int) async throws -> PlaceDetail
  var updatePlace: @Sendable (_ id: Int, _ changes: MyPlaceChanges) async throws -> Void
  var movePlace: @Sendable (_ id: Int, _ coordinate: TypedCoordinate) async throws -> Void
  var addPhoto: @Sendable (_ placeID: Int, _ jpeg: Data) async throws -> MyPlacePhoto
  var rotatePhoto: @Sendable (_ id: Int) async throws -> RotatedPhoto
  var deletePhoto: @Sendable (_ id: Int) async throws -> Void
  var deletePlace: @Sendable (_ id: Int) async throws -> Void
  var resubmitPlace: @Sendable (_ id: Int) async throws -> Void
}

extension DependencyValues {
  var myAccountClient: MyAccountClient {
    get { self[MyAccountClient.self] }
    set { self[MyAccountClient.self] = newValue }
  }
}

extension MyAccountClient: DependencyKey {
  static let testValue = MyAccountClient()

  static let liveValue: MyAccountClient = {
    let account = AccountSession.shared
    let client = account.client
    // Some of these routes allow 20 requests an hour, so the message names no wait.
    let busy = AccountError.failed("محاولات كثيرة، انتظر قليلاً ثم أعد المحاولة.")

    return MyAccountClient(
      rename: { name in
        try await account.renewIfNeeded()
        switch try await client.v1_account_update(body: .json(.init(name: name))) {
        case .ok(let ok):
          let user = try ok.body.json.data
          return AccountUser(id: user.id, name: user.name, email: user.email, avatarURL: user.avatarUrl.flatMap(URL.init(string:)))
        case .unauthorized: throw account.refused()
        case .unprocessableContent(let response): throw refusal(response)
        case .tooManyRequests: throw busy
        case .found, .undocumented: throw AccountError.failed("تعذّر تحديث الحساب.")
        }
      },
      uploadAvatar: { jpeg in
        try await account.renewIfNeeded()
        let body: MultipartBody<Operations.V1_account_avatar_store.Input.Body.MultipartFormPayload> = [
          .avatar(.init(payload: .init(body: HTTPBody(jpeg)), filename: "avatar.jpg"))
        ]
        switch try await client.v1_account_avatar_store(body: .multipartForm(body)) {
        case .ok(let ok): return try URL(string: ok.body.json.data.avatarUrl)
        case .unauthorized: throw account.refused()
        case .unprocessableContent(let response): throw refusal(response)
        case .tooManyRequests: throw busy
        case .undocumented: throw AccountError.failed("تعذّر رفع الصورة.")
        }
      },
      deleteAccount: {
        try await account.renewIfNeeded()
        switch try await client.v1_account_destroy() {
        case .noContent: return
        case .unauthorized: throw account.refused()
        case .tooManyRequests: throw busy
        case .undocumented: throw AccountError.failed("تعذّر حذف الحساب حالياً.")
        }
      },
      savedPlaces: { page in
        try await account.renewIfNeeded()
        switch try await client.v1_my_saves_index(query: .init(page: page)) {
        case .ok(let ok): return try ok.body.json
        case .unauthorized: throw account.refused()
        default: throw AccountError.failed("تعذّر تحميل المحفوظات.")
        }
      },
      myPlaces: {
        try await account.renewIfNeeded()
        switch try await client.v1_my_places_index() {
        case .ok(let ok): return try ok.body.json
        case .unauthorized: throw account.refused()
        default: throw AccountError.failed("تعذّر تحميل القائمة.")
        }
      },
      place: { id in
        try await account.renewIfNeeded()
        switch try await client.v1_places_show(path: .init(id: id)) {
        case .ok(let ok): return try ok.body.json.data
        case .undocumented(statusCode: 401, _): throw account.refused()
        default: throw AccountError.failed("تعذّر تحميل بيانات المكان، أعد المحاولة لاحقاً")
        }
      },
      updatePlace: { id, changes in
        try await account.renewIfNeeded()
        switch try await client.v1_my_places_update(path: .init(id: id), body: .json(changes)) {
        case .ok: return
        case .unauthorized: throw account.refused()
        case .unprocessableContent(let response): throw refusal(response)
        case .forbidden(let response): throw AccountError.failed((try? response.body.json.message) ?? "تعذّر الحفظ.")
        case .conflict(let response): throw AccountError.failed((try? response.body.json.message) ?? "تعذّر الحفظ.")
        case .tooManyRequests: throw busy
        case .notFound, .undocumented: throw AccountError.failed("تعذّر الحفظ.")
        }
      },
      movePlace: { id, coordinate in
        try await account.renewIfNeeded()
        let body = Operations.V1_my_places_location_update.Input.Body.json(.init(lat: coordinate.lat, lng: coordinate.lng))
        switch try await client.v1_my_places_location_update(path: .init(id: id), body: body) {
        case .ok: return
        case .unauthorized: throw account.refused()
        case .unprocessableContent(let response): throw refusal(response)
        case .forbidden(let response): throw AccountError.failed((try? response.body.json.message) ?? "تعذّر تحديث الموقع.")
        case .conflict(let response): throw AccountError.failed((try? response.body.json.message) ?? "تعذّر تحديث الموقع.")
        case .tooManyRequests: throw busy
        case .notFound, .undocumented: throw AccountError.failed("تعذّر تحديث الموقع.")
        }
      },
      addPhoto: { id, jpeg in
        try await account.renewIfNeeded()
        let body: MultipartBody<Operations.V1_my_places_photos_store.Input.Body.MultipartFormPayload> = [
          .photo(.init(payload: .init(body: HTTPBody(jpeg)), filename: "photo.jpg"))
        ]
        switch try await client.v1_my_places_photos_store(path: .init(id: id), body: .multipartForm(body)) {
        case .created(let created):
          let photo = try created.body.json.data
          return MyPlacePhoto(id: photo.id, thumbUrl: photo.thumbUrl, displayUrl: photo.displayUrl, sort: photo.sort)
        case .unauthorized: throw account.refused()
        case .unprocessableContent(let response): throw refusal(response)
        case .forbidden(let response): throw AccountError.failed((try? response.body.json.message) ?? "تعذّر رفع الصورة.")
        case .conflict(let response): throw AccountError.failed((try? response.body.json.message) ?? "تعذّر رفع الصورة.")
        case .tooManyRequests: throw busy
        case .notFound, .undocumented: throw AccountError.failed("تعذّر رفع الصورة.")
        }
      },
      rotatePhoto: { id in
        try await account.renewIfNeeded()
        switch try await client.v1_my_placePhotos_rotate(path: .init(id: id)) {
        case .ok(let ok): return try ok.body.json.data
        case .unauthorized: throw account.refused()
        case .forbidden(let response): throw AccountError.failed((try? response.body.json.message) ?? "تعذّر تدوير الصورة.")
        case .unprocessableContent(let response): throw AccountError.failed((try? response.body.json.message) ?? "تعذّر تدوير الصورة.")
        case .tooManyRequests: throw busy
        case .notFound, .undocumented: throw AccountError.failed("تعذّر تدوير الصورة.")
        }
      },
      deletePhoto: { id in
        try await account.renewIfNeeded()
        switch try await client.v1_my_placePhotos_destroy(path: .init(id: id)) {
        case .ok: return
        case .unauthorized: throw account.refused()
        case .forbidden(let response): throw AccountError.failed((try? response.body.json.message) ?? "تعذّر حذف الصورة.")
        case .conflict(let response): throw AccountError.failed((try? response.body.json.message) ?? "تعذّر حذف الصورة.")
        case .unprocessableContent(let response): throw AccountError.failed((try? response.body.json.message) ?? "تعذّر حذف الصورة.")
        case .tooManyRequests: throw busy
        case .notFound, .undocumented: throw AccountError.failed("تعذّر حذف الصورة.")
        }
      },
      deletePlace: { id in
        try await account.renewIfNeeded()
        switch try await client.v1_my_places_destroy(path: .init(id: id)) {
        case .noContent: return
        case .unauthorized: throw account.refused()
        case .forbidden(let response): throw AccountError.failed((try? response.body.json.message) ?? "تعذّر حذف المكان.")
        case .tooManyRequests: throw busy
        case .notFound, .undocumented: throw AccountError.failed("تعذّر حذف المكان.")
        }
      },
      resubmitPlace: { id in
        try await account.renewIfNeeded()
        switch try await client.v1_my_places_resubmit(path: .init(id: id)) {
        case .ok: return
        case .unauthorized: throw account.refused()
        case .badRequest(let response): throw AccountError.failed((try? response.body.json.message) ?? "لا يمكن إعادة إرسال هذا المكان")
        case .forbidden(let response): throw AccountError.failed((try? response.body.json.message) ?? "تعذّرت إعادة الإرسال.")
        case .conflict(let response): throw AccountError.failed((try? response.body.json.message) ?? "تعذّرت إعادة الإرسال.")
        case .tooManyRequests: throw busy
        case .notFound, .undocumented: throw AccountError.failed("تعذّرت إعادة الإرسال.")
        }
      }
    )
  }()
}

/// A 422's first field message, which the server writes in Arabic.
///
/// NOTE: a 422 the server sends without an `errors` field (a refused image,
/// "no changes") does not decode, so the call throws and the screen shows
/// its general message instead.
private func refusal(_ response: Components.Responses.ValidationException) -> AccountError {
  let body = try? response.body.json
  return .failed(body?.errors.additionalProperties.values.first?.first ?? body?.message ?? "تحقّق من البيانات المدخلة.")
}

// MARK: - Uploads

/// A picked photo made ready to upload: upright, at most 2048 pixels on its
/// long side, and a JPEG. ImageIO scales it while it decodes, so a 48 MP
/// photo is never decoded in full, and the work stays off the main actor.
enum UploadImage {
  /// nil when the data is no image, or its short side is under `minSide`.
  static func jpeg(_ data: Data, minSide: Int) -> Data? {
    guard
      let source = CGImageSourceCreateWithData(data as CFData, nil),
      let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
      let width = properties[kCGImagePropertyPixelWidth] as? Int,
      let height = properties[kCGImagePropertyPixelHeight] as? Int,
      let longSide = UploadSize.longSide(width: width, height: height, minSide: minSide),
      let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceThumbnailMaxPixelSize: longSide
      ] as CFDictionary)
    else { return nil }
    // JPEG has no transparency: paint the clear pixels of a PNG white, not black.
    let rect = CGRect(x: 0, y: 0, width: image.width, height: image.height)
    let output = NSMutableData()
    guard
      let context = CGContext(
        data: nil,
        width: image.width,
        height: image.height,
        bitsPerComponent: 8,
        bytesPerRow: 0,
        space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue
      ),
      let destination = CGImageDestinationCreateWithData(output as CFMutableData, UTType.jpeg.identifier as CFString, 1, nil)
    else { return nil }
    context.setFillColor(CGColor(gray: 1, alpha: 1))
    context.fill(rect)
    context.draw(image, in: rect)
    guard let flat = context.makeImage() else { return nil }
    CGImageDestinationAddImage(destination, flat, [kCGImageDestinationLossyCompressionQuality: 0.8] as CFDictionary)
    return CGImageDestinationFinalize(destination) ? output as Data : nil
  }
}

// MARK: - Shared views

/// What came of a save on an account page, shown under the part it concerns.
struct AccountNotice: Equatable, Sendable {
  enum Field: Equatable, Sendable {
    case avatar, name, account, place, details, photos, location
  }

  let field: Field
  let text: String
  var failed = false
}

extension Pill {
  /// A submitted place's review state, worded as on the website.
  init(placeStatus status: String) {
    switch status {
    case "approved": self.init(text: "مقبول", color: .green)
    case "rejected": self.init(text: "مرفوض", color: .red)
    default: self.init(text: "قيد المراجعة", color: .orange)
    }
  }
}

/// A section footer: the notice for this part of the form, or its hint.
struct NoticeFooter: View {
  let notice: AccountNotice?
  let field: AccountNotice.Field
  var hint: String?

  var body: some View {
    if let notice, notice.field == field {
      Text(notice.text).foregroundStyle(notice.failed ? Color.red : Color.green)
    } else if let hint {
      Text(hint)
    }
  }
}

/// An account page opened while signed out: what signing in unlocks, and a
/// way to sign in when this build has one.
struct AccountSignedOut: View {
  let title: String
  let systemImage: String
  let unlocks: String

  var body: some View {
    ContentUnavailableView {
      Label(title, systemImage: systemImage)
    } description: {
      Text(GoogleOAuth.configured == nil ? "\(unlocks)\nتسجيل الدخول غير متاح في هذه النسخة من التطبيق." : unlocks)
    } actions: {
      if GoogleOAuth.configured != nil {
        NavigationLink(state: Route.State.account(AccountFeature.State())) {
          Text("تسجيل الدخول")
        }
        .buttonStyle(.borderedProminent)
      }
    }
  }
}
