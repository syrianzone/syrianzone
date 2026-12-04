@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

/// Which draft the studio shows and keeps: a send's answer, a draft that
/// replaces another, a withdrawn draft and a load the screen stopped. Part
/// of the serialized suite, as these tests share the signed-in account too.
@MainActor
extension TransitStudioFeatureTests {
  /// The answer to a send that another draft replaced on screen goes to
  /// nothing: the next send must not update the first draft's id.
  @Test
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

  /// A route an edit link loads, or a draft from the list, replaces a draft
  /// with work only after the person agrees.
  @Test
  func anotherDraftReplacesWorkOnlyWhenThePersonAgrees() async throws {
    let payload = StudioPayload(id: "5", cityID: "damascus", nameAr: "خط آخر", features: [StudioFeature(geometry: .line([[36.2, 33.5], [36.3, 33.5]]))])
    let other = TransitStudioDraft(payload)
    let map = try emptyMap()
    let store = TestStore(initialState: readyState()) {
      TransitStudioFeature()
    } withDependencies: {
      // The opened draft loads its city's routes.
      $0.date = .constant(Self.now)
      $0.apiClient.transitMap = { _ in map }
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
    await store.finish()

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

  /// Two copies of the studio in one stack keep one draft for the account.
  /// A copy that shows again goes on with what the other copy stored, so
  /// its next change does not write an old draft over it.
  @Test
  func aStudioThatShowsAgainTakesTheDraftAnotherCopyStored() async throws {
    var state = readyState()
    state.draft.editingDraftID = 42
    state.submitted = TransitStudioFeature.Submitted(id: 42, wasEdit: false)
    var other = TransitStudioDraft()
    other.cityID = "aleppo"
    other.nameAr = "خط حلب"
    let stored = other
    let saved = LockIsolated<[TransitStudioDraft]>([])
    let list = try cities()
    let map = try emptyMap()
    let store = TestStore(initialState: state) {
      TransitStudioFeature()
    } withDependencies: {
      $0.date = .constant(Self.now)
      $0.apiClient.transitCities = { list }
      $0.apiClient.transitMap = { _ in map }
      $0.transitStudioClient.storedDraft = { _ in stored }
      $0.transitStudioClient.storeDraft = { _, draft in saved.withValue { $0.append(draft) } }
    }
    store.exhaustivity = .off

    await store.send(.task)
    #expect(store.state.draft == stored)
    #expect(store.state.submitted == nil)
    await store.send(.newRouteTapped)
    #expect(store.state.confirmation == nil)
    await store.finish()
    await store.skipReceivedActions(strict: false)
    #expect(saved.value.allSatisfy { $0.editingDraftID != 42 })
  }
}
