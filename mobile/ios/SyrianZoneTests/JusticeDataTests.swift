@testable import SyrianZone
import Foundation
import Testing

/// The bundled copy against the API's own test (tests/Feature/CivicContentApiTest.php):
/// the ranks add up to the ranked total, and a name on the regime's list is
/// marked exactly when it is among the announced detainees.
struct JusticeDataTests {
  @Test func ranksAddUpToTheRankedTotal() {
    let data = Justice.bundled
    #expect(data.ranks.map(\.count).reduce(0, +) == data.meta.rankedTotal)
  }

  @Test func aNameIsMarkedExactlyWhenItIsAnnounced() {
    let data = Justice.bundled
    let announced = Set(data.individuals.map(\.name))
    #expect(data.hierarchy.root.detained == announced.contains(data.hierarchy.root.name))
    for member in data.hierarchy.groups.flatMap(\.members) {
      #expect(member.detained == announced.contains(member.name), "\(member.name)")
    }
  }

  /// The website's `formatGregorianSyrianShort("2025-06-15")`.
  @Test func updatedDateReadsAsOnTheWebsite() throws {
    let day = try #require(SyriaCalendar.parseISODay("2025-06-15"))
    #expect(SyriaCalendar.label(day) == "15 حزيران 2025")
  }
}
