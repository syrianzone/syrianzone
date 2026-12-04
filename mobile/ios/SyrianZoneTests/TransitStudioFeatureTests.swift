@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

/// The studio's screen with a fake studio client. The tests share the
/// signed-in account, so they run one at a time.
@Suite(.serialized)
struct TransitStudioFeatureTests {
  private static let now = Date(timeIntervalSince1970: 1_796_000_000)
  private static let person = AccountUser(id: 7, name: "سارة", email: "sara@example.com")

  private func cities() throws -> [TransitCity] {
    let json = """
    [
      {"id": "raqqa", "nameAr": "الرقة", "nameEn": "Raqqa", "status": "inactive", "zoom": 12, "center": [39.0, 35.9], "routeCount": 0, "mapGroup": ["raqqa"]},
      {"id": "damascus", "nameAr": "دمشق", "nameEn": "Damascus", "status": "active", "zoom": 12, "center": [36.29, 33.51], "routeCount": 40, "mapGroup": ["damascus"]},
      {"id": "aleppo", "nameAr": "حلب", "nameEn": "Aleppo", "status": "active", "zoom": 12, "center": [37.16, 36.2], "routeCount": 9, "mapGroup": ["aleppo"]}
    ]
    """
    return try JSONDecoder().decode([TransitCity].self, from: Data(json.utf8))
  }

  private func emptyMap() throws -> TransitMapData {
    let json = #"{"routes": {"type": "FeatureCollection", "features": []}, "stops": {"type": "FeatureCollection", "features": []}}"#
    return try JSONDecoder().decode(TransitMapData.self, from: Data(json.utf8))
  }

  /// A signed-in state with a line and a name, ready to send.
  private func readyState() -> TransitStudioFeature.State {
    var state = TransitStudioFeature.State()
    state.$account.withLock { $0 = Self.person }
    state.draftOwner = Self.person.id
    state.draft.cityID = "damascus"
    state.draft.nameAr = "خط المزة"
    state.draft.line = [StudioPoint(longitude: 36.27, latitude: 33.5), StudioPoint(longitude: 36.29, latitude: 33.51)]
    return state
  }

  @Test
  @MainActor
  func aSignedInPersonOpensTheirStoredDraftInAnActiveCity() async throws {
    let state = TransitStudioFeature.State()
    state.$account.withLock { $0 = Self.person }
    var stored = TransitStudioDraft()
    stored.cityID = "raqqa"
    stored.nameAr = "خط قديم"
    let draft = stored
    let list = try cities()
    let map = try emptyMap()
    let readFor = LockIsolated<Int?>(nil)
    let store = TestStore(initialState: state) {
      TransitStudioFeature()
    } withDependencies: {
      $0.date = .constant(Self.now)
      $0.apiClient.transitCities = { list }
      $0.apiClient.transitMap = { _ in map }
      $0.transitStudioClient.storedDraft = { owner in
        readFor.setValue(owner)
        return draft
      }
      $0.transitStudioClient.storeDraft = { _, _ in }
    }
    store.exhaustivity = .off

    await store.send(.task)
    await store.finish()
    await store.skipReceivedActions(strict: false)
    #expect(readFor.value == 7)
    #expect(store.state.draftOwner == 7)
    #expect(store.state.draft.nameAr == "خط قديم")
    // Raqqa is not active: the studio moves the draft to the first active city.
    #expect(store.state.draft.cityID == "damascus")
    #expect(store.state.studioCities.map(\.id) == ["damascus", "aleppo"])
    #expect(store.state.reference != nil)
  }

  @Test
  @MainActor
  func anEditLinkThatIsNoDraftOpensThePublishedRoute() async throws {
    let state = TransitStudioFeature.State(city: "damascus", edit: "route-9")
    state.$account.withLock { $0 = Self.person }
    let list = try cities()
    let map = try emptyMap()
    let route = StudioPayload(
      id: "route-9",
      cityID: "aleppo",
      nameAr: "خط الجامعة",
      price: 2000,
      routeID: "route-9",
      isPublishedRoute: true,
      features: [StudioFeature(geometry: .line([[37.1, 36.2], [37.2, 36.21]]))]
    )
    let store = TestStore(initialState: state) {
      TransitStudioFeature()
    } withDependencies: {
      $0.date = .constant(Self.now)
      $0.apiClient.transitCities = { list }
      $0.apiClient.transitMap = { _ in map }
      $0.transitStudioClient.storedDraft = { _ in nil }
      $0.transitStudioClient.storeDraft = { _, _ in }
      $0.transitStudioClient.draft = { _ in throw ServerMessageError("غير موجود") }
      $0.transitStudioClient.routeDraft = { id in
        #expect(id == "route-9")
        return route
      }
    }
    store.exhaustivity = .off

    await store.send(.task)
    await store.finish()
    await store.skipReceivedActions(strict: false)
    #expect(store.state.loadingEdit == false)
    #expect(store.state.draft.editingRouteID == "route-9")
    #expect(store.state.draft.editingDraftID == nil)
    #expect(store.state.draft.cityID == "aleppo")
    #expect(store.state.draft.line.count == 2)
    #expect(store.state.notice == nil)
  }

