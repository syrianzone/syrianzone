@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

/// The website's crossing rules. It has no tests of its own for them, so the
/// cases are the ones the React Native port pinned, on a clock the test sets.
struct CrossingsDataTests {
  private func crossing(
    slug: String = "nassib",
    country: String? = "الأردن",
    phone: String? = "963989860283",
    status: String = "open",
    direction: String? = "south",
    operationType: String? = "مسافرين وتجاري",
    windows: [WorkWindow] = [WorkWindow(start: "09:00", end: "17:00")],
    openingSoon: Bool = false,
    override: Crossing.OverridePayload? = nil,
    sortOrder: Int = 17
  ) -> Crossing {
    Crossing(
      slug: slug,
      nameAr: "منفذ نصيب الحدودي",
      country: country,
      _type: "crossing",
      status: status,
      phone: phone,
      sortOrder: sortOrder,
      direction: direction,
      operationType: operationType,
      windows: windows,
      mapsUrl: "https://maps.google.com/?q=32.5,36.2",
      openingSoon: openingSoon,
      override: override
    )
  }

  private func instant(_ iso: String) throws -> Date {
    try #require(ISO8601DateFormatter().date(from: iso))
  }

  @Test
  func anOrdinaryWindowIncludesItsFirstMinuteAndExcludesItsLast() {
    let window = WorkWindow(start: "09:00", end: "17:00")
    #expect([539, 540, 1019, 1020].map { window.isOpen(atMinute: $0) } == [false, true, true, false])
  }

  @Test
  func overnightEqualAndRoundTheClockWindows() {
    let overnight = WorkWindow(start: "09:00", end: "05:00")
    #expect([0, 299, 300, 539, 540, 1439].map { overnight.isOpen(atMinute: $0) } == [true, true, false, false, true, true])
    #expect(WorkWindow(start: "09:00", end: "09:00").isOpen(atMinute: 0))
    #expect(WorkWindow(h24: true).isOpen(atMinute: 600))
    #expect(!WorkWindow(end: "08:00").isOpen(atMinute: 60))
  }

  @Test
  func openingSoonComesFirstThenAnOverrideThenTheWindows() {
    #expect(crossing().status(atMinute: 600) == .open)
    #expect(crossing().status(atMinute: 1020) == .closed)
    #expect(crossing(override: .init(status: "closed", message: "مغلق مؤقتاً")).status(atMinute: 600) == .closed)
    #expect(crossing(windows: [], override: .init(status: "open")).status(atMinute: 600) == .open)
    #expect(crossing(override: .init(message: "تنبيه")).status(atMinute: 600) == .open)
    #expect(crossing(openingSoon: true, override: .init(status: "open")).status(atMinute: 600) == .opening)
  }

  /// The cases the website's bundled data never has: what an admin stored.
  @Test
  func theStoredStatusDecidesWhatTheWindowsCannot() {
    #expect(crossing(status: "closed").status(atMinute: 600) == .closed)
    #expect(crossing(status: "closed", override: .init(status: "open")).status(atMinute: 600) == .open)
    #expect(crossing(status: "open", windows: []).status(atMinute: 600) == .open)
    #expect(crossing(status: "unknown", windows: []).status(atMinute: 600) == .closed)
    #expect(crossing(status: "unknown").status(atMinute: 600) == .open)
  }

  @Test
  func theDamascusClockIgnoresTheDeviceZoneAndTheDateLine() throws {
    let lateInLondon = try instant("2026-11-14T22:30:45Z")
    #expect(SyriaCalendar.minute(lateInLondon) == 90)
    #expect(SyriaCalendar.zoneLabel(lateInLondon) == "GMT+3")
    // Before 2022 Syria still moved its clocks, and the zone remembers.
    let winterOf2020 = try instant("2020-01-15T12:00:00Z")
    #expect(SyriaCalendar.zoneLabel(winterOf2020) == "GMT+2")
  }

  @Test
  func hoursReadAsTheWebsiteWritesThem() {
    #expect(WorkWindow(start: "09:00", end: "17:00").hours == "9:00 ص \u{2013} 5:00 م")
    #expect(WorkWindow(start: "06:00", end: "00:00").hours == "6:00 ص \u{2013} 12:00 ص")
    #expect(WorkWindow(start: "12:05", end: "20:30").hours == "12:05 م \u{2013} 8:30 م")
    #expect(WorkWindow(h24: true).hours == "على مدار الساعة")
  }

  @Test
  func aRowSumsUpItsHours() {
    #expect(crossing().hoursSummary == "9:00 ص \u{2013} 5:00 م")
    #expect(crossing(windows: [WorkWindow(h24: true), WorkWindow(start: "09:00", end: "21:00")]).hoursSummary == "2 فترات عمل")
    #expect(crossing(windows: []).hoursSummary == nil)
    #expect(crossing(openingSoon: true).hoursSummary == nil)
  }

  @Test
  func thePhoneIsAWhatsAppLine() {
    #expect(crossing().phoneLabel == "+963 989 860 283")
    #expect(crossing().whatsAppURL?.absoluteString == "https://wa.me/963989860283")
    #expect(crossing(phone: "+963 989 860 283").whatsAppURL?.absoluteString == "https://wa.me/963989860283")
    #expect(crossing(phone: nil).phoneLabel == nil)
    #expect(crossing(phone: " ").whatsAppURL == nil)
  }

