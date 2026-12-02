@testable import SyrianZone
import Foundation
import Testing

/// The tier list is a copy of the website's page. These tests check what a
/// copy can get wrong: a link that is not absolute https, and a logo that the
/// website does not have.
struct ShawarmaTiersTests {
  /// The files in `public/assets/shawarma`.
  static let logos: Set = [
    "Kamal-Ayash.webp",
    "SHAWERHA.webp",
    "abu-rateb.webp",
    "alaga.webp",
    "alager.webp",
    "checkin.webp",
    "faruk.webp",
    "just-shawarma.webp",
    "paprika.webp",
    "sbenti.webp"
  ]

  static let spots = ShawarmaTier.all.flatMap(\.spots)

  @Test
  func theTiersAreTheWebsites() {
    #expect(ShawarmaTier.all.map(\.rank) == ["S", "A", "B", "C"])
    #expect(ShawarmaTier.all.map(\.spots.count) == [4, 2, 3, 1])
  }

  @Test
  func everyLinkIsAbsoluteHTTPS() {
    for spot in Self.spots {
      #expect(spot.url?.scheme == "https", "\(spot.name)")
      #expect(spot.url?.host() != nil, "\(spot.name)")
      #expect(spot.logoURL?.scheme == "https", "\(spot.name)")
      #expect(spot.logoURL?.host() == "syrian.zone", "\(spot.name)")
    }
  }

  @Test
  func everyLogoIsAFileOfTheWebsite() {
    #expect(Set(Self.spots.map(\.logo)) == Self.logos)
    #expect(Self.spots.count == Self.logos.count)
  }
}
