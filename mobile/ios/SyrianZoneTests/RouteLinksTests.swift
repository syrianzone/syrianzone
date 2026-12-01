@testable import SyrianZone
import Foundation
import Testing

/// Golden table of the website paths the app opens natively. When a path
/// stops resolving, its links fall back to the web sheet and nothing else
/// fails, so this is the only place that notices.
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
    "house"
  ]

  @Test(arguments: paths)
  func appLinkOpensANativeScreen(path: String) throws {
    let url = try #require(URL(string: "syrianzone://\(path)"))
    #expect(Route.State(url: url) != nil)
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
