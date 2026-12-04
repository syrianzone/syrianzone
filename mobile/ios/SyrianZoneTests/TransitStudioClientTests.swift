@testable import SyrianZone
import Foundation
import Testing

/// The studio's request bodies and the server's refusals, through the
/// generated types.
struct TransitStudioClientTests {
  private static let closed = "تم اعتماد هذه المساهمة ولا يمكن تعديلها. اقترح تعديلاً جديداً على الخط المنشور."

  private func refusal(_ body: [String: Any]) throws -> StudioFailure {
    let data = try JSONSerialization.data(withJSONObject: body)
    let payload = try JSONDecoder().decode(Components.Responses.ValidationException.Body.JsonPayload.self, from: data)
    return StudioFailure(StudioRefusal(payload), fallback: "تعذّر إرسال المسار.")
  }

  /// A closed draft, a linked route in another city and a line the server
  /// cannot read come back as a 422 with no `errors`.
  @Test
  func aRefusalWithOnlyAMessageShowsTheServersReason() throws {
    let failure = try refusal(["message": Self.closed, "code": "validation_failed"])
    #expect(failure.message == Self.closed)
    #expect(failure.fields.isEmpty)
    #expect(failure.closed)

    let city = try refusal(["message": "يجب أن ينتمي المسار المرتبط إلى المدينة نفسها.", "code": "validation_failed"])
    #expect(city.message == "يجب أن ينتمي المسار المرتبط إلى المدينة نفسها.")
    #expect(!city.closed)
  }

  @Test
  func aRefusalByFieldNamesEachField() throws {
    let failure = try refusal([
      "message": "البيانات غير صالحة",
      "code": "validation_failed",
      "errors": ["price": ["التعرفة غير صالحة"], "geojson.features.0": ["الخط غير صالح"]]
    ])
    #expect(failure.fields == [.price: "التعرفة غير صالحة", .line: "الخط غير صالح"])
    #expect(!failure.closed)
  }

  /// An edit that empties the fare clears it on the server, as the website's
  /// `price: null` does. A missing key keeps the old fare.
  @Test
  func anEditSendsAnEmptyFareAsNull() throws {
    var draft = TransitStudioDraft()
    draft.cityID = "damascus"
    draft.nameAr = "خط المزة"
    draft.line = [StudioPoint(longitude: 36.27, latitude: 33.5), StudioPoint(longitude: 36.29, latitude: 33.51)]
    let empty = try JSONEncoder().encode(StudioUpdateBody(TransitStudioRules.request(draft)))
    let cleared = try #require(JSONSerialization.jsonObject(with: empty) as? [String: Any])
    #expect(cleared["price"] is NSNull)
    #expect(cleared["name_ar"] as? String == "خط المزة")
    #expect(cleared.keys.contains("geojson"))

    draft.price = "١٥٠٠"
    let typed = try JSONEncoder().encode(StudioUpdateBody(TransitStudioRules.request(draft)))
    let fare = try #require(JSONSerialization.jsonObject(with: typed) as? [String: Any])
    #expect(fare["price"] as? Int == 1500)
  }
}
