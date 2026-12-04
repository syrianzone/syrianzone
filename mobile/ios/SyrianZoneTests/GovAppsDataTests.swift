@testable import SyrianZone
import Foundation
import Testing

/// The website's rules for the government apps pages. The search and filter
/// cases are the website's `useDirectory.test.ts` rows, with the platforms
/// as the facet the apps page gives it.
struct GovAppsDataTests {
  private struct Row {
    let id: String
    let name: String
    var description: String?
    let platforms: [GovAppPlatform]
  }

  private let rows = [
    Row(id: "a", name: "أحمد", platforms: [.android]),
    Row(id: "b", name: "احمد", platforms: [.apple]),
    Row(id: "c", name: "مؤسسة", description: "خدمات البريد", platforms: [.android, .official]),
    Row(id: "d", name: "زميل", platforms: [])
  ]

  private func ids(query: String = "", platforms: Set<GovAppPlatform> = []) -> [String] {
    GovAppRules.results(rows, query: query, platforms: platforms) {
      GovAppRules.searchText(name: $0.name, description: $0.description)
    } offers: {
      $0.platforms
    }
    .map(\.id)
  }

  @Test
  func theSearchFoldsArabicSpellingInTheQueryAndTheName() {
    #expect(ids(query: "أحمد") == ["a", "b"])
    #expect(ids(query: "احمد") == ["a", "b"])
    #expect(ids(query: "مؤسسة") == ["c"])
    #expect(ids(query: "  ") == ["a", "b", "c", "d"])
  }

  @Test
  func theSearchReadsTheDescriptionToo() {
    #expect(ids(query: "البريد") == ["c"])
    #expect(ids(query: "civic") == [])
  }

  @Test
  func platformsAreOredTogetherAndAndedWithTheQuery() {
    #expect(ids(platforms: [.android, .official]) == ["a", "c"])
    #expect(ids(platforms: [.apple]) == ["b"])
    #expect(ids(query: "احمد", platforms: [.android]) == ["a"])
    #expect(ids(query: "مؤسسة", platforms: [.apple]) == [])
  }

  @Test
  func aLinkCountsOnlyWhenItIsNotBlank() {
    let links = GovAppPlatform.links(android: " https://play.google.com/store/apps/details?id=x ", apple: "  ", official: "https://moi.gov.sy")
    #expect(links.map { $0.platform } == [.android, .official])
    #expect(links.first?.url.absoluteString == "https://play.google.com/store/apps/details?id=x")
    #expect(GovAppPlatform.links(android: nil, apple: nil, official: nil).isEmpty)
  }

  @Test
  func anAppWithoutAnIconShowsTheWebsitesDefault() {
    #expect(GovAppRules.iconURL(nil)?.absoluteString == GovAppRules.defaultIcon)
    #expect(GovAppRules.iconURL("")?.absoluteString == GovAppRules.defaultIcon)
    #expect(GovAppRules.iconURL("https://example.com/civic.webp")?.absoluteString == "https://example.com/civic.webp")
  }

  @Test
  func theOverviewFallsBackToTheDescriptionInParagraphs() {
    #expect(GovAppRules.overview("أولى\n\nثانية\n\n\nثالثة ", description: "وصف") == ["أولى", "ثانية", "ثالثة"])
    #expect(GovAppRules.overview("", description: "وصف") == ["وصف"])
    #expect(GovAppRules.overview(nil, description: nil).isEmpty)
  }

  @Test
  func theButtonsNameWhereTheLinkLeads() {
    #expect(GovAppRules.androidButton(source: "google_play", isDirectApk: false) == "حمّل من Google Play")
    #expect(GovAppRules.androidButton(source: nil, isDirectApk: true) == "حمّل ملف APK الرسمي (أندرويد)")
    #expect(GovAppRules.androidButton(source: nil, isDirectApk: false) == "حمّل لأندرويد")
    #expect(GovAppRules.appleButton(source: "testflight") == "حمّل عبر TestFlight (آيفون)")
    #expect(GovAppRules.appleButton(source: nil) == "حمّل لآيفون")
    #expect(GovAppRules.androidSource("telegram") == "قناة تيليجرام الرسمية")
    #expect(GovAppRules.androidSource(nil) == nil)
  }

  @Test
  func theVerificationCardRows() {
    #expect(GovAppRules.supportedSystems([.android, .apple, .official]) == "أندرويد · آيفون (iOS) · ويب")
    #expect(GovAppRules.supportedSystems([]) == "—")
    #expect(GovAppRules.verifiedLabel(verifiedAt: "2026-11-28", updatedAt: nil, hasIdentifiers: true) == "28 تشرين الثاني 2026")
    #expect(GovAppRules.verifiedLabel(verifiedAt: "", updatedAt: "2026-01-05", hasIdentifiers: true) == "5 كانون الثاني 2026")
    #expect(GovAppRules.verifiedLabel(verifiedAt: "2026-11-28", updatedAt: nil, hasIdentifiers: false) == nil)
    #expect(GovAppRules.verifiedLabel(verifiedAt: "soon", updatedAt: nil, hasIdentifiers: true) == "soon")
  }

  @Test
  func aNoticeStaysUpThroughItsLastDayInUTC() {
    // 22:30 UTC on 4 December is already 5 December in Damascus. The server
    // keeps the notice until midnight UTC, and the website shows it.
    let lateOnTheLastDay = Date(timeIntervalSince1970: 1_796_423_400)
    let nextDay = Date(timeIntervalSince1970: 1_796_428_800)
    #expect(GovAppRules.noticeIsActive(expiresAt: nil, now: nextDay))
    #expect(GovAppRules.noticeIsActive(expiresAt: "2026-12-04", now: lateOnTheLastDay))
    #expect(!GovAppRules.noticeIsActive(expiresAt: "2026-12-04", now: nextDay))
    #expect(!GovAppRules.noticeIsActive(expiresAt: "2026-12-03", now: lateOnTheLastDay))
  }
}
