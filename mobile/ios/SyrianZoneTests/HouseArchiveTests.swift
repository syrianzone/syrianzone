@testable import SyrianZone
import Foundation
import Testing

/// The website's rules for the historical lists (`data.ts`, `HouseClient.tsx`).
/// The expected values are what the website's own functions return under
/// Node for the same sheet, in 2026.
struct HouseArchiveTests {
  /// A byte order mark, CRLF and LF lines, a quoted name with a comma,
  /// doubled quotes outside quotes, a blank line, a line of one field, a line
  /// without a name or a place, an impossible birth year, Arabic-Indic digits
  /// and a birth year with a fraction.
  private static let voters = "\u{FEFF}Name,BirthYear,Age 2025,Sex,Place,الدائرة الانتخابية,حالة الطعن,أسماء جديدة\r\n"
    + "\"أَحمد, الأول\",1980,,ذكر,دمشق,دمشق,مطعون,\"سامي، رامي\"\r\n"
    + "آلاء رشدي قلم,1990,36,انثى,حلب,حلب,سليم,\n"
    + "بشرى \"\"الصغيرة\"\",,,انثي,,حمص,سليم,ليلى,,\n"
    + "   \n"
    + "وحيد\n"
    + ",2000,,ذكر,,,,\n"
    + "مجهول,1850,150,غير معروف,طرطوس,طرطوس,,\n"
    + "رقم عربي,١٩٨٠,٤٥, ذكر ,درعا,درعا,مطعون,\n"
    + "كسري,1979.6,,أُنثى,إدلب,إدلب,سليم,\n"

  private let table = HouseArchive.parse(Self.voters, year: 2026)

  @Test
  func aSheetReadsAsTheWebsiteReadsIt() {
    #expect(table.headers == ["Name", "BirthYear", "Age 2025", "Sex", "Place", "الدائرة الانتخابية", "حالة الطعن", "أسماء جديدة", "Age"])
    #expect(table.rows.map(\.name) == ["أَحمد, الأول", "آلاء رشدي قلم", "بشرى الصغيرة", "مجهول", "رقم عربي", "كسري"])
    #expect(table.rows.map(\.search) == ["احمد, الاول دمشق", "الاء رشدي قلم حلب", "بشري الصغيره ", "مجهول طرطوس", "رقم عربي درعا", "كسري ادلب"])
    #expect(table.rows.map(\.sex) == ["ذكر", "أنثى", "أنثى", "", "ذكر", "أنثى"])
    #expect(table.rows.map { $0.cells["Age"] } == ["46", "36", "0", "0", "0", "46"])
    #expect(table.rows.map(\.ageGroup) == ["40s", "30s", "lt30", "lt30", "lt30", "40s"])
    #expect(table.rows.map(\.appeal) == ["مطعون", "سليم", "سليم", "", "مطعون", "سليم"])
    #expect(table.rows.map(\.id) == Array(0..<6))
  }

  @Test
  func arabicHeadersCarryTheAgeAndTheResult() {
    let table = HouseArchive.parse("الاسم,العمر,الجنس,المكان,النتيجة\nسعاد,44,أنثى,حماة,فائز\nخالد,,ذكر,حمص, فائز \nنور,0,,,خاسر/انسحب\n", year: 2026)
    #expect(table.headers == ["الاسم", "العمر", "الجنس", "المكان", "النتيجة", "Age"])
    #expect(table.rows.map(\.name) == ["سعاد", "خالد", "نور"])
    #expect(table.rows.map { $0.cells["Age"] } == ["44", "0", "0"])
    #expect(table.rows.map(\.ageGroup) == ["40s", "lt30", "lt30"])
    #expect(table.rows.map(\.search) == ["سعاد حماه", "خالد حمص", "نور "])
    #expect(table.rows.map(\.isWinner) == [true, true, false])
  }

  @Test
  func aPageOrASheetWithoutNamesReadsAsEmpty() {
    #expect(HouseArchive.parse("<!DOCTYPE html><html><body>خطأ</body></html>", year: 2026).rows.isEmpty)
    #expect(HouseArchive.parse("Organisation,City\nfoo,bar\n", year: 2026).rows.isEmpty)
    #expect(HouseArchive.parse("Name,Place\n", year: 2026).rows.isEmpty)
  }

