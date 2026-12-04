import ComposableArchitecture
import Foundation
import OpenAPIRuntime

typealias StudioRouteDraft = Components.Schemas.RouteDraft
private typealias StoreBody = Operations.V1_transit_studio_routes_store.Input.Body.JsonPayload
typealias StudioUpdateBody = Operations.V1_transit_studio_routes_update.Input.Body.JsonPayload
private typealias RoutePayload = Operations.V1_transit_studio_routes_fromRoute.Output.Ok.Body.JsonPayload.DataPayload

/// The server refused a draft: its message, and its reasons by field.
struct StudioRefusal: Error, Equatable {
  let message: String
  let fields: [StudioField: String]

  /// The server's answer to an edit of an approved draft
  /// (`TransitActionException::draftClosed`). Only a new draft can carry
  /// the edit on.
  var closed: Bool {
    // NOTE: The answer has no code of its own, so its text is matched.
    message == "تم اعتماد هذه المساهمة ولا يمكن تعديلها. اقترح تعديلاً جديداً على الخط المنشور."
  }
}

/// Transit Studio's signed-in calls (`/v1/transit/studio/routes`), and the
/// draft kept on the device for each account.
@DependencyClient
struct TransitStudioClient: Sendable {
  /// The person's own drafts, the newest first.
  var drafts: @Sendable () async throws -> [StudioRouteDraft]
  var draft: @Sendable (_ id: String) async throws -> StudioPayload
  /// A published route, opened to suggest an edit.
  var routeDraft: @Sendable (_ routeID: String) async throws -> StudioPayload
  /// Sends a new draft, or updates the draft `draftID`. Returns the draft's id.
  var submit: @Sendable (_ request: StudioRequest, _ draftID: Int?) async throws -> Int?
  var withdraw: @Sendable (_ id: Int) async throws -> Void
  var storedDraft: @Sendable (_ accountID: Int) -> TransitStudioDraft? = { _ in nil }
  var storeDraft: @Sendable (_ accountID: Int, _ draft: TransitStudioDraft) async -> Void
}

extension DependencyValues {
  var transitStudioClient: TransitStudioClient {
    get { self[TransitStudioClient.self] }
    set { self[TransitStudioClient.self] = newValue }
  }
}

extension TransitStudioClient: DependencyKey {
  static let testValue = TransitStudioClient()

