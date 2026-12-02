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
    "atlas?layer=rainfall&governorate=hama",
    "atlas?layer=environmental",
    "atlas?layer=environmental&governorate=damascus",
    "atlas?layer=rainfall&governorate=Hama",
    "atlas?layer=environmental&governorate=rif-dimashq",
    "atlas?layer=rainfall&governorate=",
    "population",
    "fakenews",
    "games/fakenews",
    "priorities",
    "justice",
    "currency",
    "house",
    "about",
    "privacy",
    "terms",
    "stats"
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
      ("atlas?layer=rainfall&governorate=hama", .atlas(AtlasFeature.State(layer: .rainfall, selected: "hama"))),
      ("atlas?layer=environmental", .atlas(AtlasFeature.State(layer: .environmental))),
      ("atlas?layer=environmental&governorate=damascus", .atlas(AtlasFeature.State(layer: .environmental, selected: "damascus"))),
      ("atlas?layer=rainfall&governorate=Hama", .atlas(AtlasFeature.State(layer: .rainfall, selected: "hama"))),
      ("atlas?layer=environmental&governorate=rif-dimashq", .atlas(AtlasFeature.State(layer: .environmental, selected: "rural-damascus"))),
      ("atlas?layer=rainfall&governorate=", .atlas(AtlasFeature.State(layer: .rainfall))),
      ("population", .atlas(AtlasFeature.State())),
      ("fakenews", .fakeNews(FakeNewsFeature.State())),
      ("games/fakenews", .fakeNews(FakeNewsFeature.State())),
      ("priorities", .priorities(PrioritiesFeature.State())),
      ("justice", .justice(JusticeFeature.State())),
      ("currency", .currency(CurrencyFeature.State())),
      ("house", .house(HouseFeature.State())),
      ("about", .document(DocumentFeature.State(page: .about))),
      ("privacy", .document(DocumentFeature.State(page: .privacy))),
      ("terms", .document(DocumentFeature.State(page: .terms))),
      ("stats", .document(DocumentFeature.State(page: .stats)))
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