  @Test
  func theSearchAndTheFiltersOfEachList() {
    func names(_ mode: HouseArchiveMode = .voters, _ query: String = "", _ filters: HouseArchive.Filters = .init()) -> [String] {
      HouseArchive.matching(table.rows, mode: mode, query: query, filters: filters).map(\.name)
    }
    #expect(names(.voters, "أحمد") == ["أَحمد, الأول"])
    #expect(names(.voters, "حلب") == ["آلاء رشدي قلم"])
    #expect(names(.voters, "", .init(sex: "أنثى")) == ["آلاء رشدي قلم", "بشرى الصغيرة", "كسري"])
    #expect(names(.voters, "", .init(age: "40s")) == ["أَحمد, الأول", "كسري"])
    #expect(names(.voters, "", .init(appeal: "appealed")) == ["أَحمد, الأول", "رقم عربي"])
    #expect(names(.voters, "", .init(appeal: "notAppealed")).count == 4)
    // A filter the list does not have matches nothing, as on the website.
    #expect(names(.candidates, "", .init(appeal: "appealed")).isEmpty)
  }

  @Test
  func theTotalsTheColumnsAndTheNewNamesFollowTheShownRows() {
    let stats = HouseArchive.stats(table.rows)
    #expect(stats == HouseArchive.Stats(total: 6, male: 2, female: 3, appealed: 2, ages: [3, 1, 2, 0, 0]))
    #expect(HouseArchive.columns(table, shown: table.rows) == ["Name", "BirthYear", "Age 2025", "Sex", "Place", "الدائرة الانتخابية", "حالة الطعن", "Age"])
    let unknown = table.rows.filter { $0.name == "مجهول" }
    #expect(HouseArchive.columns(table, shown: unknown) == ["Name", "BirthYear", "Age 2025", "Sex", "Place", "الدائرة الانتخابية", "Age"])
    #expect(HouseArchive.newNames(table, shown: table.rows, mode: .voters) == ["سامي", "رامي", "ليلى"])
    #expect(HouseArchive.newNames(table, shown: table.rows, mode: .winners).isEmpty)
  }

  @Test
  func rowsSortAsTheWebsiteSortsThem() {
    func names(_ column: String, _ ascending: Bool = true) -> String {
      HouseArchive.sorted(table.rows, by: column, ascending: ascending).map(\.name).joined(separator: " / ")
    }
    #expect(names("BirthYear") == "رقم عربي / مجهول / أَحمد, الأول / آلاء رشدي قلم / كسري / بشرى الصغيرة")
    #expect(names("BirthYear", false) == "كسري / آلاء رشدي قلم / أَحمد, الأول / مجهول / رقم عربي / بشرى الصغيرة")
    #expect(names("Age 2025") == "رقم عربي / آلاء رشدي قلم / مجهول / أَحمد, الأول / بشرى الصغيرة / كسري")
    #expect(names("Place") == "كسري / آلاء رشدي قلم / رقم عربي / أَحمد, الأول / مجهول / بشرى الصغيرة")
  }

  @Test
  func theWinnersDistrictsComeFromEveryRow() {
    let winners = HouseArchive.parse(
      "Name,Place,Electoral District (الدائرة الانتخابية)\nأ,حلب,جبل سمعان\nب,حلب,منبج\nج,حلب,جبل سمعان\nد,حلب,\nه,حلب,الباب\n",
      year: 2026
    )
    #expect(HouseArchive.districts(winners.rows) == ["الباب", "جبل سمعان", "منبج"])
    #expect(HouseArchive.matching(winners.rows, mode: .winners, query: "", filters: .init(district: "منبج")).map(\.name) == ["ب"])
  }

  @Test
  func eachListReadsItsOwnTab() {
    func gid(_ mode: HouseArchiveMode, _ province: String = "damascus") -> String? {
      HouseArchive.url(mode, province: province).flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "gid" }?.value }
    }
    #expect(gid(.voters) == "1923715976")
    #expect(gid(.voters, "rif-damascus") == "1677791143")
    #expect(gid(.voters, "nowhere") == "1923715976")
    #expect(gid(.candidates) == "109132918")
    #expect(gid(.winners) == "385944900")
    #expect(gid(.presidential) == "1851445664")
  }
}