  static let liveValue: TransitStudioClient = {
    let account = AccountSession.shared
    let client = account.client
    @Sendable func draftURL(_ accountID: Int) -> URL {
      URL.applicationSupportDirectory.appending(path: "transit-studio-\(accountID).json")
    }
    return TransitStudioClient(
      drafts: {
        try await account.renewIfNeeded()
        switch try await client.v1_transit_studio_routes_index() {
        case .ok(let ok): return try ok.body.json.data
        case .unauthorized: throw account.refused()
        default: throw AccountError.failed("تعذّر تحميل مساهماتك.")
        }
      },
      draft: { id in
        try await account.renewIfNeeded()
        switch try await client.v1_transit_studio_routes_show(path: .init(id: id)) {
        case .ok(let ok): return try StudioPayload(ok.body.json.data)
        case .unauthorized: throw account.refused()
        default: throw AccountError.failed("تعذّر تحميل المسار للتعديل")
        }
      },
      routeDraft: { routeID in
        try await account.renewIfNeeded()
        switch try await client.v1_transit_studio_routes_fromRoute(path: .init(routeId: routeID)) {
        case .ok(let ok): return try StudioPayload(ok.body.json.data)
        case .unauthorized: throw account.refused()
        default: throw AccountError.failed("تعذّر تحميل المسار للتعديل")
        }
      },
      submit: { request, draftID in
        try await account.renewIfNeeded()
        guard let draftID else {
          switch try await client.v1_transit_studio_routes_store(body: .json(StoreBody(request))) {
          case .created(let created): return try created.body.json.data?.id
          case .unauthorized: throw account.refused()
          case .forbidden(let response): throw try ServerMessageError(response.body.json.message)
          case .unprocessableContent(let response): throw try StudioRefusal(response.body.json)
          case .tooManyRequests(let response): throw try ServerMessageError(response.body.json.message)
          case .undocumented(let status, _): throw ServerMessageError("حدث خطأ في الخادم (\(status)).")
          }
        }
        // An edit sends every field: an empty text or fare clears it on the
        // server, which reads an empty string as null.
        switch try await client.v1_transit_studio_routes_update(path: .init(id: String(draftID)), body: .json(StudioUpdateBody(request))) {
        case .ok(let ok): return try ok.body.json.data.id
        case .unauthorized: throw account.refused()
        case .unprocessableContent(let response): throw try StudioRefusal(response.body.json)
        case .notFound: throw ServerMessageError("المسودة غير موجودة.")
        default: throw ServerMessageError("تعذّر حفظ التعديلات. قد لا تملك صلاحية تعديل هذه المسودة.")
        }
      },
      withdraw: { id in
        try await account.renewIfNeeded()
        switch try await client.v1_transit_studio_routes_destroy(path: .init(id: String(id))) {
        case .ok: return
        case .unauthorized: throw account.refused()
        case .notFound: throw ServerMessageError("المسودة غير موجودة.")
        default: throw ServerMessageError("تعذّر سحب الاقتراح. لا يُسحب إلا اقتراح ما زال قيد المراجعة.")
        }
      },
      storedDraft: { accountID in
        (try? Data(contentsOf: draftURL(accountID))).flatMap(TransitStudioDraft.stored)
      },
      storeDraft: { accountID, draft in
        try? FileManager.default.createDirectory(at: .applicationSupportDirectory, withIntermediateDirectories: true)
        try? JSONEncoder().encode(draft).write(to: draftURL(accountID), options: .atomic)
      }
    )
  }()
}

/// Why a studio request failed, as the screen says it.
struct StudioFailure: Equatable, Sendable {
  var message: String
  var fields: [StudioField: String] = [:]
  /// The server refused the account: the screen shows its signed-out state.
  var signedOut = false
  /// The draft is approved, so the server takes no more edits to it.
  var closed = false

  init(_ error: any Error, fallback: String) {
    switch error {
    case let refusal as StudioRefusal:
      message = refusal.message
      fields = refusal.fields
      closed = refusal.closed
    case let error as ServerMessageError:
      message = error.message
    case let error as AccountError:
      message = error.errorDescription ?? fallback
      signedOut = error == .signedOut || error == .banned
    default:
      message = fallback
    }
  }
}

// MARK: - Generated types

extension StudioRefusal {
  /// A refusal by field, or one with only a message (a closed draft, a
  /// city the linked route is not in, a line the server cannot read).
  init(_ body: Components.Responses.ValidationException.Body.JsonPayload) {
    self.init(message: body.message, fields: TransitStudioRules.fieldErrors(body.errors?.additionalProperties ?? [:]))
  }
}

extension StoreBody {
  fileprivate init(_ request: StudioRequest) throws {
    try self.init(
      cityId: request.cityID,
      nameAr: request.nameAr,
      nameEn: request.nameEn.isEmpty ? nil : request.nameEn,
      price: request.price,
      colorIndex: request.colorIndex,
      notes: request.notes.isEmpty ? nil : request.notes,
      routeId: request.routeID,
      geojson: .init(
        features: [
          .init(
            geometry: .init(_type: .lineString, coordinates: .init(value2: request.line)),
            properties: .init(additionalProperties: ["colorIndex": .init(unvalidatedValue: request.colorIndex)]),
            _type: .feature
          )
        ] + request.stops.map { stop in
          try .init(
            geometry: .init(_type: .point, coordinates: .init(value1: stop.position)),
            properties: .init(additionalProperties: ["nameAr": .init(unvalidatedValue: stop.nameAr)]),
            _type: .feature
          )
        },
        _type: .featureCollection
      )
    )
  }
}

