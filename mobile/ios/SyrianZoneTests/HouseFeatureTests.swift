@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

/// The assembly's screens: the list's filters, a member's link, the archive's
/// lists, a page moved mid-load, and a member saved by an earlier build.
@MainActor
struct HouseFeatureTests {
  private nonisolated static func member(_ number: String, _ name: String, governorate: String = "ادلب") -> HouseMember {
    HouseMember(
      nameAr: name,
      governorateAr: governorate,
      governorateDisplayAr: governorate == "ادلب" ? "إدلب" : governorate,
      gender: "M",
      birthYear: 1980,
      selectionMethod: "انتخابات",
      status: "active",
      memberNumber: number
    )
  }

  @Test
  func legendTapsCombineAcrossGroupingsAndASecondTapClears() async {
    let store = TestStore(initialState: HouseFeature.State()) { HouseFeature() }
    await store.send(.legendTapped("تعيين")) { $0.filters = [.selection: "تعيين"] }
    await store.send(.binding(.set(\.dimension, .gender))) { $0.dimension = .gender }
    await store.send(.legendTapped("F")) { $0.filters = [.selection: "تعيين", .gender: "F"] }
    await store.send(.legendTapped("F")) { $0.filters = [.selection: "تعيين"] }
    await store.send(.filterChanged(.governorate, "حلب")) { $0.filters = [.selection: "تعيين", .governorate: "حلب"] }
    await store.send(.binding(.set(\.status, "resigned"))) { $0.status = "resigned" }
    await store.send(.binding(.set(\.query, "أحمد"))) { $0.query = "أحمد" }
    await store.send(.clearTapped) {
      $0.filters = [:]
      $0.query = ""
      $0.status = "active"
    }
  }

  @Test
  func aMemberLinkFindsItsMemberAndPeersInTheSavedList() async throws {
    let now = Date(timeIntervalSince1970: 1_796_000_000)
    let roster = [
      Self.member("73", "مصطفى عبدالوهاب موسى"),
      Self.member("70", "اقبال محمد منصور"),
      Self.member("167", "عبد الحميد عكيل العواك", governorate: "الحسكة")
    ]
    let saved = try JSONEncoder().encode(roster)
    let store = TestStore(initialState: HouseMemberFeature.State(memberNumber: "73")) {
      HouseMemberFeature()
    } withDependencies: {
      $0.date = .constant(now)
      $0.responseCache.load = { key in key == "house/members" ? ResponseCache.Entry(data: saved, savedAt: now) : nil }
      $0.apiClient.houseMembers = { roster }
    }
    store.exhaustivity = .off

    await store.send(.task)
    await store.receive(\.loaded)
    #expect(store.state.member?.nameAr == "مصطفى عبدالوهاب موسى")
    #expect(store.state.peers.map(\.memberNumber) == ["70"])
    #expect(store.state.loading == .idle)
  }

  @Test
  func aMemberMissingFromAFreshSavedListAsksTheServerFirst() async throws {
    let now = Date(timeIntervalSince1970: 1_796_000_000)
    let saved = try JSONEncoder().encode([Self.member("73", "مصطفى عبدالوهاب موسى")])
    let server = [Self.member("73", "مصطفى عبدالوهاب موسى"), Self.member("208", "عضو جديد")]
    let store = TestStore(initialState: HouseMemberFeature.State(memberNumber: "208")) {
      HouseMemberFeature()
    } withDependencies: {
      $0.date = .constant(now)
      $0.responseCache.load = { key in key == "house/members" ? ResponseCache.Entry(data: saved, savedAt: now) : nil }
      $0.apiClient.houseMembers = { server }
    }
    store.exhaustivity = .off

    await store.send(.task)
    await store.receive(\.loaded)
    // The saved copy is fresh, but it can be older than member 208.
    #expect(store.state.loading == .loading)
    await store.receive(\.answered)
    #expect(store.state.member?.nameAr == "عضو جديد")
    #expect(store.state.loading == .idle)
  }

