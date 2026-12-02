import ComposableArchitecture
import Foundation
import OpenAPIRuntime

typealias GuidesSort = Operations.V1_guides_index.Input.Query.SortPayload
typealias PlaceReportReason = Operations.V1_places_report_store.Input.Body.JsonPayload.ReasonPayload
typealias PlaceEdit = Operations.V1_places_editSuggestions_store.Input.Body.JsonPayload

/// A new place as the form sends it. The photos are JPEG files.
struct NewPlace: Equatable, Sendable {
  var name: String
  var category: PlaceCategory
  var description: String
  var point: PlacePoint
  var photos: [Data]
}

/// Mishwar's own requests: the guides by each ranking, the duplicate check,
/// and the three signed-in writes the website offers on a place (add one,
/// report one, suggest an edit).
@DependencyClient
struct MishwarClient: Sendable {
  var guides: @Sendable (_ sort: GuidesSort) async throws -> [Guide]
  /// Approved places within `radiusKm` of a point, nearest first.
  var nearby: @Sendable (_ point: PlacePoint, _ radiusKm: Double) async throws -> [NearbyPlace]
  /// A place page. Signed in, it goes through the account, so the server
  /// shows the owner their own pending place.
  var place: @Sendable (_ id: Int, _ signedIn: Bool) async throws -> PlaceDetail
  /// Places within 250 m of a point, the person's own pending ones too, so
  /// they see a place before they add it twice.
  var duplicates: @Sendable (_ point: PlacePoint) async throws -> [NearbyPlace]
  var submit: @Sendable (_ place: NewPlace) async throws -> Void
  /// Returns the server's thank-you text.
  var report: @Sendable (_ id: Int, _ reason: PlaceReportReason, _ details: String?) async throws -> String
  /// Returns the server's thank-you text.
  var suggestEdit: @Sendable (_ id: Int, _ edit: PlaceEdit) async throws -> String
}

extension DependencyValues {
  var mishwarClient: MishwarClient {
    get { self[MishwarClient.self] }
    set { self[MishwarClient.self] = newValue }
  }
}

extension MishwarClient: DependencyKey {
  static let liveValue = MishwarClient(
    guides: { sort in
      try await Client.site.v1_guides_index(query: .init(sort: sort)).ok.body.json.data
    },
    nearby: { point, radiusKm in
      try await Client.site.v1_places_nearby(query: .init(lat: point.lat, lng: point.lng, radiusKm: radiusKm)).ok.body.json.data
    },
    place: { id, signedIn in
      guard signedIn else {
        return try await Client.site.v1_places_show(path: .init(id: id)).ok.body.json.data
      }
      let account = AccountSession.shared
      try await account.renewIfNeeded()
      switch try await account.client.v1_places_show(path: .init(id: id)) {
      case .ok(let response): return try response.body.json.data
      case .undocumented(401, _): throw account.refused()
      default: throw ServerMessageError("تعذّر تحميل المكان.")
      }
    },
    duplicates: { point in
      let account = AccountSession.shared
      try await account.renewIfNeeded()
      return try await account.client.v1_places_nearby(query: .init(
        lat: point.lat,
        lng: point.lng,
        radiusKm: 0.25,
        includePending: ._true
      )).ok.body.json.data
    },
    submit: { place in
      let account = try await MishwarClient.writer()
      var parts: [Operations.V1_places_store.Input.Body.MultipartFormPayload] = [
        .name(.init(payload: .init(body: HTTPBody(place.name)))),
        .category(.init(payload: .init(body: HTTPBody(place.category.rawValue)))),
        .description(.init(payload: .init(body: HTTPBody(place.description)))),
        .lat(.init(payload: .init(body: HTTPBody(String(place.point.lat))))),
        .lng(.init(payload: .init(body: HTTPBody(String(place.point.lng)))))
      ]
      // The generated part is named `photos[]` on the wire, as the server needs.
      for (index, jpeg) in place.photos.enumerated() {
        parts.append(.photos(.init(payload: .init(body: HTTPBody(jpeg)), filename: "photo-\(index + 1).jpg")))
      }
      switch try await account.client.v1_places_store(body: .multipartForm(MultipartBody(parts))) {
      case .created: return
      case .unauthorized: throw account.refused()
      case .forbidden(let response): throw try ServerMessageError(response.body.json.message)
      case .tooManyRequests(let response): throw try ServerMessageError(response.body.json.message)
      case .unprocessableContent(let response): throw try ServerMessageError(response.body.json.message)
      case .undocumented(let status, _): throw ServerMessageError("حدث خطأ في الخادم (\(status)).")
      }
    },
    report: { id, reason, details in
      let account = try await MishwarClient.writer()
      let thanks = "شكراً، وصل بلاغك وسيراجعه فريق الإشراف."
      switch try await account.client.v1_places_report_store(path: .init(id: id), body: .json(.init(reason: reason, details: details))) {
      case .created(let response): return try response.body.json.meta?.message ?? thanks
      case .ok(let response): return try response.body.json.meta?.message ?? thanks
      case .unauthorized: throw account.refused()
      case .notFound: throw ServerMessageError("هذا المكان لم يعد منشوراً.")
      case .forbidden(let response): throw try ServerMessageError(response.body.json.message)
      case .tooManyRequests(let response): throw try ServerMessageError(response.body.json.message)
      case .unprocessableContent(let response): throw try ServerMessageError(response.body.json.message)
      case .undocumented(let status, _): throw ServerMessageError("حدث خطأ في الخادم (\(status)).")
      }
    },
    suggestEdit: { id, edit in
      let account = try await MishwarClient.writer()
      switch try await account.client.v1_places_editSuggestions_store(path: .init(id: id), body: .json(edit)) {
      case .created(let response): return try response.body.json.meta?.message ?? "شكراً لمساهمتك، وصل اقتراح التعديل."
      case .unauthorized: throw account.refused()
      case .tooManyRequests(let response): throw try ServerMessageError(response.body.json.message)
      case .unprocessableContent(let response): throw try ServerMessageError(response.body.json.message)
      // The spec lists neither answer, but the server sends both.
      case .undocumented(403, _): throw ServerMessageError("حسابك محظور من إرسال التعديلات.")
      case .undocumented(404, _): throw ServerMessageError("هذا المكان لم يعد منشوراً.")
      case .undocumented(let status, _): throw ServerMessageError("حدث خطأ في الخادم (\(status)).")
      }
    }
  )