extension StudioUpdateBody {
  init(_ request: StudioRequest) throws {
    try self.init(
      cityId: request.cityID,
      nameAr: request.nameAr,
      nameEn: request.nameEn,
      price: request.price,
      colorIndex: request.colorIndex,
      notes: request.notes,
      geojson: .init(
        features: [
          .init(
            geometry: .init(_type: .lineString, coordinates: .init(value2: request.line)),
            properties: .init(additionalProperties: ["colorIndex": .init(unvalidatedValue: request.colorIndex)]),
            _type: .feature
          )
        ] + request.stops.map { stop in
          try .init(
            geometry: .init(_type: .point, coordinates: .init(value1: stop.position)),
            properties: .init(additionalProperties: ["nameAr": .init(unvalidatedValue: stop.nameAr)]),
            _type: .feature
          )
        },
        _type: .featureCollection
      )
    )
  }
}

extension StudioUpdateBody {
  /// The website sends `price: null` for an empty fare, and the server
  /// clears the fare only when the key is there. The generated encoder
  /// leaves out a nil value, so this one writes the fare as `null`.
  func encode(to encoder: any Encoder) throws {
    var container = encoder.container(keyedBy: CodingKeys.self)
    try container.encodeIfPresent(cityId, forKey: .cityId)
    try container.encodeIfPresent(nameAr, forKey: .nameAr)
    try container.encodeIfPresent(nameEn, forKey: .nameEn)
    try container.encode(price, forKey: .price)
    try container.encodeIfPresent(colorIndex, forKey: .colorIndex)
    try container.encodeIfPresent(notes, forKey: .notes)
    try container.encodeIfPresent(geojson, forKey: .geojson)
  }
}

extension StudioPayload {
  /// A submitted draft, as the index and the draft answer carry it.
  init(_ draft: StudioRouteDraft) {
    self.init(
      id: String(draft.id),
      cityID: draft.cityId,
      nameAr: draft.nameAr,
      nameEn: draft.nameEn,
      price: draft.price,
      notes: draft.notes,
      colorIndex: draft.colorIndex,
      routeID: draft.routeId,
      features: draft.geojson.features.map { feature in
        let coordinates = feature.geometry.coordinates
        let properties = feature.properties?.additionalProperties ?? [:]
        return StudioFeature(
          geometry: .init(type: feature.geometry._type, single: coordinates.value1, list: coordinates.value2, nested: coordinates.value3),
          nameAr: properties["nameAr"]?.value as? String,
          colorIndex: properties["colorIndex"].flatMap(Self.integer) ?? properties["color_index"].flatMap(Self.integer)
        )
      }
    )
  }

  /// A published route, as `from-route` opens it: no notes and no colour.
  fileprivate init(_ route: RoutePayload) {
    self.init(
      id: route.id,
      cityID: route.cityId,
      nameAr: route.nameAr,
      nameEn: route.nameEn,
      price: route.price,
      routeID: route.routeId,
      isPublishedRoute: route.isPublishedRoute,
      features: route.geojson.features.map { feature in
        let coordinates = feature.geometry.coordinates
        return StudioFeature(
          geometry: .init(type: feature.geometry._type, single: coordinates.value1, list: coordinates.value2, nested: coordinates.value3),
          nameAr: feature.properties.nameAr
        )
      }
    )
  }

  private static func integer(_ value: OpenAPIValueContainer) -> Int? {
    switch value.value {
    case let number as Int: number
    case let number as Double: Int(exactly: number)
    case let text as String: Int(text)
    default: nil
    }
  }
}

extension StudioFeature.Geometry {
  /// The website reads a line from a `LineString` and a stop from a
  /// `Point`, whose position the server may have wrapped in another array.
  fileprivate init(type: String, single: [Double]?, list: [[Double]]?, nested: [[[Double]]]?) {
    switch type {
    case "LineString": self = list.map(Self.line) ?? .other
    case "Point": self = (single ?? list?.first ?? nested?.first?.first).map(Self.point) ?? .other
    default: self = .other
    }
  }
}