  @Test
  @MainActor
  func sendingWithoutANameSaysWhyAndSendsNothing() async {
    var state = readyState()
    state.draft.nameAr = "  "
    let store = TestStore(initialState: state) {
      TransitStudioFeature()
    } withDependencies: {
      $0.transitStudioClient.storeDraft = { _, _ in }
    }
    store.exhaustivity = .off

    await store.send(.submitTapped)
    #expect(store.state.problems == [.nameAr: "اسم المسار بالعربية مطلوب"])
    #expect(store.state.firstProblem == "اسم المسار بالعربية مطلوب")
    #expect(store.state.submitting == false)
  }

  @Test
  @MainActor
  func aSentRouteBecomesTheDraftTheNextSendUpdates() async {
    let sent = LockIsolated<[Int?]>([])
    let store = TestStore(initialState: readyState()) {
      TransitStudioFeature()
    } withDependencies: {
      $0.transitStudioClient.storeDraft = { _, _ in }
      $0.transitStudioClient.submit = { request, draftID in
        #expect(request.cityID == "damascus")
        #expect(request.nameAr == "خط المزة")
        sent.withValue { $0.append(draftID) }
        return 42
      }
    }
    store.exhaustivity = .off

    await store.send(.submitTapped)
    await store.receive(\.submitted)
    #expect(store.state.submitted == TransitStudioFeature.Submitted(id: 42, wasEdit: false))
    #expect(store.state.draft.editingDraftID == 42)

    await store.send(.editAgainTapped)
    await store.send(.submitTapped)
    await store.receive(\.submitted)
    #expect(sent.value == [nil, 42])
    #expect(store.state.submitted == TransitStudioFeature.Submitted(id: 42, wasEdit: true))
    await store.finish()
  }

  @Test
  @MainActor
  func theServersRefusalIsShownUnderItsField() async {
    let store = TestStore(initialState: readyState()) {
      TransitStudioFeature()
    } withDependencies: {
      $0.transitStudioClient.storeDraft = { _, _ in }
      $0.transitStudioClient.submit = { _, _ in
        throw StudioRefusal(message: "البيانات غير صالحة", fields: [.price: "عدد صحيح"])
      }
    }
    store.exhaustivity = .off

    await store.send(.submitTapped)
    await store.receive(\.submitFailed)
    #expect(store.state.submitting == false)
    #expect(store.state.message == "البيانات غير صالحة")
    #expect(store.state.problems == [.price: "عدد صحيح"])
    #expect(store.state.account == Self.person)
  }

  @Test
  @MainActor
  func aRefusedTokenSignsOut() async {
    let store = TestStore(initialState: readyState()) {
      TransitStudioFeature()
    } withDependencies: {
      $0.transitStudioClient.storeDraft = { _, _ in }
      $0.transitStudioClient.submit = { _, _ in throw AccountError.signedOut }
    }
    store.exhaustivity = .off

    await store.send(.submitTapped)
    await store.receive(\.submitFailed)
    #expect(store.state.account == nil)
    #expect(store.state.showsEditor == false)
    #expect(store.state.message == nil)
  }

  @Test
  @MainActor
  func eachChangeIsKeptForTheAccount() async {
    var state = readyState()
    state.mode = .line
    let saved = LockIsolated<[(Int, Int)]>([])
    let store = TestStore(initialState: state) {
      TransitStudioFeature()
    } withDependencies: {
      $0.transitStudioClient.storeDraft = { owner, draft in
        saved.withValue { $0.append((owner, draft.line.count)) }
      }
    }
    store.exhaustivity = .off

    await store.send(.mapTapped(StudioPoint(longitude: 36.3, latitude: 33.52)))
    await store.finish()
    #expect(saved.value.map { $0.0 } == [7])
    #expect(saved.value.map { $0.1 } == [3])

    // Ending the mode changes nothing to keep.
    await store.send(.doneTapped)
    await store.finish()
    #expect(saved.value.count == 1)
    #expect(store.state.mode == .idle)
  }

