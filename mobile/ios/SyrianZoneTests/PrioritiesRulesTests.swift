@testable import SyrianZone
import Foundation
import Testing

/// The website's share link and scoring for أولويات سوريا. The share cases are
/// the vitest cases of `Pages/Priorities/shareState.test.ts`, with the encoded
/// strings that the website's own code printed for them.
struct PrioritiesRulesTests {
  static let known = PrioritiesKnown(
    topics: ["economy", "justice", "housing", "ax~"],
    subFiles: ["salaries", "war_trials", "drug_rehab", "s1", "s2", "s3", "s4"],
    budget: 100,
    maxSubFiles: 5
  )

  static let topics = ["economy", "justice", "housing", "security", "politics", "digital"]

  // MARK: - Share state (shareState.test.ts)

  @Test
  func roundTripsThroughARealURLEvenWhenThePayloadContainsPlus() throws {
    let plan = PrioritiesPlan(points: ["ax~": 1, "economy": 0, "justice": 10], subFiles: ["salaries"])
    let state = plan.shareState(order: ["ax~", "economy", "justice"])
    #expect(state == "YXh+OjEsZWNvbm9teTowLGp1c3RpY2U6MTB8c2FsYXJpZXM=")

    let url = plan.shareURL(order: ["ax~", "economy", "justice"])
    #expect(url.absoluteString == "https://syrian.zone/priorities?state=YXh%2BOjEsZWNvbm9teTowLGp1c3RpY2U6MTB8c2FsYXJpZXM%3D")
    let param = try #require(URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "state" }?.value)
    #expect(param == state)
    #expect(PrioritiesPlan(shareState: param, known: Self.known) == plan)
  }

  @Test
  func decodesALegacyLinkWhoseRawPlusArrivedAsASpace() {
    let param = "YXh OjEsZWNvbm9teTowLGp1c3RpY2U6MTB8c2FsYXJpZXM="
    #expect(PrioritiesPlan(shareState: param, known: Self.known) == PrioritiesPlan(points: ["ax~": 1, "economy": 0, "justice": 10], subFiles: ["salaries"]))
  }

  @Test
  func readsAnOrdinaryLegacyLinkByteIdentically() {
    let legacy = "ZWNvbm9teTo2MCxqdXN0aWNlOjQwfHdhcl90cmlhbHMsZHJ1Z19yZWhhYg=="
    #expect(PrioritiesPlan(shareState: legacy, known: Self.known) == PrioritiesPlan(points: ["economy": 60, "justice": 40], subFiles: ["war_trials", "drug_rehab"]))
  }

  @Test
  func dropsUnknownIdsClampsToTheBudgetAndDeDuplicatesSubFiles() {
    let plan = PrioritiesPlan(
      points: ["economy": 90, "justice": 90, "housing": -5, "bogus": 10],
      subFiles: ["salaries", "salaries", "nope", "s1", "s2", "s3", "s4"]
    )
    let state = plan.shareState(order: ["economy", "justice", "housing", "bogus"])
    #expect(state == "ZWNvbm9teTo5MCxqdXN0aWNlOjkwLGhvdXNpbmc6LTUsYm9ndXM6MTB8c2FsYXJpZXMsc2FsYXJpZXMsbm9wZSxzMSxzMixzMyxzNA==")
    #expect(PrioritiesPlan(shareState: state, known: Self.known) == PrioritiesPlan(points: ["economy": 90, "justice": 10, "housing": 0], subFiles: ["salaries", "s1", "s2", "s3", "s4"]))
  }

  @Test
  func returnsNilForGarbage() {
    #expect(PrioritiesPlan(shareState: "%%%not base64", known: Self.known) == nil)
    // btoa('\xff\xfe'): base64, but not UTF-8.
    #expect(PrioritiesPlan(shareState: "//4=", known: Self.known) == nil)
  }

  /// Cases beyond the vitest file, decoded by the website's code: numbers as
  /// `parseInt` reads them, a link wrapped over two lines, and no padding.
  @Test
  func readsLooseNumbersWrappedAndUnpaddedLinksAsTheWebsiteDoes() {
    let loose = "ZWNvbm9teToxMGFiYyxqdXN0aWNlOiA3LGhvdXNpbmc6KzMsYXh+OjE6MnxzMSwsczI="
    let expected = PrioritiesPlan(points: ["economy": 10, "justice": 7, "housing": 3, "ax~": 1], subFiles: ["s1", "s2"])
    #expect(PrioritiesPlan(shareState: loose, known: Self.known) == expected)
    #expect(PrioritiesPlan(shareState: " \(loose.prefix(8))\n\(loose.dropFirst(8)) ", known: Self.known) == expected)
    #expect(PrioritiesPlan(shareState: "ZWNvbm9teTo1fA", known: Self.known) == PrioritiesPlan(points: ["economy": 5]))
  }