  @Test
  func theSharedMessageStatesTheStatusAtThatMinute() throws {
    // 14:00 UTC is 17:00 in Damascus: the window has just closed.
    let minute = try SyriaCalendar.minute(instant("2026-11-14T14:00:00Z"))
    #expect(crossing().shareMessage(atMinute: minute) == """
    🛂 منفذ نصيب الحدودي
    🔴 مغلق الآن
    🚦 مسافرين وتجاري
    🕘 ساعات العمل: 9:00 ص \u{2013} 5:00 م
    🌍 الدولة المقابلة: الأردن
    📞 واتساب: +963 989 860 283
    📍 الموقع: https://maps.google.com/?q=32.5,36.2

    🔗 التفاصيل: https://syrian.zone/crossings/nassib
    عبر المساحة السورية 🇸🇾
    """)
  }

  @Test
  func theSharedMessageNamesEachWindowAndSkipsWhatIsMissing() {
    let twoWindows = [WorkWindow(start: "09:00", end: "05:00", label: "مسافرين"), WorkWindow(start: "09:00", end: "21:00", label: "تجاري")]
    let text = crossing(country: nil, phone: nil, operationType: nil, windows: twoWindows).shareMessage(atMinute: 600)
    #expect(text.contains("🟢 مفتوح الآن\n🕘 مسافرين: 9:00 ص \u{2013} 5:00 ص\n🕘 تجاري: 9:00 ص \u{2013} 9:00 م\n📍"))
    #expect(!text.contains("🚦") && !text.contains("🌍") && !text.contains("📞"))
  }

  @Test
  func aCrossingAboutToOpenSharesNoHours() {
    let text = crossing(openingSoon: true).shareMessage(atMinute: 600)
    #expect(text.contains("🟡 قيد الافتتاح\n🌍"))
    #expect(!text.contains("🕘") && !text.contains("🚦"))
  }

  @Test
  func theListGroupsClockwiseFromTurkeyWithThePortsLast() {
    let list = ["sea", "south", nil, "north", "east", "west", "north", "up"].enumerated().map { index, direction in
      crossing(slug: "c\(index)", direction: direction)
    }
    let groups = list.byDirection
    #expect(groups.map(\.title) == ["المنافذ الشمالية", "المنافذ الغربية", "المنافذ الشرقية", "المنافذ الجنوبية", "المرافئ البحرية", "منافذ أخرى"])
    #expect(groups.map { $0.crossings.map(\.slug) } == [["c3", "c6"], ["c5"], ["c4"], ["c1"], ["c0"], ["c2", "c7"]])
  }

  // MARK: - What the device saved, and the two reducers

  private var source: CrossingsSource {
    CrossingsSource(source: "الهيئة العامة للمنافذ", sourceUrl: "https://example.org", asOf: "2026-11-30")
  }

  @Test
  func aListThatTheBuildBeforeSavedStillReads() throws {
    let list = [crossing(), crossing(slug: "bab-al-hawa", sortOrder: 1)]
    let old = try JSONDecoder().decode(CrossingsIndex.self, from: JSONEncoder().encode(list))
    #expect(old == CrossingsIndex(data: list, source: nil))

    let index = CrossingsIndex(data: list, source: source)
    #expect(try JSONDecoder().decode(CrossingsIndex.self, from: JSONEncoder().encode(index)) == index)
  }

  @Test
  @MainActor
  func aLinkedCrossingIsLookedForInEachListUntilThePersonChoosesAPin() async {
    let store = TestStore(initialState: CrossingsFeature.State(linkedNumber: 17)) { CrossingsFeature() }
    store.exhaustivity = .off

    // The saved copy has no such row, and the refresh after it failed.
    await store.send(.loaded(CrossingsIndex(data: [crossing(slug: "bab-al-hawa", sortOrder: 1)], source: nil)))
    #expect(store.state.selection == nil)
    #expect(store.state.linkedNumber == 17)

    // A later list has it.
    await store.send(.loaded(CrossingsIndex(data: [crossing()], source: source)))
    #expect(store.state.selection == "nassib")

    // The person chooses another pin: the next list leaves that choice alone.
    await store.send(.binding(.set(\.selection, "bab-al-hawa")))
    #expect(store.state.linkedNumber == nil)
    await store.send(.loaded(CrossingsIndex(data: [crossing()], source: source)))
    #expect(store.state.selection == "bab-al-hawa")
  }

  @Test
  @MainActor
  func aCrossingPageAsksUntilTheServerHasAnswered() async {
    // The list hands over a complete record. A link and a saved item do not.
    #expect(!CrossingDetailFeature.State(crossing: crossing(), source: source).awaitsServer)
    #expect(CrossingDetailFeature.State(crossing: crossing()).awaitsServer)

    // A link took the saved list's source, then its request was abandoned
    // (the window changed width). The page must still ask.
    var state = CrossingDetailFeature.State(slug: "nassib")
    state.crossing = crossing()
    state.source = source
    state.loading = .loading
    guard case .crossing(let abandoned) = Route.State.crossing(state).abandoningInFlightWork() else {
      Issue.record("a crossing page stays a crossing page")
      return
    }
    #expect(abandoned.awaitsServer)
    #expect(abandoned.loading != .loading)

    // The request ran to its end: nothing more to ask.
    let store = TestStore(initialState: state) { CrossingDetailFeature() }
    store.exhaustivity = .off
    await store.send(.refreshFinished)
    #expect(!store.state.awaitsServer)
  }
}
