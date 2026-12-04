import Foundation

/// One row of the website's leaderboard file, `/contributors.json`: a GitHub
/// account and its contributions today, this month, this year and in all.
struct ContributorStanding: Codable, Equatable, Identifiable, Sendable {
  let username: String
  let dailyContributions: Int
  let monthlyContributions: Int
  let yearlyContributions: Int
  let totalContributions: Int
  let avatarUrl: String?

  var id: String {
    username
  }

  /// The website's file, keyed in snake case. An empty file is an error, as
  /// the website says ("ملف المساهمين فارغ"): the app does not keep it as an
  /// answer, and the screen offers to try again.
  static func decodeBoard(_ data: Data) throws -> [ContributorStanding] {
    let decoder = JSONDecoder()
    decoder.keyDecodingStrategy = .convertFromSnakeCase
    let board = try decoder.decode([ContributorStanding].self, from: data)
    guard !board.isEmpty else { throw URLError(.zeroByteResource) }
    return board
  }

  func contributions(in period: ContributorPeriod) -> Int {
    switch period {
    case .daily: dailyContributions
    case .monthly: monthlyContributions
    case .yearly: yearlyContributions
    case .total: totalContributions
    }
  }

  /// The GitHub profile that every row of the website links to.
  var profileURL: URL? {
    URL(string: "https://github.com/\(username)")
  }

  /// The avatar at `pixels` wide. GitHub scales it, so a row does not
  /// download the full picture that the file names.
  func avatarURL(pixels: Int) -> URL? {
    guard let avatarUrl, var components = URLComponents(string: avatarUrl) else { return nil }
    components.queryItems = (components.queryItems ?? []) + [URLQueryItem(name: "s", value: "\(pixels)")]
    return components.url
  }
}

/// The website's four tabs, in its order.
enum ContributorPeriod: CaseIterable, Sendable {
  case daily
  case monthly
  case yearly
  case total

  var tab: String {
    switch self {
    case .daily: "يومي"
    case .monthly: "شهري"
    case .yearly: "سنوي"
    case .total: "إجمالي"
    }
  }

  /// The heading over the tab's leaders.
  var heading: String {
    switch self {
    case .daily: "أفضل المساهمين اليوم"
    case .monthly: "أفضل المساهمين هذا الشهر"
    case .yearly: "أفضل المساهمين هذا العام"
    case .total: "أفضل المساهمين على الإطلاق"
    }
  }

  /// What a count in this period counts.
  var label: String {
    switch self {
    case .daily: "اليوم"
    case .monthly: "هذا الشهر"
    case .yearly: "هذا العام"
    case .total: "الإجمالي"
    }
  }
}

/// The leaderboard in each period's order, sorted once for each answer.
struct ContributorBoard: Equatable, Sendable {
  private var orders: [ContributorPeriod: [ContributorStanding]] = [:]
  private var placesByUsername: [String: [ContributorPeriod: Int]] = [:]

  /// Most contributions first. A tie keeps the file's order, as the
  /// website's stable sort does, and each place is a position: the website
  /// numbers its rows one after another, ties included.
  init(_ standings: [ContributorStanding] = []) {
    for period in ContributorPeriod.allCases {
      let order = standings.enumerated()
        .sorted { ($0.element.contributions(in: period), $1.offset) > ($1.element.contributions(in: period), $0.offset) }
        .map(\.element)
      orders[period] = order
      for (index, standing) in order.enumerated() {
        placesByUsername[standing.username, default: [:]][period] = index + 1
      }
    }
  }

  var isEmpty: Bool {
    orders[.total]?.isEmpty ?? true
  }

  func ranked(by period: ContributorPeriod) -> [ContributorStanding] {
    orders[period] ?? []
  }

  /// A contributor's row. Nil when the file does not have them.
  func standing(_ username: String) -> ContributorStanding? {
    orders[.total]?.first { $0.username == username }
  }

  /// The place of a contributor in each period, counted from 1.
  func places(of username: String) -> [ContributorPeriod: Int] {
    placesByUsername[username] ?? [:]
  }
}
