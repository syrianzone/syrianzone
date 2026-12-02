@testable import SyrianZone
import Foundation
import Testing

/// The website ranks `/contributors.json` with
/// `contributors.toSorted((a, b) => b[metric] - a[metric])`. The expected
/// orders are what that line gives for the first eight rows of
/// `public/contributors.json`. Every daily count is 0, so the daily order is
/// the file's order.
struct ContributorsBoardTests {
  static let json = """
  [
    {"username": "meory101", "daily_contributions": 0, "monthly_contributions": 0, "yearly_contributions": 81, "total_contributions": 357, "avatar_url": "https://avatars.githubusercontent.com/u/113821964?v=4"},
    {"username": "SedrAlex", "daily_contributions": 0, "monthly_contributions": 3, "yearly_contributions": 53, "total_contributions": 104, "avatar_url": "https://avatars.githubusercontent.com/u/145951659?v=4"},
    {"username": "Rakwan007", "daily_contributions": 0, "monthly_contributions": 0, "yearly_contributions": 0, "total_contributions": 13, "avatar_url": "https://avatars.githubusercontent.com/u/118732869?v=4"},
    {"username": "firasuke", "daily_contributions": 0, "monthly_contributions": 12, "yearly_contributions": 1859, "total_contributions": 13475, "avatar_url": "https://avatars.githubusercontent.com/u/46160727?v=4"},
    {"username": "nawrzqal", "daily_contributions": 0, "monthly_contributions": 0, "yearly_contributions": 183, "total_contributions": 320, "avatar_url": "https://avatars.githubusercontent.com/u/109527937?v=4"},
    {"username": "simabilony", "daily_contributions": 0, "monthly_contributions": 10, "yearly_contributions": 115, "total_contributions": 279, "avatar_url": "https://avatars.githubusercontent.com/u/115995955?v=4"},
    {"username": "Rabee-Omran", "daily_contributions": 0, "monthly_contributions": 0, "yearly_contributions": 14, "total_contributions": 165, "avatar_url": "https://avatars.githubusercontent.com/u/66083931?v=4"},
    {"username": "Rami-Sabbagh", "daily_contributions": 0, "monthly_contributions": 56, "yearly_contributions": 93, "total_contributions": 9011, "avatar_url": "https://avatars.githubusercontent.com/u/6272475?v=4"}
  ]
  """

  static let fixture = try! ContributorStanding.decodeBoard(Data(json.utf8))

  @Test
  func theWebsitesFileDecodes() throws {
    let firasuke = try #require(Self.fixture.first { $0.username == "firasuke" })
    #expect(Self.fixture.count == 8)
    #expect(firasuke.monthlyContributions == 12)
    #expect(firasuke.yearlyContributions == 1859)
    #expect(firasuke.totalContributions == 13475)
    #expect(firasuke.avatarUrl == "https://avatars.githubusercontent.com/u/46160727?v=4")
  }

  @Test(arguments: [
    (ContributorPeriod.daily, ["meory101", "SedrAlex", "Rakwan007", "firasuke", "nawrzqal", "simabilony", "Rabee-Omran", "Rami-Sabbagh"]),
    (ContributorPeriod.monthly, ["Rami-Sabbagh", "firasuke", "simabilony", "SedrAlex", "meory101", "Rakwan007", "nawrzqal", "Rabee-Omran"]),
    (ContributorPeriod.yearly, ["firasuke", "nawrzqal", "simabilony", "Rami-Sabbagh", "meory101", "SedrAlex", "Rabee-Omran", "Rakwan007"]),
    (ContributorPeriod.total, ["firasuke", "Rami-Sabbagh", "meory101", "nawrzqal", "simabilony", "Rabee-Omran", "SedrAlex", "Rakwan007"])
  ])
  func eachPeriodRanksAsTheWebsiteDoes(period: ContributorPeriod, expected: [String]) {
    #expect(ContributorBoard(Self.fixture).ranked(by: period).map(\.username) == expected)
  }

  @Test
  func aPlaceIsThePositionInThatPeriod() {
    let board = ContributorBoard(Self.fixture)
    #expect(board.places(of: "firasuke") == [.daily: 4, .monthly: 2, .yearly: 1, .total: 1])
    #expect(board.places(of: "Rakwan007") == [.daily: 3, .monthly: 6, .yearly: 8, .total: 8])
    #expect(board.places(of: "nobody").isEmpty)
  }

  @Test
  func anEmptyFileIsAnEmptyBoard() throws {
    #expect(try ContributorBoard(ContributorStanding.decodeBoard(Data("[]".utf8))).isEmpty)
    #expect(!ContributorBoard(Self.fixture).isEmpty)
  }

  @Test
  func linksGoToGitHub() throws {
    let firasuke = try #require(Self.fixture.first { $0.username == "firasuke" })
    #expect(firasuke.profileURL?.absoluteString == "https://github.com/firasuke")
    #expect(firasuke.avatarURL(pixels: 132)?.absoluteString == "https://avatars.githubusercontent.com/u/46160727?v=4&s=132")
  }
}
