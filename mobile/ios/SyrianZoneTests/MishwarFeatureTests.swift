@testable import SyrianZone
import ComposableArchitecture
import Foundation
import ImageIO
import Testing
import UniformTypeIdentifiers

/// The two Mishwar forms against a fake client: what they refuse before a
/// request, what they send, and how a refused session ends. Serialized:
/// one test signs the shared account in and out.
@MainActor
@Suite(.serialized)
struct MishwarFeatureTests {
  private static let damascus = PlacePoint(lat: 33.5138, lng: 36.2765)

  @Test
  func addPlaceRefusesAnIncompleteForm() async {
    let store = TestStore(initialState: AddPlaceFeature.State(point: Self.damascus)) {
      AddPlaceFeature()
    }
    await store.send(.sendTapped) {
      $0.problem = FormProblem(field: .name, message: "أدخل اسم المكان (160 حرفاً كحد أقصى)")
    }
  }

  @Test
  func addPlaceSendsTheTrimmedForm() async throws {
    let form = try Self.filledForm()
    let store = TestStore(initialState: form) {
      AddPlaceFeature()
    } withDependencies: {
      $0.mishwarClient.submit = { place in
        #expect(place.name == "مقهى النوفرة")
        #expect(place.category == .cultural)
        #expect(place.point == PlacePoint(lat: 33.5138, lng: 36.2765))
        #expect(place.photos.count == 1)
      }
    }
    await store.send(.sendTapped) {
      $0.sending = true
    }
    await store.receive(\.sent) {
      $0.sending = false
      $0.sent = true
    }
  }

  @Test
  func refusedSessionForgetsTheAccount() async throws {
    let state = try Self.filledForm()
    state.$account.withLock { $0 = AccountUser(id: 1, name: "زائر", email: "visitor@example.com") }
    let store = TestStore(initialState: state) {
      AddPlaceFeature()
    } withDependencies: {
      $0.mishwarClient.submit = { _ in throw AccountError.signedOut }
    }
    await store.send(.sendTapped) {
      $0.sending = true
    }
    await store.receive(\.failed) {
      $0.sending = false
      $0.error = AccountError.signedOut.errorDescription
      $0.$account.withLock { $0 = nil }
    }
  }

  @Test
  func photosBelowTheServerMinimumAreRefused() throws {
    #expect(try AddPlaceFeature.Photo(Self.png(width: 300, height: 300)) != nil)
    #expect(try AddPlaceFeature.Photo(Self.png(width: 150, height: 150)) == nil)
    #expect(AddPlaceFeature.Photo(Data("not an image".utf8)) == nil)
    // A wide strip the server takes is kept, with its short side still 200 px or more.
    let strip = try #require(AddPlaceFeature.Photo(Self.png(width: 4000, height: 300)))
    let source = try #require(CGImageSourceCreateWithData(strip.jpeg as CFData, nil))
    let properties = try #require(CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any])
    #expect((properties[kCGImagePropertyPixelHeight] as? Int ?? 0) >= 200)
  }

  @Test
  func suggestedEditStopsOnUnreadableCoordinates() async throws {
    var state = try PlaceFeedbackFeature.State(kind: .edit, place: Self.place())
    state.coordinates = "33.5"
    let store = TestStore(initialState: state) {
      PlaceFeedbackFeature()
    }
    await store.send(.sendTapped) {
      $0.coordinatesError = MishwarRules.coordinatesFormatHint
    }
  }

  @Test
  func suggestedEditSendsWhatIsFilled() async throws {
    var state = try PlaceFeedbackFeature.State(kind: .edit, place: Self.place())
    state.coordinates = " "
    state.note = "  "
    let store = TestStore(initialState: state) {
      PlaceFeedbackFeature()
    } withDependencies: {
      $0.mishwarClient.suggestEdit = { id, edit in
        #expect(id == 89)
        #expect(edit == PlaceEdit(name: "معلولا", category: .historical, description: "بلدة قديمة في القلمون"))
        return "شكراً لمساهمتك"
      }
    }
    await store.send(.sendTapped) {
      $0.sending = true
    }
    await store.receive(\.sent) {
      $0.sending = false
      $0.thanks = "شكراً لمساهمتك"
    }
  }

  @Test
  func anOlderGuidesAnswerNeverReplacesTheChosenSort() async throws {
    let guide = try Self.guide()
    var state = GuidesFeature.State()
    state.guides = [guide]
    let store = TestStore(initialState: state) {
      GuidesFeature()
    } withDependencies: {
      $0.date.now = Date(timeIntervalSince1970: 1_800_000_000)
      $0.mishwarClient.guides = { sort in
        // The saves ranking never answers: only its cancellation ends the test.
        if sort == .saves {
          try await Task.never()
        }
        return [guide]
      }
    }
    await store.send(.sortSelected(.saves)) {
      $0.sort = .saves
      $0.guides = []
      $0.loading = .loading
    }
    await store.send(.sortSelected(.points)) {
      $0.sort = .points
    }
    await store.receive(\.loaded) {
      $0.loading = .idle
      $0.guides = [guide]
    }
  }

  @Test
  func signedInPlacePageLoadsThroughTheAccount() async throws {
    let place = try Self.place()
    let state = PlaceDetailFeature.State(id: 89)
    state.$account.withLock { $0 = AccountUser(id: 7, name: "زائر", email: "visitor@example.com") }
    let store = TestStore(initialState: state) {
      PlaceDetailFeature()
    } withDependencies: {
      $0.date.now = Date(timeIntervalSince1970: 1_800_000_000)
      $0.mishwarClient.place = { id, signedIn in
        #expect(id == 89)
        #expect(signedIn)
        return place
      }
      $0.mishwarClient.nearby = { _, radiusKm in
        #expect(radiusKm == 15)
        return []
      }
    }
    await store.send(.task) {
      $0.loading = .loading
    }
    await store.receive(\.loaded) {
      $0.loading = .idle
      $0.detail = place
      $0.name = "معلولا"
    }
    await store.receive(\.nearbyLoaded)
  }

