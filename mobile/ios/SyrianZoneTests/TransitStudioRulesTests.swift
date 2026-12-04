@testable import SyrianZone
import Foundation
import Testing

/// The studio's rules, ported from the website's studio and the server's
/// `TransitRules`. Foundation only, so they also run off a Mac.
struct TransitStudioRulesTests {
  private func point(_ longitude: Double, _ latitude: Double) -> StudioPoint {
    StudioPoint(longitude: longitude, latitude: latitude)
  }

  private func near(_ a: StudioPoint, _ b: StudioPoint) -> Bool {
    abs(a.longitude - b.longitude) < 1e-9 && abs(a.latitude - b.latitude) < 1e-9
  }

  // MARK: - Geometry

  @Test
  func aPointMeetsItsSegmentAtTheNearestPlaceOrAnEnd() {
    let start = point(36.0, 33.0)
    let end = point(36.2, 33.0)
    #expect(near(StudioGeometry.nearest(point(36.1, 33.1), on: start, end), point(36.1, 33.0)))
    #expect(near(StudioGeometry.nearest(point(35.9, 33.05), on: start, end), start))
    #expect(near(StudioGeometry.nearest(point(36.5, 32.9), on: start, end), end))
    // A segment of no length is its start, as on the website.
    #expect(near(StudioGeometry.nearest(point(36.5, 32.9), on: start, start), start))
  }

  @Test
  func aStopSnapsToTheNearestSegmentOfTheLine() {
    let line = [point(36.0, 33.0), point(36.1, 33.0), point(36.1, 33.1)]
    #expect(near(StudioGeometry.snapped(point(36.05, 33.01), to: line), point(36.05, 33.0)))
    #expect(near(StudioGeometry.snapped(point(36.12, 33.08), to: line), point(36.1, 33.08)))
    // Without a line the stop stays where it was put.
    #expect(StudioGeometry.snapped(point(36.12, 33.08), to: [point(36.0, 33.0)]) == point(36.12, 33.08))
  }

  @Test
  func aLineOverlapsAPublishedRouteWhoseBoxCoversMostOfItsBox() {
    let drawn = [point(0, 0), point(1, 1)]
    #expect(StudioGeometry.overlapsPublished(drawn, routes: [[point(-1, -1), point(2, 2)]]))
    #expect(StudioGeometry.overlapsPublished(drawn, routes: [[point(0.3, 0), point(2, 1)]]))
    #expect(!StudioGeometry.overlapsPublished(drawn, routes: [[point(0.5, 0), point(2, 1)]]))
    #expect(!StudioGeometry.overlapsPublished(drawn, routes: []))
    // A straight north-south line has a box of no area: the website warns of nothing.
    #expect(!StudioGeometry.overlapsPublished([point(0, 0), point(0, 1)], routes: [[point(-1, -1), point(2, 2)]]))
  }

  // MARK: - Edits

  @Test
  func aLineKeepsTwoPointsAndItsStopsFollowIt() {
    var draft = TransitStudioDraft()
    draft.appendPoint(point(36.0, 33.0))
    draft.appendPoint(point(36.1, 33.0))
    let id = draft.addStop(at: point(36.05, 33.02))
    #expect(id == 1)
    #expect(near(draft.stops[0].point, point(36.05, 33.0)))
    let second = draft.addStop(at: point(36.0, 33.0))
    #expect(second == 2)

    let removed = draft.removePoint(at: 0)
    #expect(!removed)
    #expect(draft.line.count == 2)

    draft.movePoint(at: 1, to: point(36.1, 33.1))
    #expect(StudioGeometry.screenDistance(draft.stops[0].point, StudioGeometry.snapped(draft.stops[0].point, to: draft.line)) < 1e-12)

    draft.undoPoint()
    #expect(draft.line == [point(36.0, 33.0)])
    draft.removeStop(1)
    #expect(draft.stops.map(\.id) == [2])
    let third = draft.addStop(at: point(36.0, 33.0))
    #expect(third == 3)
  }

