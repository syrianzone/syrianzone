@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

/// The priorities screen: the website's limits, and what a shared link opens.
@MainActor
@Suite(.serialized)
struct PrioritiesFeatureTests {
  /// A finished plan with three sub-files, as the website encodes it.
  static let shared = "ZWNvbm9teTo0MCxqdXN0aWNlOjI1LGhvdXNpbmc6MTUsc2VjdXJpdHk6MTAscG9saXRpY3M6NSxkaWdpdGFsOjV8cG9saXRpY2FsX3BhcnRpZXMsY2l2aWxfcmVnaXN0cnlfZGlnaXRhbCxkcnVnX3JlaGFi"
  static let sharedPlan = PrioritiesPlan(
    points: ["economy": 40, "justice": 25, "housing": 15, "security": 10, "politics": 5, "digital": 5],
    subFiles: ["political_parties", "civil_registry_digital", "drug_rehab"]
  )

  private func screen(
    saved: PrioritiesPlan = PrioritiesPlan(),
    sharedState: String? = nil,
    clock: TestClock<Duration> = TestClock()
  ) -> TestStoreOf<PrioritiesFeature> {
    Shared(.prioritiesPlan).withLock { $0 = saved }
    let store = TestStore(initialState: PrioritiesFeature.State(sharedState: sharedState)) {
      PrioritiesFeature()
    } withDependencies: {
      $0.continuousClock = clock
    }
    store.exhaustivity = .off
    return store
  }

  @Test
  func aSharedLinkOpensTheResultTheWebsiteShows() {
    let state = screen(sharedState: Self.shared).state
    #expect(state.tab == .result)
    #expect(state.sharedPlan == Self.sharedPlan)
    #expect(state.data.persona(of: state.current)?.id == "economy")
    #expect(state.data.topThree(of: state.current).map(\.id) == ["economy", "justice", "housing"])
    let complexity = state.data.complexity(of: state.current)
    #expect(complexity.value == 94)
    #expect(complexity.label == "شديد التعقيد والتشابك")
    #expect(complexity.dependencies.map(\.isFulfilled) == [false, true, false])
    // The screen shares the same link back, byte for byte.
    #expect(Route.State.priorities(state).webURL?.absoluteString == "https://syrian.zone/priorities?state=\(Self.shared)")
  }

  @Test
  func anUnfinishedPlanSharesThePageOnly() {
    let state = screen(saved: PrioritiesPlan(points: ["economy": 60])).state
    #expect(Route.State.priorities(state).webURL?.absoluteString == "https://syrian.zone/priorities")
  }

  @Test
  func pointsPastTheBudgetStopAtItAndSayWhy() async {
    let store = screen(saved: PrioritiesPlan(points: ["economy": 95]))
    await store.send(.setPoints(topic: "justice", points: 10))
    #expect(store.state.plan.points("justice") == 5)
    #expect(store.state.limitHits == 1)
    #expect(store.state.notice == "لقد استنفدت نقاطك المتاحة. لزيادة نقاط هذا الملف، يرجى تقليل نقاط ملف آخر أولاً.")
  }

  @Test
  func aSixthSubFileIsRefused() async {
    let five = ["salaries", "war_trials", "drug_rehab", "arms_control", "rubble_clearance"]
    let store = screen(saved: PrioritiesPlan(subFiles: five))
    await store.send(.subFileTapped("digital_banking"))
    #expect(store.state.plan.subFiles == five)
    #expect(store.state.notice == "تم بلوغ الحد الأقصى! يرجى إلغاء تفعيل أحد الملفات الفرعية النشطة أولاً لضمان التركيز الوطني.")
  }

  @Test
  func eachRefusalKeepsTheNoticeForFourMoreSeconds() async {
    let clock = TestClock()
    let five = ["salaries", "war_trials", "drug_rehab", "arms_control", "rubble_clearance"]
    let store = screen(saved: PrioritiesPlan(points: ["economy": 100], subFiles: five), clock: clock)
    await store.send(.setPoints(topic: "justice", points: 10))
    await clock.advance(by: .seconds(3.5))
    await store.send(.subFileTapped("digital_banking"))
    // The first notice's four seconds end here. The second notice stays.
    await clock.advance(by: .seconds(1))
    await store.skipReceivedActions(strict: false)
    #expect(store.state.notice == "تم بلوغ الحد الأقصى! يرجى إلغاء تفعيل أحد الملفات الفرعية النشطة أولاً لضمان التركيز الوطني.")
    await clock.advance(by: .seconds(3.5))
    await store.receive(\.dismissNotice)
    #expect(store.state.notice == nil)
  }

  @Test
  func anEmptyOrCutShortLinkOpensTheSavedPlan() {
    let saved = PrioritiesPlan(points: ["digital": 100])
    // An empty `?state=`, and `economy:5|`: a plan short of the budget.
    for link in ["", "ZWNvbm9teTo1fA"] {
      let state = screen(saved: saved, sharedState: link).state
      #expect(state.sharedPlan == nil)
      #expect(state.tab == .plan)
      #expect(state.current == saved)
    }
  }

  @Test
  func aSharedPlanReplacesTheSavedOneOnlyWhenKept() async {
    let saved = PrioritiesPlan(points: ["digital": 100])
    let store = screen(saved: saved, sharedState: Self.shared)
    await store.send(.setPoints(topic: "digital", points: 0))
    #expect(store.state.plan == saved)
    await store.send(.keepSharedPlanTapped)
    #expect(store.state.sharedPlan == nil)
    #expect(Shared(.prioritiesPlan).wrappedValue == Self.sharedPlan)
  }
}
