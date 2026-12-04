@testable import SyrianZone
import Foundation
import Testing

/// The website's counting, grouping and seating rules for the assembly. The
/// website has no tests for them, so the expected values are what its own
/// functions (`ParliamentChart2026.tsx`, `Index.tsx`) return under Node for
/// the same input, in 2026.
struct HouseRosterTests {
  private struct Member: HouseRecord {
    var nameAr = "عضو"
    var governorateAr: String? = "حلب"
    var governorateDisplayAr: String? = "حلب"
    var governorateId: String? = "aleppo"
    var district: String?
    var gender: String? = "M"
    var birthYear: Int? = 1980
    var selectionMethod: String? = "انتخابات"
    var status = "active"
    var memberNumber: String?
    var managementPosition: String?
    var facebookUrl: String?
    var twitterUrl: String?
  }

  @Test
  func theAgeGroupComesFromTheBirthYearAlone() {
    let years: [Int?] = [1990, 1997, 1996, 1987, 1977, 1967, 1966, nil, 0, 1899, 2101, 2100, 1900]
    #expect(years.map { HouseRoster.ageGroup(birthYear: $0, year: 2026) } == [
      "30s",
      "lt30",
      "30s",
      "30s",
      "40s",
      "50s",
      "60p",
      "غير محدد",
      "غير محدد",
      "غير محدد",
      "غير محدد",
      "lt30",
      "60p"
    ])
  }

  @Test
  func sharesReadAsJavaScriptWritesThem() {
    let cases: [(Int, Int, String)] = [
      (1, 400, "0.3"),
      (3, 400, "0.8"),
      (1, 8, "12.5"),
      (1, 3, "33.3"),
      (2, 3, "66.7"),
      (23, 207, "11.1"),
      (136, 207, "65.7"),
      (71, 207, "34.3"),
      (184, 207, "88.9"),
      (0, 5, "0.0"),
      (5, 5, "100.0"),
      (7, 40, "17.5"),
      (1, 40, "2.5"),
      (9, 40, "22.5"),
      (1, 6, "16.7"),
      (1, 7, "14.3"),
      (0, 0, "0.0")
    ]
    for (part, total, expected) in cases {
      #expect(HouseRoster.percent(part, of: total) == expected, "\(part)/\(total)")
    }
  }

  @Test
  func groupsOfOneSizeKeepTheOrderOfTheirFirstMember() {
    let members = ["دمشق", "حلب", "حمص", "حلب", "حمص", "دمشق", "اللاذقية", "حلب"].map { Member(governorateAr: $0) }
    #expect(HouseRoster.breakdown(members, by: .governorate, year: 2026) == [
      HouseGroupCount(group: "حلب", count: 3),
      HouseGroupCount(group: "دمشق", count: 2),
      HouseGroupCount(group: "حمص", count: 2),
      HouseGroupCount(group: "اللاذقية", count: 1)
    ])
  }

  @Test
  func theChartAndTheFiltersReadMissingFieldsDifferently() {
    let blank = Member(governorateAr: nil, gender: nil, birthYear: nil, selectionMethod: nil)
    #expect(HouseDimension.allCases.map { $0.group(of: blank, year: 2026) } == ["غير محدد", "غير محدد", "M", "غير محدد", "no_social"])
    // A blank field matches no choice of the list's filters, as on the website.
    #expect(HouseDimension.allCases.map { $0.filterValue(of: blank, year: 2026) } == [nil, nil, nil, "غير محدد", "no_social"])
    let social = Member(facebookUrl: "  ", twitterUrl: "https://x.com/someone")
    #expect(HouseDimension.social.group(of: social, year: 2026) == "has_social")
    #expect(HouseDimension.social.group(of: Member(facebookUrl: " "), year: 2026) == "no_social")
  }

  @Test
  func theHeaderCountsEveryMemberThenTheActiveMenAndWomen() {
    let members = [
      Member(gender: "F"),
      Member(gender: "M"),
      Member(gender: nil),
      Member(gender: "F", status: "resigned"),
      Member(status: "")
    ]
    let count = HouseRoster.headcount(members)
    #expect(count.total == 5)
    #expect(count.male == 3)
    #expect(count.female == 1)
    #expect(HouseRoster.statusCounts(members) == ["active": 4, "resigned": 1])
  }

  @Test
  func theListMatchesTheNameEveryFilterAndTheStatus() {
    let members = [
      Member(nameAr: "أحمد علي", governorateAr: "حلب", gender: "M", memberNumber: "1"),
      Member(nameAr: "سلمى", governorateAr: "حلب", gender: "F", selectionMethod: "تعيين", memberNumber: "2"),
      Member(nameAr: "رهف", governorateAr: "حمص", gender: "F", memberNumber: "3"),
      Member(nameAr: "احمد سالم", governorateAr: "حمص", gender: nil, status: "resigned", memberNumber: "4")
    ]
    func numbers(_ query: String = "", _ filters: [HouseDimension: String] = [:], status: String = "active") -> [String?] {
      HouseRoster.matching(members, query: query, filters: filters, status: status, year: 2026).map(\.memberNumber)
    }
    #expect(numbers("احمد") == ["1"])
    #expect(numbers("احمد", status: "resigned") == ["4"])
    #expect(numbers("", [.gender: "F"]) == ["2", "3"])
    #expect(numbers("", [.gender: "F", .governorate: "حلب"]) == ["2"])
    #expect(numbers("", [.selection: "تعيين", .age: "40s"]) == ["2"])
    #expect(numbers("", [.gender: "M"], status: "resigned") == [])
  }

  @Test
  func governoratesFollowTheTablesOrderAndMembersTheirNames() {
    let members = [
      Member(nameAr: "ياسر", governorateAr: "حلب", governorateDisplayAr: "حلب", governorateId: "aleppo"),
      Member(nameAr: "باسل", governorateAr: "ادلب", governorateDisplayAr: "إدلب", governorateId: "idlib"),
      Member(nameAr: "أمل", governorateAr: "حلب", governorateDisplayAr: "حلب", governorateId: "aleppo"),
      Member(nameAr: "زياد", governorateAr: "مكان", governorateDisplayAr: "مكان", governorateId: nil),
      Member(nameAr: "هدى", governorateAr: "دمشق", governorateDisplayAr: "دمشق", governorateId: "damascus")
    ]
    let groups = HouseRoster.byGovernorate(members)
    #expect(groups.map(\.label) == ["دمشق", "حلب", "إدلب", "مكان"])
    #expect(groups[1].members.map(\.nameAr) == ["أمل", "ياسر"])
  }

  @Test
  func peersShareTheSpellingOfTheGovernorate() {
    let member = Member(nameAr: "ب", governorateAr: "ادلب", memberNumber: "1")
    let members = [
      member,
      Member(nameAr: "ت", governorateAr: "ادلب", memberNumber: "2"),
      Member(nameAr: "أ", governorateAr: "ادلب", memberNumber: "3"),
      Member(nameAr: "ث", governorateAr: "حلب", memberNumber: "4")
    ]
    #expect(HouseRoster.peers(of: member, in: members).map(\.memberNumber) == ["3", "2"])
  }

  // MARK: Seats

  /// The seats' groups, ring by ring from the inside, each ring left to right
  /// as runs (`Bx7 Ax12`), and the first and last seat.
  private func layout(_ spec: [(String, Int)]) -> (order: String, rings: String, seats: [HouseSeat]) {
    let members = spec.flatMap { key, count in (0..<count).map { Member(governorateAr: key, memberNumber: "\(key)-\($0)") } }
    let order = HouseRoster.breakdown(members, by: .governorate, year: 2026)
    let seats = HemicycleLayout.seats(for: members, dimension: .governorate, order: order.map(\.group), year: 2026)
    var rings = Array(repeating: [String](), count: 7)
    for seat in seats {
      let radius = hypot(Double(seat.point.x) - 200, 188 - Double(seat.point.y))
      rings[Int(((radius - 72) * 7 / 106).rounded()) - 1].append(seat.group)
    }
    let text = rings.filter { !$0.isEmpty }.map { ring in
      var runs: [(String, Int)] = []
      for group in ring {
        if runs.last?.0 == group {
          runs[runs.count - 1].1 += 1
        } else {
          runs.append((group, 1))
        }
      }
      return runs.map { "\($0.0)x\($0.1)" }.joined(separator: " ")
    }
    return (order.map { "\($0.group):\($0.count)" }.joined(separator: ","), text.joined(separator: " | "), seats)
  }

  @Test
  func twoGroupsSitAsTheWebsiteSeatsThem() {
    let result = layout([("B", 71), ("A", 136)])
    #expect(result.order == "A:136,B:71")
    #expect(result.rings == "Bx7 Ax12 | Bx8 Ax15 | Bx9 Ax17 | Bx10 Ax20 | Bx11 Ax22 | Bx12 Ax24 | Bx14 Ax26")
    #expect(result.seats.count == 207)
    #expect(abs(Double(result.seats[0].point.x) - 113.15477989513306) < 1e-9)
    #expect(abs(Double(result.seats[0].point.y) - 180.80379989455392) < 1e-9)
    #expect(abs(Double(result.seats[206].point.x) - 377.86276845084865) < 1e-9)
    #expect(abs(Double(result.seats[206].point.y) - 181.0117527948858) < 1e-9)
  }

  /// The 2026 assembly's governorate sizes, with ties, in an order where the
  /// first member of a group does not follow the group's size.
  @Test
  func fourteenGroupsSitAsTheWebsiteSeatsThem() {
    let result = layout([
      ("g0", 17),
      ("g1", 47),
      ("g2", 18),
      ("g3", 17),
      ("g4", 17),
      ("g5", 16),
      ("g6", 16),
      ("g7", 15),
      ("g8", 11),
      ("g9", 10),
      ("g10", 9),
      ("g11", 7),
      ("g12", 5),
      ("g13", 2)
    ])
    #expect(result.order == "g1:47,g2:18,g0:17,g3:17,g4:17,g5:16,g6:16,g7:15,g8:11,g9:10,g10:9,g11:7,g12:5,g13:2")
    #expect(result.rings == [
      "g11x1 g10x1 g9x1 g8x1 g7x1 g6x1 g5x1 g4x2 g3x2 g0x2 g2x2 g1x4",
      "g11x1 g10x1 g9x1 g8x1 g7x2 g6x2 g5x2 g4x2 g3x2 g0x2 g2x2 g1x5",
      "g12x1 g11x1 g10x1 g9x1 g8x2 g7x2 g6x2 g5x2 g4x2 g3x2 g0x2 g2x2 g1x6",
      "g12x1 g11x1 g10x1 g9x1 g8x2 g7x2 g6x2 g5x2 g4x2 g3x3 g0x3 g2x3 g1x7",
      "g12x1 g11x1 g10x1 g9x2 g8x2 g7x2 g6x2 g5x3 g4x3 g3x3 g0x3 g2x3 g1x7",
      "g12x1 g11x1 g10x1 g9x2 g8x2 g7x3 g6x3 g5x3 g4x3 g3x3 g0x3 g2x3 g1x8",
      "g13x2 g12x1 g11x1 g10x3 g9x2 g8x1 g7x3 g6x4 g5x3 g4x3 g3x2 g0x2 g2x3 g1x10"
    ].joined(separator: " | "))
    #expect(Set(result.seats.map(\.id)).count == 207)
  }

  @Test
  func smallAssembliesFillTheInnerRingsFirst() {
    #expect(layout([("c", 2), ("a", 5), ("b", 3)]).rings == "ax1 | ax1 | ax1 | ax1 | bx1 ax1 | bx2 | cx2")
    #expect(layout([("x", 3), ("y", 3), ("z", 3), ("w", 1)]).rings == "xx1 | xx1 | xx1 | yx1 | yx2 | wx1 zx1 | zx2")
    let single = layout([("solo", 1)])
    #expect(single.rings == "solox1")
    #expect(single.seats.count == 1)
    #expect(single.seats.allSatisfy { abs(Double($0.point.x) - 200) < 1e-9 && abs(Double($0.point.y) - 100.85714285714286) < 1e-9 })
    #expect(layout([]).seats.isEmpty)
  }

  /// The CV import pairs a CV with a member by the folded full name.
  @Test
  func aCVNamesAMemberOnlyByTheWholeFoldedName() {
    #expect(HouseRoster.sameName("أحمد حسين  الشرع", "احمد حسين الشرع"))
    #expect(HouseRoster.sameName("عبد الحميد عكيل", "عبدالحميد عكيل"))
    #expect(HouseRoster.sameName("م. خالد", "م خالد"))
    #expect(!HouseRoster.sameName("أحمد الشرع", "أحمد حسين الشرع"))
    #expect(!HouseRoster.sameName("", ""))
  }
}