  /// A redrawn line, or one drawn after its stops, leaves each stop where it
  /// was while it is drawn, then puts it at its nearest point of the line.
  @Test
  func aNewLineTakesEachStopToItsNearestPoint() {
    var draft = TransitStudioDraft()
    for position in [point(36.05, 33.01), point(36.15, 32.99), point(36.25, 33.01)] {
      draft.addStop(at: position)
    }
    let placed = draft.stops
    for position in [point(36.0, 33.0), point(36.1, 33.0), point(36.2, 33.0), point(36.3, 33.0)] {
      draft.appendPoint(position)
    }
    draft.undoPoint()
    draft.appendPoint(point(36.3, 33.0))
    #expect(draft.stops == placed)

    draft.snapStops()
    #expect(near(draft.stops[0].point, point(36.05, 33.0)))
    #expect(near(draft.stops[1].point, point(36.15, 33.0)))
    #expect(near(draft.stops[2].point, point(36.25, 33.0)))
  }

  // MARK: - Drafts from the server

  @Test
  func aSubmittedDraftOpensWithItsLineStopsAndOwnColour() {
    let payload = StudioPayload(
      id: "12",
      cityID: "damascus",
      nameAr: "خط المزة",
      nameEn: nil,
      price: 3000,
      notes: "كل ربع ساعة",
      colorIndex: 1,
      features: [
        StudioFeature(geometry: .line([[36.1, 33.5], [36.2, 33.5], [.nan, 33.5]]), colorIndex: 4),
        StudioFeature(geometry: .point([36.15, 33.5]), nameAr: "الجامعة"),
        StudioFeature(geometry: .point([36.2]), nameAr: "ناقص"),
        StudioFeature(geometry: .other)
      ]
    )
    let draft = TransitStudioDraft(payload)
    #expect(draft.cityID == "damascus")
    #expect(draft.line == [point(36.1, 33.5), point(36.2, 33.5)])
    #expect(draft.stops == [StudioStop(id: 1, point: point(36.15, 33.5), nameAr: "الجامعة")])
    #expect(draft.colorIndex == 4)
    #expect(draft.price == "3000")
    #expect(draft.nameEn.isEmpty)
    #expect(draft.notes == "كل ربع ساعة")
    #expect(draft.editingDraftID == 12)
    #expect(draft.editingRouteID == nil)
  }

  @Test
  func aPublishedRouteOpensAsAnEditLinkedToTheRoute() {
    let payload = StudioPayload(
      id: "route-1",
      cityID: "aleppo",
      nameAr: "خط",
      routeID: "route-1",
      isPublishedRoute: true,
      features: []
    )
    let draft = TransitStudioDraft(payload)
    #expect(draft.editingDraftID == nil)
    #expect(draft.editingRouteID == "route-1")
    #expect(draft.isEditMode)
    #expect(draft.line.isEmpty)
    #expect(draft.colorIndex == 0)
    #expect(draft.price.isEmpty)
  }

  // MARK: - Checks

  @Test
  func anEmptyDraftNeedsACityANameAndALine() {
    let problems = TransitStudioRules.problems(TransitStudioDraft())
    #expect(problems == [.city: "اختر المدينة أولاً", .nameAr: "اسم المسار بالعربية مطلوب", .line: "يجب رسم خط المسار أولاً"])
  }

  @Test
  func theServersLimitsAreCheckedBeforeSending() {
    var draft = TransitStudioDraft()
    draft.cityID = "damascus"
    draft.nameAr = String(repeating: "ب", count: 256)
    draft.line = Array(repeating: point(36, 33), count: 5001)
    draft.price = "1.5"
    draft.notes = String(repeating: "x", count: 5001)
    draft.stops = [StudioStop(id: 1, point: point(36, 33), nameAr: String(repeating: "م", count: 340))]
    let problems = TransitStudioRules.problems(draft)
    #expect(Set(problems.keys) == [.nameAr, .line, .price, .notes, .stops])

    draft.nameAr = "  خط  "
    draft.line = [point(36, 33), point(36.1, 33)]
    draft.price = "١٥٠٠"
    draft.notes = ""
    draft.stops[0].nameAr = String(repeating: "م", count: 339)
    #expect(TransitStudioRules.problems(draft).isEmpty)
  }