  /// The link the app makes for a real plan is the link the website makes.
  @Test
  func aRealPlanMakesTheWebsitesLink() {
    let plan = PrioritiesPlan(
      points: ["economy": 40, "justice": 25, "housing": 15, "security": 10, "politics": 5, "digital": 5],
      subFiles: ["drug_rehab", "political_parties"]
    )
    #expect(plan.shareURL(order: Self.topics).absoluteString == "https://syrian.zone/priorities?state=ZWNvbm9teTo0MCxqdXN0aWNlOjI1LGhvdXNpbmc6MTUsc2VjdXJpdHk6MTAscG9saXRpY3M6NSxkaWdpdGFsOjV8ZHJ1Z19yZWhhYixwb2xpdGljYWxfcGFydGllcw%3D%3D")
  }

  // MARK: - Stored plan

  /// The file the build before this one saved must still open.
  @Test
  func readsThePlanThePreviousBuildSaved() throws {
    let stored = Data(#"{"points":{"economy":40,"justice":60},"subFiles":["salaries","drug_rehab"]}"#.utf8)
    let plan = try JSONDecoder().decode(PrioritiesPlan.self, from: stored)
    #expect(plan == PrioritiesPlan(points: ["economy": 40, "justice": 60], subFiles: ["salaries", "drug_rehab"]))
    #expect(try JSONDecoder().decode(PrioritiesPlan.self, from: JSONEncoder().encode(plan)) == plan)
  }

  // MARK: - Ranking and persona

  @Test
  func aTieRanksTheEarlierFileFirstAsTheWebsiteDoes() {
    let plan = PrioritiesPlan(points: ["economy": 20, "justice": 30, "housing": 20, "security": 30])
    #expect(plan.ranked(Self.topics) { $0 } == ["justice", "security", "economy", "housing", "politics", "digital"])
  }

  @Test
  func thePersonaIsTheTopFileOfAFinishedPlanOnly() {
    let tied = PrioritiesPlan(points: ["economy": 50, "digital": 50])
    #expect(tied.persona(Self.topics, budget: 100) { $0 } == "economy")
    let unfinished = PrioritiesPlan(points: ["economy": 50, "digital": 49])
    #expect(unfinished.persona(Self.topics, budget: 100) { $0 } == nil)
  }

  // MARK: - Complexity

  /// The content's numbers (`resources/data/priorities.json`): base 10, 18 a
  /// sub-file, 15 a dependency, levels at 0, 35 and 70.
  @Test
  func complexityCountsSubFilesAndDependenciesUpToAHundred() {
    let ruled: Set = ["political_parties", "slum_reconstruction", "drug_rehab", "abroad_naturalization", "transportation_network", "corruption_trials"]
    func score(_ chosen: [String]) -> Int {
      PrioritiesRules.complexity(chosen: chosen, ruled: ruled, base: 10, perSubFile: 18, perDependency: 15)
    }
    #expect(score([]) == 10)
    #expect(score(["salaries"]) == 28)
    #expect(score(["drug_rehab"]) == 43)
    #expect(score(["political_parties", "civil_registry_digital", "drug_rehab"]) == 94)
    #expect(score(["political_parties", "civil_registry_digital", "drug_rehab", "salaries"]) == 100)
  }

  @Test
  func theLevelIsTheHighestMinimumReachedElseTheLowest() {
    #expect(PrioritiesRules.level(of: 28, mins: [0, 35, 70]) == 0)
    #expect(PrioritiesRules.level(of: 35, mins: [0, 35, 70]) == 1)
    #expect(PrioritiesRules.level(of: 94, mins: [0, 35, 70]) == 2)
    #expect(PrioritiesRules.level(of: 10, mins: [70, 35]) == 1)
  }

  // MARK: - Summary text

  @Test
  func theSummaryIsTheTextTheWebsiteCopies() {
    let text = PrioritiesRules.summary(
      persona: "مُحرك عجلة الحياة والاقتصاد الحر",
      top: [(emoji: "💼", name: "الملف الاقتصادي ومعالجة الفساد", points: 40), (emoji: "⚖️", name: "العدالة الانتقالية والمفقودين والتعافي", points: 25), (emoji: "🏡", name: "أزمة السكن العاجل وإعادة الإعمار", points: 15)],
      subFiles: ["إغاثة الرواتب"],
      complexity: "سهل ومبسط"
    )
    let expected = "🇸🇾 *بروفايل أولوياتي التوافقية لمستقبل سوريا ما بعد التحرير* 🇸🇾\n"
      + "لقد قمت بموازنة الـ 100 نقطة اهتمام، وحصلت على بروفايل: *\"مُحرك عجلة الحياة والاقتصاد الحر\"*\n\n"
      + "💡 *ترتيب الأولويات الثلاث الكبرى لدي:* \n"
      + "1. 💼 الملف الاقتصادي ومعالجة الفساد: %40 \n"
      + "2. ⚖️ العدالة الانتقالية والمفقودين والتعافي: %25 \n"
      + "3. 🏡 أزمة السكن العاجل وإعادة الإعمار: %15 \n"
      + "\n🎯 *الملفات الفرعية الأكثر إلحاحاً في خطتي:* \n"
      + " - إغاثة الرواتب\n"
      + "\n📊 *مقياس تداخل وتعقيد رؤيتي التخطيطية:* سهل ومبسط\n"
      + "\n🔗 قم بموازنة أولوياتك وفك شفرة تداخل الملفات السيادية والتنموية معنا!"
    #expect(text == expected)
  }
}