  /// A redraw leaves the stops where they are while the line is drawn, then
  /// puts each at its nearest point of the finished line.
  @Test
  @MainActor
  func aRedrawnLineTakesEachStopToItsNearestPoint() async {
    var state = readyState()
    state.draft.line = []
    for longitude in [36.25, 36.27, 36.29] {
      state.draft.addStop(at: StudioPoint(longitude: longitude, latitude: 33.51))
    }
    state.mode = .line
    let placed = state.draft.stops
    let store = TestStore(initialState: state) {
      TransitStudioFeature()
    } withDependencies: {
      $0.transitStudioClient.storeDraft = { _, _ in }
    }
    store.exhaustivity = .off

    for longitude in [36.24, 36.26, 36.28, 36.30] {
      await store.send(.mapTapped(StudioPoint(longitude: longitude, latitude: 33.5)))
    }
    #expect(store.state.draft.stops == placed)
    await store.send(.doneTapped)
    let snapped = store.state.draft.stops.map(\.point)
    let nearest = [36.25, 36.27, 36.29].map { StudioPoint(longitude: $0, latitude: 33.5) }
    #expect(snapped.count == 3)
    #expect(zip(snapped, nearest).allSatisfy { abs($0.longitude - $1.longitude) < 1e-9 && abs($0.latitude - $1.latitude) < 1e-9 })
    await store.finish()
  }

  /// The answer to a send that another draft replaced on screen goes to
  /// nothing: the next send must not update the first draft's id.
  @Test
  @MainActor
  func aSendsAnswerReachesOnlyTheDraftItWasSentFor() async {
    let clock = TestClock()
    let store = TestStore(initialState: readyState()) {
      TransitStudioFeature()
    } withDependencies: {
      $0.transitStudioClient.storeDraft = { _, _ in }
      $0.transitStudioClient.submit = { _, _ in
        try await clock.sleep(for: .seconds(1))
        return 43
      }
    }
    store.exhaustivity = .off

    await store.send(.submitTapped)
    await store.send(.newRouteTapped)
    await clock.advance(by: .seconds(1))
    await store.receive(\.submitted)
    #expect(store.state.submitting == false)
    #expect(store.state.submitted == nil)
    #expect(store.state.draft.editingDraftID == nil)
    #expect(store.state.draft.line.isEmpty)
  }

  /// The server takes no more edits to an approved draft. The screen shows
  /// why, and the person can send the edit as a new draft.
  @Test
  @MainActor
  func anApprovedDraftCanBeSentAsANewOne() async {
    let closed = "تم اعتماد هذه المساهمة ولا يمكن تعديلها. اقترح تعديلاً جديداً على الخط المنشور."
    var state = readyState()
    state.draft.editingDraftID = 5
    let sent = LockIsolated<[Int?]>([])
    let store = TestStore(initialState: state) {
      TransitStudioFeature()
    } withDependencies: {
      $0.transitStudioClient.storeDraft = { _, _ in }
      $0.transitStudioClient.submit = { _, draftID in
        sent.withValue { $0.append(draftID) }
        if draftID != nil {
          throw StudioRefusal(message: closed, fields: [:])
        }
        return 43
      }
    }
    store.exhaustivity = .off

    await store.send(.submitTapped)
    await store.receive(\.submitFailed)
    #expect(store.state.message == closed)
    #expect(store.state.closedDraft)

    await store.send(.newDraftTapped)
    await store.send(.submitTapped)
    await store.receive(\.submitted)
    #expect(sent.value == [5, nil])
    #expect(store.state.draft.editingDraftID == 43)
    #expect(store.state.closedDraft == false)
  }

  /// A route an edit link loads, or a draft from the list, replaces a draft
  /// with work only after the person agrees.
  @Test
  @MainActor
  func anotherDraftReplacesWorkOnlyWhenThePersonAgrees() async {
    let payload = StudioPayload(id: "5", cityID: "damascus", nameAr: "خط آخر", features: [StudioFeature(geometry: .line([[36.2, 33.5], [36.3, 33.5]]))])
    let other = TransitStudioDraft(payload)
    let store = TestStore(initialState: readyState()) {
      TransitStudioFeature()
    } withDependencies: {
      $0.transitStudioClient.storeDraft = { _, _ in }
    }
    store.exhaustivity = .off

    await store.send(.editLoaded(payload))
    #expect(store.state.confirmation != nil)
    #expect(store.state.draft.nameAr == "خط المزة")
    await store.send(.confirmation(.dismiss))
    #expect(store.state.draft.nameAr == "خط المزة")

    await store.send(.editLoaded(payload))
    await store.send(.confirmation(.presented(.replace(other))))
    #expect(store.state.draft == other)

    let listed = StudioRouteDraft(id: 6, cityId: "damascus", nameAr: "خط ثالث", geojson: .init(features: []), status: "pending")
    let list = TestStore(initialState: TransitSubmissionsFeature.State(cities: [], studioDraft: readyState().draft)) {
      TransitSubmissionsFeature()
    }
    list.exhaustivity = .off
    await list.send(.openTapped(listed))
    #expect(list.state.confirmation != nil)
    await list.send(.confirmation(.presented(.open(listed))))
    await list.receive(\.delegate)
  }