  @Test
  func aFareIsAWholeNumberTheServerTakes() {
    #expect(TransitStudioRules.price("1500") == 1500)
    #expect(TransitStudioRules.price(" ٢٥٠٠ ") == 2500)
    #expect(TransitStudioRules.price("۳۰۰") == 300)
    #expect(TransitStudioRules.price("0") == 0)
    #expect(TransitStudioRules.price("1000000") == 1_000_000)
    #expect(TransitStudioRules.price("1000001") == nil)
    #expect(TransitStudioRules.price("-5") == nil)
    #expect(TransitStudioRules.price("1.5") == nil)
    #expect(TransitStudioRules.price("") == nil)
  }

  @Test
  func theRequestIsTheWebsitesBody() {
    var draft = TransitStudioDraft()
    draft.cityID = "damascus"
    draft.nameAr = " خط المزة "
    draft.nameEn = "  "
    draft.price = ""
    draft.notes = " ملاحظة "
    draft.colorIndex = 3
    draft.editingRouteID = "route-1"
    draft.line = [point(36.1, 33.5), point(36.2, 33.5)]
    draft.stops = [StudioStop(id: 4, point: point(36.15, 33.5), nameAr: "الجامعة")]
    let request = TransitStudioRules.request(draft)
    #expect(request == StudioRequest(
      cityID: "damascus",
      nameAr: "خط المزة",
      nameEn: "",
      price: nil,
      notes: "ملاحظة",
      colorIndex: 3,
      routeID: "route-1",
      line: [[36.1, 33.5], [36.2, 33.5]],
      stops: [StudioRequest.Stop(nameAr: "الجامعة", position: [36.15, 33.5])]
    ))
  }

  @Test
  func theServersReasonsAreShownUnderTheirFields() {
    let fields = TransitStudioRules.fieldErrors([
      "name_ar": ["الاسم مطلوب.", "ثانٍ"],
      "geojson.features.0.geometry.coordinates": ["إحداثيات غير صالحة"],
      "geojson": ["مطلوب"],
      "price": ["عدد صحيح"],
      "color_index": ["خارج النطاق"]
    ])
    #expect(fields == [.nameAr: "الاسم مطلوب.", .line: "مطلوب", .price: "عدد صحيح"])
  }

  // MARK: - Stored drafts

  @Test
  func aStoredDraftComesBackAndADamagedOneIsDropped() throws {
    var draft = TransitStudioDraft()
    draft.cityID = "homs"
    draft.line = [point(36.7, 34.7), point(36.72, 34.73)]
    draft.addStop(at: point(36.71, 34.71))
    draft.editingDraftID = 9
    let data = try JSONEncoder().encode(draft)
    #expect(TransitStudioDraft.stored(data) == draft)

    #expect(TransitStudioDraft.stored(Data("not json".utf8)) == nil)
    #expect(TransitStudioDraft.stored(Data(data.prefix(20))) == nil)
    #expect(TransitStudioDraft.stored(Data(#"{"line": "broken"}"#.utf8)) == nil)
  }

  @Test
  func aDraftAnOlderAppStoredTakesDefaultsForWhatItLacks() {
    let older = Data(#"{"cityID": "damascus", "nameAr": "خط", "line": [{"longitude": 36.1, "latitude": 33.5}]}"#.utf8)
    let draft = TransitStudioDraft.stored(older)
    #expect(draft?.cityID == "damascus")
    #expect(draft?.line == [point(36.1, 33.5)])
    #expect(draft?.stops == [])
    #expect(draft?.colorIndex == 0)
    #expect(draft?.isEditMode == false)
    #expect(TransitStudioDraft.stored(Data("{}".utf8)) == TransitStudioDraft())
  }
}
