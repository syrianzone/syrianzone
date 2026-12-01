@testable import SyrianZone
import Foundation
import Testing

/// Golden table of the website paths the app opens natively, and the screen
/// each one opens. When a path stops resolving, its links fall back to the
/// web sheet and nothing else fails, so this is the only place that notices.
struct RouteLinksTests {
  static let paths = [
    "promises",
    "promises/9",
    "phonebook",
    "crossings",
    "govapps",
    "govapps/sham-cash",
    "ministries",
    "ministries/health",
    "governorates",
    "governorates/damascus",
    "wild",
    "wild/syrian-brown-bear",
    "abroad",
    "abroad/germany",
    "sites",
    "sites/syrian-zone",
    "transit",
    "transit/city/damascus",
    "tierlist",
    "tierlist/leaderboard",
    "polls/best-ministers",
    "polls/best-ministers/leaderboard",
    "compass",
    "compass/s/abc123",
    "govtcvs",
    "govtcvs/movements",
    "govtcvs/some-official",
    "syofficial",
    "syofficial?q=%D9%88%D8%B2%D8%A7%D8%B1%D8%A9",
    "roznama",
    "mishwar",
    "mishwar/12-some-place",
    "mishwar/damascus",
    "mishwar/damascus/food",
    "syrian-contributors",
    "atlas",
    "population",
    "fakenews",
    "games/fakenews",
    "priorities",
    "justice",
    "currency",
    "house",
    "muslim/quran",
    "muslim/quran?page=42",
    "muslim/quran?ayah=2:255",
    "muslim/quran?ayah=2:999",
    "muslim/quran?show=juz",
    "muslim/quran?page=604&focus"
  ]

  /// Which screen each path opens. A new path adds a row here too.
  @Test
  func eachPathOpensItsScreen() throws {
    let expected: [(String, Route.State)] = [
      ("promises", .promises(PromisesFeature.State())),
      ("promises/9", .promise(PromiseDetailFeature.State(number: 9))),
      ("phonebook", .phonebook(PhonebookFeature.State())),
      ("crossings", .crossings(CrossingsFeature.State())),
      ("govapps", .govApps(GovAppsFeature.State())),
      ("govapps/sham-cash", .govApp(GovAppDetailFeature.State(id: "sham-cash"))),
      ("ministries", .ministries(MinistriesFeature.State())),
      ("ministries/health", .ministry(MinistryDetailFeature.State(slug: "health"))),
      ("governorates", .governorates(GovernoratesFeature.State())),
      ("governorates/damascus", .governorate(GovernorateDetailFeature.State(id: "damascus"))),
      ("wild", .wildlife(WildlifeFeature.State())),
      ("wild/syrian-brown-bear", .species(SpeciesDetailFeature.State(slug: "syrian-brown-bear"))),
      ("abroad", .abroad(AbroadFeature.State())),
      ("abroad/germany", .abroadCountry(AbroadCountryFeature.State(slug: "germany"))),
      ("sites", .sites(SitesFeature.State())),
      ("sites/syrian-zone", .site(SiteDetailFeature.State(slug: "syrian-zone"))),
      ("transit", .transit(TransitFeature.State())),
      ("transit/city/damascus", .transitCity(TransitCityFeature.State(cityID: "damascus", nameAr: ""))),
      ("tierlist", .tierList(TierListFeature.State())),
      ("tierlist/leaderboard", .tierLeaderboard(LeaderboardFeature.State())),
      ("polls/best-ministers", .tierList(TierListFeature.State())),
      ("polls/best-ministers/leaderboard", .tierLeaderboard(LeaderboardFeature.State())),
      ("compass", .compass(CompassFeature.State())),
      ("compass/s/abc123", .compass(CompassFeature.State(sharedID: "abc123"))),
      ("govtcvs", .cvs(CVsFeature.State())),
      ("govtcvs/movements", .cvMovements(CVMovementsFeature.State())),
      ("govtcvs/some-official", .cv(CVDetailFeature.State(slug: "some-official"))),
      ("syofficial", .syOfficial(SyOfficialFeature.State())),
      ("syofficial?q=%D9%88%D8%B2%D8%A7%D8%B1%D8%A9", .syOfficial(SyOfficialFeature.State(query: "وزارة"))),
      ("roznama", .roznama(RoznamaFeature.State())),
      ("mishwar", .places(PlacesFeature.State())),
      ("mishwar/12-some-place", .place(PlaceDetailFeature.State(id: 12))),
      ("mishwar/damascus", .places(PlacesFeature.State(governorate: .damascus))),
      ("mishwar/damascus/food", .places(PlacesFeature.State(category: .food, governorate: .damascus))),
      ("syrian-contributors", .contributors(ContributorsFeature.State())),
      ("atlas", .atlas(AtlasFeature.State())),
      ("population", .atlas(AtlasFeature.State())),
      ("fakenews", .fakeNews(FakeNewsFeature.State())),
      ("games/fakenews", .fakeNews(FakeNewsFeature.State())),
      ("priorities", .priorities(PrioritiesFeature.State())),
      ("justice", .justice(JusticeFeature.State())),
      ("currency", .currency(CurrencyFeature.State())),
      ("house", .house(HouseFeature.State())),
      ("muslim/quran", .quran(QuranFeature.State())),
      ("muslim/quran?page=42", .quran(QuranFeature.State(place: Mushaf.Place(page: 42)))),
      ("muslim/quran?ayah=2:255", .quran(QuranFeature.State(place: Mushaf.Place(page: 42, ayah: AyahID(surah: 2, ayah: 255))))),
      // No such ayah: the reader opens where it was last.
      ("muslim/quran?ayah=2:999", .quran(QuranFeature.State())),
      ("muslim/quran?show=juz", .quran(QuranFeature.State(index: .juz))),
      ("muslim/quran?page=604&focus", .quran(QuranFeature.State(place: Mushaf.Place(page: 604), isFocused: true)))
    ]
    #expect(expected.map(\.0).sorted() == Self.paths.sorted())
    for (path, state) in expected {
      let url = try #require(URL(string: "syrianzone://\(path)"))
      #expect(Route.State(url: url) == state, "\(path)")
    }
  }

  @Test(arguments: paths)
  func siteLinkOpensTheSameScreenAsTheAppLink(path: String) throws {
    let app = try #require(URL(string: "syrianzone://\(path)"))
    let site = try #require(URL(string: "https://syrian.zone/\(path)"))
    #expect(Route.State(url: site) == Route.State(url: app))
  }

  @Test(arguments: paths)
  func theLinkAScreenSharesOpensNatively(path: String) throws {
    let url = try #require(URL(string: "syrianzone://\(path)"))
    let shared = try #require(Route.State(url: url)?.webURL)
    #expect(Route.State(url: shared) != nil)
  }

  @Test
  func unknownPathHasNoNativeScreen() throws {
    let url = try #require(URL(string: "syrianzone://no-such-section"))
    #expect(Route.State(url: url) == nil)
  }

  @Test
  func otherHostsAreNotAppLinks() throws {
    let url = try #require(URL(string: "https://example.com/promises"))
    #expect(Route.State(url: url) == nil)
  }
}
