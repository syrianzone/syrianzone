@testable import SyrianZone
import Foundation
import Testing

/// Home's custom links and account keys. The first cases are the website's
/// own (`resources/js/Pages/Home/_lib/links.test.ts`).
struct HomeRulesTests {
  static let link = CustomLink(id: "a", url: "https://www.aljazeera.net", name: "الجزيرة")

  // MARK: - links.test.ts

  @Test
  func theAccountListWinsEvenWhenTheDeviceHoldsAnother() {
    let fromAccount = [CustomLink(id: "b", url: "https://example.com")]
    #expect(HomeAccountSettings(customLinks: fromAccount).links(device: [Self.link]) == fromAccount)
  }

  @Test
  func theDeviceCopyCountsOnlyWhenTheAccountHasNoList() {
    #expect(HomeAccountSettings().links(device: [Self.link]) == [Self.link])
    #expect(HomeAccountSettings(customLinks: []).links(device: [Self.link]).isEmpty)
  }

  // MARK: - The app's own

  @Test
  func anAccountLinkKeepsTheEmojiThisDeviceGaveIt() {
    var mine = Self.link
    mine.icon = "📰"
    let fromAccount = [CustomLink(id: "a", url: "https://aljazeera.net", name: "الجزيرة نت")]
    let links = HomeAccountSettings(customLinks: fromAccount).links(device: [mine])
    #expect(links == [CustomLink(id: "a", url: "https://aljazeera.net", name: "الجزيرة نت", icon: "📰")])
  }

  @Test
  func theAccountsAnswerDecodesWithKeysHomeDoesNotUse() throws {
    let json = Data(#"{"theme":"dark","showWeather":false,"customLinks":[{"id":"b","url":"https://example.com","label":"مثال"}]}"#.utf8)
    let settings = try JSONDecoder().decode(HomeAccountSettings.self, from: json)
    #expect(settings.showWeather == false)
    #expect(settings.showEvents == nil)
    #expect(settings.customLinks?.first?.displayName == "مثال")
  }

  @Test
  func aFormSavesOnlyAWebAddress() {
    #expect(!CustomLinkDraft(name: "  ", url: "https://example.com").isComplete)
    #expect(CustomLinkDraft(name: "مثال", url: "example.com").urlProblem == CustomLinkDraft.urlError)
    #expect(CustomLinkDraft(name: "مثال", url: " https://example.com ").urlProblem == nil)
  }

  @Test
  func anEditTrimsTheFieldsAndKeepsTheOtherKeys() {
    let old = CustomLink(id: "c", url: "https://old.example", label: "قديم", icon: "🔗")
    let draft = CustomLinkDraft(link: old)
    #expect(draft == CustomLinkDraft(name: "قديم", url: "https://old.example", icon: ""))
    let saved = CustomLinkDraft(name: " جديد ", url: " https://new.example ", icon: " ⭐ ").applied(to: old)
    #expect(saved == CustomLink(id: "c", url: "https://new.example", name: "جديد", label: "قديم", icon: "⭐"))
  }

  @Test
  func aTileOpensOnlyAWebAddress() {
    #expect(Self.link.safeURL == URL(string: "https://www.aljazeera.net"))
    #expect(CustomLink(id: "d", url: "javascript:alert(1)").safeURL == nil)
    #expect(CustomLink(id: "e", url: "www.example.com").safeURL == nil)
  }

  @Test
  func theIconIsTheEmojiOrTheSitesFavicon() {
    #expect(CustomLink(id: "f", url: "x", icon: "🔗").emoji == nil)
    #expect(CustomLink(id: "f", url: "x", icon: "⭐").emoji == "⭐")
    let favicon = URL(string: "https://www.google.com/s2/favicons?domain=www.aljazeera.net&sz=64")
    #expect(CustomLink(id: "g", url: "https://www.aljazeera.net/news").faviconURL == favicon)
    #expect(CustomLink(id: "g", url: "www.aljazeera.net").faviconURL == favicon)
    #expect(CustomLink(id: "h", url: "").displayName.isEmpty)
  }

  @Test
  func anEventOpensItsPageOnlyWhenItIsAWebAddress() {
    #expect(UpcomingEvent.url(" HTTPS://example.com/e/1 ") == URL(string: "HTTPS://example.com/e/1"))
    #expect(UpcomingEvent.url("javascript:alert(1)") == UpcomingEvent.platform)
    #expect(UpcomingEvent.url(nil) == UpcomingEvent.platform)
  }
}