  /// «إضافة مسار» on a city screen starts a new route there. It never moves
  /// a stored edit to that city, where a send would update or move the
  /// earlier submission.
  @Test
  @MainActor
  func aNewRouteLinkStartsANewDraftInItsCity() async throws {
    let state = TransitStudioFeature.State(city: "aleppo")
    state.$account.withLock { $0 = Self.person }
    var sent = readyState().draft
    sent.editingDraftID = 42
    let stored = sent
    let list = try cities()
    let map = try emptyMap()
    let store = TestStore(initialState: state) {
      TransitStudioFeature()
    } withDependencies: {
      $0.date = .constant(Self.now)
      $0.apiClient.transitCities = { list }
      $0.apiClient.transitMap = { _ in map }
      $0.transitStudioClient.storedDraft = { _ in stored }
      $0.transitStudioClient.storeDraft = { _, _ in }
    }
    store.exhaustivity = .off

    await store.send(.task)
    #expect(store.state.confirmation != nil)
    #expect(store.state.draft == stored)
    var blank = TransitStudioDraft()
    blank.cityID = "aleppo"
    await store.send(.confirmation(.presented(.replace(blank))))
    await store.finish()
    await store.skipReceivedActions(strict: false)
    #expect(store.state.draft.editingDraftID == nil)
    #expect(store.state.draft.cityID == "aleppo")
    #expect(store.state.draft.line.isEmpty)
  }

  /// A withdrawn draft is deleted on the server. When it is the one open in
  /// the studio, the next send files a new draft instead of updating it.
  @Test
  @MainActor
  func withdrawingTheOpenDraftMakesTheNextSendANewOne() async {
    var state = readyState()
    state.draft.editingDraftID = 42
    state.submitted = TransitStudioFeature.Submitted(id: 42, wasEdit: false)
    state.submissions = TransitSubmissionsFeature.State(cities: [], studioDraft: state.draft)
    let store = TestStore(initialState: state) {
      TransitStudioFeature()
    } withDependencies: {
      $0.transitStudioClient.storeDraft = { _, _ in }
    }
    store.exhaustivity = .off

    await store.send(.submissions(.presented(.withdrawn(42))))
    await store.finish()
    await store.skipReceivedActions(strict: false)
    #expect(store.state.draft.editingDraftID == nil)
    #expect(store.state.submitted == nil)
    #expect(store.state.draft.nameAr == "خط المزة")
  }

  /// Leaving the screen stops an edit link's load and the city's routes.
  /// Both load again when the screen appears.
  @Test
  @MainActor
  func aLoadThatLeavingTheScreenStoppedRunsAgain() async throws {
    var state = TransitStudioFeature.State(city: "aleppo", edit: "route-9")
    state.$account.withLock { $0 = Self.person }
    state.draftOwner = Self.person.id
    state.loadingEdit = true
    state.referenceCity = "aleppo"
    state.abandonInFlight()
    let list = try cities()
    let map = try emptyMap()
    let route = StudioPayload(
      id: "route-9",
      cityID: "aleppo",
      nameAr: "خط الجامعة",
      routeID: "route-9",
      isPublishedRoute: true,
      features: [StudioFeature(geometry: .line([[37.1, 36.2], [37.2, 36.21]]))]
    )
    let store = TestStore(initialState: state) {
      TransitStudioFeature()
    } withDependencies: {
      $0.date = .constant(Self.now)
      $0.apiClient.transitCities = { list }
      $0.apiClient.transitMap = { _ in map }
      $0.transitStudioClient.storedDraft = { _ in nil }
      $0.transitStudioClient.storeDraft = { _, _ in }
      $0.transitStudioClient.draft = { _ in throw ServerMessageError("غير موجود") }
      $0.transitStudioClient.routeDraft = { _ in route }
    }
    store.exhaustivity = .off

    await store.send(.task)
    await store.finish()
    await store.skipReceivedActions(strict: false)
    #expect(store.state.loadingEdit == false)
    #expect(store.state.draft.editingRouteID == "route-9")
    #expect(store.state.reference != nil)
  }
}