  @Test
  func refusedTokenReloadsThePlacePublicly() async throws {
    let place = try Self.place()
    let state = PlaceDetailFeature.State(id: 89)
    state.$account.withLock { $0 = AccountUser(id: 7, name: "زائر", email: "visitor@example.com") }
    let store = TestStore(initialState: state) {
      PlaceDetailFeature()
    } withDependencies: {
      $0.date.now = Date(timeIntervalSince1970: 1_800_000_000)
      $0.mishwarClient.place = { _, signedIn in
        if signedIn {
          throw AccountError.signedOut
        }
        return place
      }
      $0.mishwarClient.nearby = { _, _ in [] }
    }
    await store.send(.task) {
      $0.loading = .loading
    }
    await store.receive(\.sessionEnded) {
      $0.$account.withLock { $0 = nil }
    }
    await store.receive(\.loaded) {
      $0.loading = .idle
      $0.detail = place
      $0.name = "معلولا"
    }
    await store.receive(\.nearbyLoaded)
  }

  @Test
  func aSendCutOffByAMoveWaitsForThePerson() async throws {
    var sending = try Self.filledForm()
    sending.sending = true
    guard case .addPlace(let moved) = Route.State.addPlace(sending).abandoningInFlightWork() else {
      Issue.record("the add form did not move as the add form")
      return
    }
    #expect(!moved.sending)
    #expect(moved.cutOff)
    let sent = LockIsolated(0)
    let store = TestStore(initialState: moved) {
      AddPlaceFeature()
    } withDependencies: {
      $0.mishwarClient.submit = { _ in sent.withValue { $0 += 1 } }
    }
    await store.send(.sendTapped)
    #expect(sent.value == 0)
    await store.send(.resendConfirmed) {
      $0.cutOff = false
      $0.sending = true
    }
    await store.receive(\.sent) {
      $0.sending = false
      $0.sent = true
    }
    #expect(sent.value == 1)
  }

  @Test
  func leavingAFilledFormAsksFirst() async {
    var state = AddPlaceFeature.State()
    state.name = "مقهى"
    let dismissed = LockIsolated(false)
    let store = TestStore(initialState: state) {
      AddPlaceFeature()
    } withDependencies: {
      $0.dismiss = DismissEffect { dismissed.setValue(true) }
    }
    await store.send(.backTapped) {
      $0.leaving = AddPlaceFeature.leavingDialog
    }
    #expect(!dismissed.value)
    await store.send(.leaving(.presented(.discard))) {
      $0.leaving = nil
    }
    await store.finish()
    #expect(dismissed.value)
  }

  @Test
  func leavingAnEmptyFormDoesNotAsk() async {
    var state = AddPlaceFeature.State(point: Self.damascus)
    state.name = "   "
    let dismissed = LockIsolated(false)
    let store = TestStore(initialState: state) {
      AddPlaceFeature()
    } withDependencies: {
      $0.dismiss = DismissEffect { dismissed.setValue(true) }
    }
    await store.send(.backTapped)
    await store.finish()
    #expect(dismissed.value)
  }

  private static func guide() throws -> Guide {
    let json = """
    {"rank": 1, "user_id": 28, "name": "maj", "avatar_url": null, "approved_count": 25,
     "saves_total": 40, "recent_count": 3, "points": 420, "level": 5}
    """
    return try JSONDecoder().decode(Guide.self, from: Data(json.utf8))
  }

  private static func filledForm() throws -> AddPlaceFeature.State {
    var state = AddPlaceFeature.State(point: damascus)
    state.name = "  مقهى النوفرة "
    state.category = .cultural
    state.description = "مقهى قديم خلف الجامع الأموي، فيه حكواتي في المساء."
    state.photos = try [#require(AddPlaceFeature.Photo(png(width: 300, height: 300)))]
    return state
  }

  private static func place() throws -> PlaceDetail {
    let json = """
    {"id": 89, "name": "معلولا", "category": "historical", "description": "بلدة قديمة في القلمون",
     "lat": 33.786251, "lng": 36.4850774, "thumb_url": null, "saves_count": 3, "url": "/mishwar/89",
     "status": "approved", "user": {"id": 28, "name": "maj", "avatar_url": null, "level": 5, "points": 420},
     "photos": [], "saved_by_me": false}
    """
    return try JSONDecoder().decode(PlaceDetail.self, from: Data(json.utf8))
  }

  private static func png(width: Int, height: Int) throws -> Data {
    let context = try #require(CGContext(
      data: nil,
      width: width,
      height: height,
      bitsPerComponent: 8,
      bytesPerRow: 0,
      space: CGColorSpaceCreateDeviceRGB(),
      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    ))
    context.setFillColor(CGColor(red: 0.4, green: 0.5, blue: 0.3, alpha: 1))
    context.fill(CGRect(x: 0, y: 0, width: width, height: height))
    let image = try #require(context.makeImage())
    let data = NSMutableData()
    let destination = try #require(CGImageDestinationCreateWithData(data as CFMutableData, UTType.png.identifier as CFString, 1, nil))
    CGImageDestinationAddImage(destination, image, nil)
    #expect(CGImageDestinationFinalize(destination))
    return data as Data
  }
}
