@testable import SyrianZone
import Foundation
import Testing

/// Golden table of the website paths the app opens natively, and the screen
/// each one opens. When a path stops resolving, its links fall back to the
/// web sheet and nothing else fails, so this is the only place that notices.
struct RouteLinksTests {
  static let paths = [
    "promises",
    "promises?view=charts",
    "promises?governorate=aleppo&state=overdue",
    "promises/9",
    "phonebook",
    "crossings",
    "crossings/al-salama",
    "crossings?c=17",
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
    "transit/city/damascus?route=damascus-001",
    "transit/city/damascus/route/damascus-001",
    "transit/studio",
    "transit/studio?city=damascus",
    "transit/studio?city=damascus&edit=damascus-001",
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
    "muslim",
    "muslim/prayer",
    "muslim/prayer/aleppo",
    "muslim/ramadan",
    "muslim/ramadan/homs",
    "mishwar",
    "mishwar/12-some-place",
    "mishwar/damascus",
    "mishwar/damascus/food",
    "syrian-contributors",
    "atlas",
    "population",
    "fakenews",
    "games",
    "games/fakenews",
    "games/2048",
    "games/solitare",
    "games/solitaire",
    "priorities",
    "justice",
    "currency",
    "house",
    "about",
    "privacy",
    "terms",
    "stats",
    "board",
    "syid",
    "syid#fonts",
    "syid/logo",
    "syid/logo#symbolism-heading",
    "syid/flag",
    "syid/flag#flag-colors-heading",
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
      ("promises?view=charts", .promises(PromisesFeature.State(showsCharts: true))),
      (
        "promises?governorate=aleppo&state=overdue",
        .promises(PromisesFeature.State(filter: PromiseFilter(state: .overdue, governorate: "aleppo")))
      ),
      ("promises/9", .promise(PromiseDetailFeature.State(number: 9))),
      ("phonebook", .phonebook(PhonebookFeature.State())),
      ("crossings", .crossings(CrossingsFeature.State())),
      ("crossings/al-salama", .crossing(CrossingDetailFeature.State(slug: "al-salama"))),
      ("crossings?c=17", .crossings(CrossingsFeature.State(linkedNumber: 17))),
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
      ("transit/city/damascus?route=damascus-001", .transitRoute(TransitRouteFeature.State(cityID: "damascus", routeID: "damascus-001"))),
      ("transit/city/damascus/route/damascus-001", .transitRoute(TransitRouteFeature.State(cityID: "damascus", routeID: "damascus-001"))),
      ("transit/studio", .transitStudio(TransitStudioFeature.State())),
      ("transit/studio?city=damascus", .transitStudio(TransitStudioFeature.State(city: "damascus"))),
      ("transit/studio?city=damascus&edit=damascus-001", .transitStudio(TransitStudioFeature.State(city: "damascus", edit: "damascus-001"))),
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
      ("muslim", .muslim(PrayerFeature.State())),
      ("muslim/prayer", .prayer(PrayerFeature.State())),
      ("muslim/prayer/aleppo", .prayer(PrayerFeature.State(city: .aleppo))),
      ("muslim/ramadan", .ramadan(RamadanFeature.State())),
      ("muslim/ramadan/homs", .ramadan(RamadanFeature.State(city: .homs))),
      ("mishwar", .places(PlacesFeature.State())),
      ("mishwar/12-some-place", .place(PlaceDetailFeature.State(id: 12))),
      ("mishwar/damascus", .places(PlacesFeature.State(governorate: .damascus))),
      ("mishwar/damascus/food", .places(PlacesFeature.State(category: .food, governorate: .damascus))),
      ("syrian-contributors", .contributors(ContributorsFeature.State())),
      ("atlas", .atlas(AtlasFeature.State())),
      ("population", .atlas(AtlasFeature.State())),
      ("fakenews", .fakeNews(FakeNewsFeature.State())),
      ("games/fakenews", .fakeNews(FakeNewsFeature.State())),
      ("games", .games(GamesFeature.State())),
      ("games/2048", .game2048(Game2048Feature.State())),
      ("games/solitare", .solitaire(SolitaireFeature.State())),
      ("games/solitaire", .solitaire(SolitaireFeature.State())),
      ("priorities", .priorities(PrioritiesFeature.State())),
      ("justice", .justice(JusticeFeature.State())),
      ("currency", .currency(CurrencyFeature.State())),
      ("house", .house(HouseFeature.State())),
      ("about", .document(DocumentFeature.State(page: .about))),
      ("privacy", .document(DocumentFeature.State(page: .privacy))),
      ("terms", .document(DocumentFeature.State(page: .terms))),
      ("stats", .document(DocumentFeature.State(page: .stats))),
      ("board", .board(BoardFeature.State())),
      ("syid", .syId(SyIdFeature.State())),
      ("syid#fonts", .syId(SyIdFeature.State(anchor: "fonts"))),
      ("syid/logo", .syId(SyIdFeature.State(page: .logo))),
      ("syid/logo#symbolism-heading", .syId(SyIdFeature.State(page: .logo, anchor: "symbolism"))),
      ("syid/flag", .syId(SyIdFeature.State(page: .flag))),
      ("syid/flag#flag-colors-heading", .syId(SyIdFeature.State(page: .flag, anchor: "colors"))),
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
  func aMuslimLinkWithACityOpensThatGovernorate() throws {
    let url = try #require(URL(string: "syrianzone://muslim/prayer/deir-ez-zor"))
    #expect(Route.State(url: url) == .prayer(PrayerFeature.State(city: .deirEzZor)))
    #expect(Route.State(url: url)?.webURL?.path() == "/muslim/prayer/deir-ez-zor")
    let unknown = try #require(URL(string: "syrianzone://muslim/prayer/atlantis"))
    #expect(Route.State(url: unknown) == nil)
    let imsakiya = try #require(URL(string: "syrianzone://muslim/ramadan/rural-damascus"))
    #expect(Route.State(url: imsakiya) == .ramadan(RamadanFeature.State(city: .ruralDamascus)))
  }

  @Test(arguments: ["no-such-section", "transit/admin"])
  func unknownPathHasNoNativeScreen(path: String) throws {
    let url = try #require(URL(string: "syrianzone://\(path)"))
    #expect(Route.State(url: url) == nil)
  }

  /// Until the app has the screen, the link must reach the website's page,
  /// not the quiz that owns the rest of `/compass`.
  @Test
  func compassStatisticsHaveNoNativeScreenYet() throws {
    let url = try #require(URL(string: "syrianzone://compass/stats"))
    #expect(Route.State(url: url) == nil)
  }

  @Test
  func theSuggestFormStaysOnTheWebsite() throws {
    let url = try #require(URL(string: "https://syrian.zone/promises/suggest"))
    #expect(Route.State(url: url) == nil)
  }

  @Test
  func otherHostsAreNotAppLinks() throws {
    let url = try #require(URL(string: "https://example.com/promises"))
    #expect(Route.State(url: url) == nil)
  }
}