  @Test
  func aMemberTheServerDoesNotHaveIsNotFoundAndARetryAsksAgain() async throws {
    let now = Date(timeIntervalSince1970: 1_796_000_000)
    let roster = [Self.member("73", "مصطفى عبدالوهاب موسى")]
    let saved = try JSONEncoder().encode(roster)
    let store = TestStore(initialState: HouseMemberFeature.State(memberNumber: "999")) {
      HouseMemberFeature()
    } withDependencies: {
      $0.date = .constant(now)
      $0.responseCache.load = { key in key == "house/members" ? ResponseCache.Entry(data: saved, savedAt: now) : nil }
      $0.apiClient.houseMembers = { roster }
    }
    store.exhaustivity = .off

    await store.send(.task)
    await store.receive(\.answered)
    #expect(store.state.member == nil)
    #expect(store.state.serverAnswered)
    #expect(store.state.loading == .idle)

    // Offline, the retry says so, not "not found".
    store.dependencies.apiClient.houseMembers = { throw URLError(.notConnectedToInternet) }
    await store.send(.retryTapped)
    await store.receive(\.failed)
    #expect(store.state.loading == .failed)
  }

  @Test
  func anotherListDropsTheLastListsOwnFiltersAndRows() async throws {
    let now = Date(timeIntervalSince1970: 1_796_000_000)
    let candidates = HouseArchive.parse("Name,Sex,Place,النتيجة\nب,أنثى,حلب,فائز\nأ,ذكر,حمص,خاسر\n", year: 2026)
    let saved = try JSONEncoder().encode(candidates)
    var state = HouseArchiveFeature.State()
    state.filters = HouseArchive.Filters(sex: "أنثى", appeal: "appealed")
    let store = TestStore(initialState: state) {
      HouseArchiveFeature()
    } withDependencies: {
      $0.date = .constant(now)
      $0.responseCache.load = { key in key == "house/archive/candidates" ? ResponseCache.Entry(data: saved, savedAt: now) : nil }
      $0.houseArchiveClient.sheet = { _ in "" }
    }
    store.exhaustivity = .off

    await store.send(.modeSelected(.candidates))
    #expect(store.state.filters == HouseArchive.Filters(sex: "أنثى"))
    #expect(store.state.loading == .loading)
    await store.receive(\.loaded)
    await store.receive(\.arranged)
    #expect(store.state.rows.map(\.name) == ["أ", "ب"])
    #expect(store.state.shown.map(\.name) == ["ب"])
    #expect(store.state.loading == .idle)

    await store.send(.binding(.set(\.ascending, false)))
    await store.receive(\.arranged)
    #expect(store.state.rows.map(\.name) == ["ب", "أ"])

    // The search runs in the same effect as the sort, not in the view: أ is
    // not a woman, so nothing shows.
    await store.send(.binding(.set(\.query, "أ")))
    await store.receive(\.arranged)
    #expect(store.state.shown.isEmpty)
  }

  @Test
  func aMemberPageMovedWhileLoadingAsksAgainInsteadOfSpinning() {
    var member = HouseMemberFeature.State(memberNumber: "73")
    member.loading = .loading
    #expect(Route.State.houseMember(member).abandoningInFlightWork() == .houseMember(HouseMemberFeature.State(memberNumber: "73")))
  }

  @Test
  func anArchiveMovedWhileLoadingAsksAgainInsteadOfSpinning() {
    var archive = HouseArchiveFeature.State()
    archive.loading = .loading
    #expect(Route.State.houseArchive(archive).abandoningInFlightWork() == .houseArchive(HouseArchiveFeature.State()))
  }

  /// The shape the build before this one saved: the whole record.
  @Test
  func aMemberSavedByAnEarlierBuildStillOpens() throws {
    let json = """
    {"kind":{"houseMember":{"_0":{"name_ar":"مصطفى عبدالوهاب موسى","governorate_ar":"ادلب",\
    "governorate_display_ar":"إدلب","governorate_id":"idlib","gender":"M","birth_year":1975,"age":51,\
    "selection_method":"انتخابات","status":"active","member_number":"73",\
    "management_position":"نائب أول لرئيس المجلس"}}},"title":"مصطفى عبدالوهاب موسى","subtitle":"مجلس الشعب"}
    """
    let item = try JSONDecoder().decode(SavedItem.self, from: Data(json.utf8))
    guard case .houseMember(let member) = item.kind else {
      Issue.record("The saved item is not a member")
      return
    }
    #expect(item.id == "house:73")
    #expect(item.route == .houseMember(HouseMemberFeature.State(member: member)))
    #expect(Route.State.houseMember(HouseMemberFeature.State(member: member)).savedItem == item)
    #expect(Route.State.houseMember(HouseMemberFeature.State(member: member)).webURL?.absoluteString == "https://syrian.zone/house/members/73")
    #expect(member.managementPosition == "نائب أول لرئيس المجلس")
  }
}
