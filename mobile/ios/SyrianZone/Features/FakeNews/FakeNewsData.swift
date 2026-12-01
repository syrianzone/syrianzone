import Foundation

/// هل تميّزها؟ as the web bundles it (`Domain/fakenewstest`), exported by
/// scripts/generate.sh to `Resources/fakenews.json`: the claims, their
/// categories, the rank tiers and the fact-checking tips.
struct FakeNewsData: Decodable, Sendable {
  struct Kind: Decodable, Equatable, Sendable {
    let id: String
    let label: String
    let shortLabel: String
  }

  struct Tier: Decodable, Equatable, Sendable {
    /// The lowest percentage of the tier.
    let min: Int
    let id: String
    let title: String
    let subtitle: String
  }

  struct Source: Decodable, Equatable, Sendable {
    let title: String
    let url: String
  }

  struct Claim: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let kind: String
    let text: String
    /// Whether the claim is true.
    let answer: Bool
    /// The fact-checkers' verdict (مؤكد، مضلّل، مفبرك…).
    let label: String
    let date: String
    let explain: String
    let image: String?
    let imageAlt: String?
    let source: Source
    let source2: Source?
  }

  let roundSize: Int
  let kinds: [Kind]
  let tiers: [Tier]
  let tips: [String]
  let claims: [Claim]

  static let shared: FakeNewsData = Bundled.load("fakenews")

  func kind(_ id: String) -> Kind? {
    kinds.first { $0.id == id }
  }

  func tier(percentage: Int) -> Tier? {
    tiers.last { $0.min <= percentage } ?? tiers.first
  }

  /// A round as the web picks one: the same number from each category, the
  /// rest from anywhere, shuffled.
  func round(using generator: inout some RandomNumberGenerator) -> [Claim] {
    let size = min(roundSize, claims.count)
    let perKind = size / max(kinds.count, 1)
    var picked: [Claim] = []
    for kind in kinds {
      picked += claims.filter { $0.kind == kind.id }.shuffled(using: &generator).prefix(perKind)
    }
    let rest = claims.filter { claim in !picked.contains { $0.id == claim.id } }.shuffled(using: &generator)
    picked += rest.prefix(size - picked.count)
    return picked.shuffled(using: &generator)
  }
}