  /// The signed-in transport, renewed, for a write. A debug build stops
  /// here: the request still compiles, but testing never adds places,
  /// reports or suggestions to the live site.
  private static func writer() async throws -> AccountSession {
    guard sendsWrites else {
      throw ServerMessageError("نسخة التطوير لا ترسل إلى الموقع.")
    }
    let account = AccountSession.shared
    try await account.renewIfNeeded()
    return account
  }

  private static let sendsWrites: Bool = {
    #if DEBUG
    false
    #else
    true
    #endif
  }()
}

/// What a failed Mishwar write tells the person, and whether it ended the
/// session (the reducer then forgets the account, as `AccountFeature` does).
struct MishwarFailure: Equatable, Sendable {
  let message: String
  let signedOut: Bool

  init(_ error: any Error) {
    if let error = error as? AccountError {
      message = error.errorDescription ?? "تعذّر الإرسال."
      signedOut = error == .signedOut || error == .banned
    } else {
      // NOTE: a 422 the server makes with `abort(422, …)` has no `errors`
      // field, so the generated client throws while decoding it and the
      // person sees this general text instead of the server's.
      message = (error as? ServerMessageError)?.message ?? "تعذّر الإرسال. تحقّق من اتصالك وحاول مرة أخرى."
      signedOut = false
    }
  }
}

extension GuidesSort {
  /// The website's sort labels (`GuidesTab.tsx`).
  var labelAr: String {
    switch self {
    case .points: "الأعلى نقاطاً"
    case .submissions: "الأكثر مساهمة"
    case .saves: "الأكثر حفظاً"
    case .recent: "النشطون مؤخراً"
    }
  }
}

extension PlaceReportReason {
  /// In the website's order (`Domain/places/reports.ts`).
  static let ordered: [Self] = [.inappropriate, .spam, .wrongInfo, .duplicate, .other]

  var labelAr: String {
    switch self {
    case .inappropriate: "محتوى مسيء أو غير لائق"
    case .spam: "محتوى مزعج أو إعلاني"
    case .wrongInfo: "معلومات خاطئة"
    case .duplicate: "مكان مكرر"
    case .other: "سبب آخر"
    }
  }
}
