import Foundation

/// The four historical lists of the transitional assembly's election
/// (`Pages/House/HouseClient.tsx`).
enum HouseArchiveMode: String, CaseIterable, Codable, Sendable {
  case voters, candidates, winners, presidential

  var title: String {
    switch self {
    case .voters: "الهيئات الناخبة"
    case .candidates: "المرشحون"
    case .winners: "الفائزون"
    case .presidential: "الثلث الرئاسي"
    }
  }

  var summary: String {
    switch self {
    case .voters: "أعضاء الهيئات الناخبة للمجلس التشريعي، يمكن التصفية والبحث وعرض إحصاءات"
    case .candidates: "المرشحون لانتخابات المجلس التشريعي، يمكن التصفية والبحث"
    case .winners: "الفائزون في انتخابات المجلس التشريعي"
    case .presidential: "الثلث الرئاسي: الأعضاء المعينون في المجلس التشريعي، يمكن التصفية والبحث وعرض إحصاءات"
    }
  }

  /// The lists that show the totals and the charts.
  var hasStatistics: Bool {
    self != .candidates
  }
}

/// One line of a sheet, with the fields the website derives from it.
struct HouseArchiveRow: Codable, Equatable, Identifiable, Sendable {
  /// The record's place among the sheet's records.
  let id: Int
  /// The sheet's columns by header, plus `Age` as the website computes it.
  var cells: [String: String]
  /// The normalised name and place, which the search reads.
  var search: String
  /// ذكر, أنثى or empty.
  var sex: String
  var ageGroup: String
  var appeal: String

  var name: String {
    HouseArchive.first(cells, "Name", "الاسم", "name")
  }

  var isAppealed: Bool {
    appeal == "مطعون"
  }

  var isWinner: Bool {
    HouseArchive.first(cells, "النتيجة", "Result").trimmingCharacters(in: HouseArchive.blank) == "فائز"
  }

  var district: String {
    (cells[HouseArchive.districtColumn] ?? "").trimmingCharacters(in: HouseArchive.blank)
  }
}

struct HouseArchiveTable: Codable, Equatable, Sendable {
  var headers: [String] = []
  var rows: [HouseArchiveRow] = []
}

/// A governorate's tab of the voters' sheet.
struct HouseArchiveProvince: Hashable, Sendable {
  let key: String
  let gid: String
  let label: String
}

/// The website's rules for the historical lists (`data.ts`, `HouseClient.tsx`).
enum HouseArchive {
  static let sheetID = "1bZKrmEUiFHdeID8pXHkT8XBaZ--oo6g2mGNcVvZMCgc"
  static let districtColumn = "Electoral District (الدائرة الانتخابية)"
  static let defaultProvince = "damascus"

  /// The tabs in the website's order (`types.ts`). The website labels the
  /// rural Damascus tab with its key, `rif-damascus`, because no spelling in
  /// the governorates table matches it. The app shows the governorate's name.
  static let provinces = [
    HouseArchiveProvince(key: "all", gid: "125118455", label: "الكل"),
    HouseArchiveProvince(key: "qunaitra", gid: "522040139", label: "القنيطرة"),
    HouseArchiveProvince(key: "idlib", gid: "0", label: "إدلب"),
    HouseArchiveProvince(key: "hama", gid: "694979899", label: "حماة"),
    HouseArchiveProvince(key: "damascus", gid: "1923715976", label: "دمشق"),
    HouseArchiveProvince(key: "rif-damascus", gid: "1677791143", label: "ريف دمشق"),
    HouseArchiveProvince(key: "daraa", gid: "1028853845", label: "درعا"),
    HouseArchiveProvince(key: "latakia", gid: "638432279", label: "اللاذقية"),
    HouseArchiveProvince(key: "tartus", gid: "1926010966", label: "طرطوس"),
    HouseArchiveProvince(key: "homs", gid: "252895295", label: "حمص"),
    HouseArchiveProvince(key: "aleppo", gid: "1121899715", label: "حلب"),
    HouseArchiveProvince(key: "deir-ez-zor", gid: "1166128088", label: "دير الزور"),
    HouseArchiveProvince(key: "raqqa", gid: "137630647", label: "الرقة"),
    HouseArchiveProvince(key: "hasakah", gid: "2031427715", label: "الحسكة")
  ]

  static let ageGroups = [
    HouseOption(value: "lt30", label: "أقل من 30"),
    HouseOption(value: "30s", label: "30-39"),
    HouseOption(value: "40s", label: "40-49"),
    HouseOption(value: "50s", label: "50-59"),
    HouseOption(value: "60p", label: "+60")
  ]

  /// JavaScript's `trim()`, which also drops a byte order mark.
  static let blank = CharacterSet.whitespacesAndNewlines.union(CharacterSet(charactersIn: "\u{FEFF}"))

  /// The CSV export of the list's tab.
  static func url(_ mode: HouseArchiveMode, province: String) -> URL? {
    let gid = switch mode {
    case .winners: "385944900"
    case .candidates: "109132918"
    case .presidential: "1851445664"
    case .voters: (provinces.first { $0.key == province } ?? provinces[4]).gid
    }
    return URL(string: "https://docs.google.com/spreadsheets/d/\(sheetID)/export?format=csv&gid=\(gid)")
  }

  // MARK: Reading a sheet

  /// `parseCSVToObjects` and the checks of `fetchHouseData`: one record per
  /// line. An HTML page, or a sheet without a name column, reads as empty.
  static func parse(_ text: String, year: Int) -> HouseArchiveTable {
    guard !text.contains("<!DOCTYPE html>") else { return HouseArchiveTable() }
    let lines = text.replacingOccurrences(of: "\r\n", with: "\n").components(separatedBy: "\n")
      .filter { !$0.trimmingCharacters(in: blank).isEmpty }
    guard lines.count >= 2 else { return HouseArchiveTable() }
    let headers = fields(lines[0])

    var rows: [HouseArchiveRow] = []
    for line in lines.dropFirst() {
      let values = fields(line)
      guard values.count >= 2 else { continue }
      var cells: [String: String] = [:]
      for (index, header) in headers.enumerated() {
        cells[header] = index < values.count ? values[index] : ""
      }
      let appealKey = ["حالة الطعن", "AppealStatus"].first { cells[$0]?.isEmpty == false } ?? ""
      let name = normalize(first(cells, "Name", "الاسم"))
      let place = normalize(first(cells, "Place", "المكان"))
      guard !name.isEmpty || !place.isEmpty else { continue }
      let age = age(cells, year: year)
      cells["Age"] = age == age.rounded() && abs(age) < 1e15 ? String(Int(age)) : String(age)
      rows.append(HouseArchiveRow(
        id: rows.count,
        cells: cells,
        search: "\(name) \(place)",
        sex: sex(first(cells, "Sex", "الجنس")),
        ageGroup: ageGroup(age),
        appeal: (cells[appealKey] ?? "").trimmingCharacters(in: blank)
      ))
    }

    var seen = Set<String>()
    let columns = (headers + ["Age"]).filter { seen.insert($0).inserted }
    guard !rows.isEmpty, columns.contains(where: { ["Name", "الاسم", "name"].contains($0.trimmingCharacters(in: blank)) }) else {
      return HouseArchiveTable()
    }
    return HouseArchiveTable(headers: columns, rows: rows)
  }

  /// `parseCSVRow`: quoted fields may hold commas and doubled quotes.
  static func fields(_ line: String) -> [String] {
    var result: [String] = []
    var current = String.UnicodeScalarView()
    var quoted = false
    let scalars = Array(line.unicodeScalars)
    var index = 0
    while index < scalars.count {
      let scalar = scalars[index]
      if scalar == "\"" {
        if quoted, index + 1 < scalars.count, scalars[index + 1] == "\"" {
          current.append("\"")
          index += 1
        } else {
          quoted.toggle()
        }
      } else if scalar == ",", !quoted {
        result.append(String(current).trimmingCharacters(in: blank))
        current = String.UnicodeScalarView()
      } else {
        current.append(scalar)
      }
      index += 1
    }
    result.append(String(current).trimmingCharacters(in: blank))
    return result
  }

  /// The first of `keys` with a value: JavaScript's `row[a] || row[b]`.
  static func first(_ cells: [String: String], _ keys: String...) -> String {
    keys.lazy.compactMap { cells[$0].filled }.first ?? ""
  }

  /// `normalizeString`: no harakat or tatweel, one alef, ه for ة, ي for ى.
  static func normalize(_ text: String) -> String {
    var result = String.UnicodeScalarView()
    for scalar in text.unicodeScalars {
      switch scalar.value {
      case 0x064B...0x0652, 0x0670, 0x0640: continue
      case 0x0623, 0x0625, 0x0622: result.append("ا")
      case 0x0629: result.append("ه")
      case 0x0649: result.append("ي")
      default: result.append(scalar)
      }
    }
    return String(result).lowercased().trimmingCharacters(in: blank)
  }

  /// `normalizeSex`.
  static func sex(_ text: String) -> String {
    switch normalize(text) {
    case "ذكر": "ذكر"
    case "انثي": "أنثى"
    default: ""
    }
  }

  /// `computeAge`: the sheet's age, else this year less the birth year.
  static func age(_ cells: [String: String], year: Int) -> Double {
    var age = number(first(cells, "Age", "العمر", "السن"))
    if age == 0 || age < 0 || age > 120 {
      let born = number(first(cells, "BirthYear", "سنة الميلاد", "سنة_الميلاد"))
      if born > 1900, born < 2100 {
        age = max(0, min(120, Double(year) - born.rounded()))
      }
    }
    return age
  }

  /// `parseNumeric`: the first number in the text, a comma read as a point.
  static func number(_ text: String) -> Double {
    guard let match = text.firstMatch(of: /-?[0-9]+(?:[.,][0-9]+)?/) else { return 0 }
    return Double(match.output.replacingOccurrences(of: ",", with: ".")) ?? 0
  }

  /// `ageToGroup`: an unknown age (0) counts as under 30, as on the website.
  static func ageGroup(_ age: Double) -> String {
    switch age {
    case ..<30: "lt30"
    case ..<40: "30s"
    case ..<50: "40s"
    case ..<60: "50s"
    default: "60p"
    }
  }

  // MARK: Filters

  struct Filters: Equatable, Sendable {
    var sex: String?
    var age: String?
    var appeal: String?
    var result: String?
    var district: String?
  }

  /// `useDirectory` with the page's facets: the search reads the name and the
  /// place, and a filter of another list's kind matches nothing.
  static func matching(_ rows: [HouseArchiveRow], mode: HouseArchiveMode, query: String, filters: Filters) -> [HouseArchiveRow] {
    rows.filter { row in
      guard row.search.matches(query) else { return false }
      if let sex = filters.sex, sex != row.sex {
        return false
      }
      if let age = filters.age, age != row.ageGroup {
        return false
      }
      if let appeal = filters.appeal, mode != .voters || appeal != (row.isAppealed ? "appealed" : "notAppealed") {
        return false
      }
      if let result = filters.result, mode != .candidates || result != (row.isWinner ? "winner" : "notWinner") {
        return false
      }
      if let district = filters.district, mode != .winners || district != row.district {
        return false
      }
      return true
    }
  }

  /// `compareRows`: rows without the value last, numbers for years and ages,
  /// Arabic order for the rest.
  static func sorted(_ rows: [HouseArchiveRow], by column: String, ascending: Bool) -> [HouseArchiveRow] {
    let numeric = column.contains("Year") || column.contains("Age") || column == "سنة الميلاد"
    let arabic = Locale(identifier: "ar")
    func digits(_ text: String) -> Double {
      Double(text.filter { ("0"..."9").contains($0) }) ?? 0
    }
    return rows.sorted { lhs, rhs in
      let left = lhs.cells[column] ?? ""
      let right = rhs.cells[column] ?? ""
      if left.isEmpty || right.isEmpty {
        return !left.isEmpty && right.isEmpty
      }
      let order: ComparisonResult = numeric
        ? (digits(left) == digits(right) ? .orderedSame : digits(left) < digits(right) ? .orderedAscending : .orderedDescending)
        : left.compare(right, locale: arabic)
      return order == (ascending ? .orderedAscending : .orderedDescending)
    }
  }

  // MARK: What the page shows

  struct Stats: Equatable {
    let total: Int
    let male: Int
    let female: Int
    let appealed: Int
    /// In the order of `ageGroups`.
    let ages: [Int]
  }

  static func stats(_ rows: [HouseArchiveRow]) -> Stats {
    Stats(
      total: rows.count,
      male: rows.count(where: { $0.sex == "ذكر" }),
      female: rows.count(where: { $0.sex == "أنثى" }),
      appealed: rows.count(where: \.isAppealed),
      ages: ageGroups.map { group in rows.count(where: { $0.ageGroup == group.value }) }
    )
  }

  /// `displayColumns`: the sheet's columns that hold a value in a shown row.
  static func columns(_ table: HouseArchiveTable, shown rows: [HouseArchiveRow]) -> [String] {
    table.headers.filter { header in
      !["أسماء جديدة", "الفائزين"].contains(header)
        && rows.contains { !($0.cells[header] ?? "").trimmingCharacters(in: blank).isEmpty }
    }
  }

  /// `newNames`: the voters added in the final lists, from the shown rows.
  static func newNames(_ table: HouseArchiveTable, shown rows: [HouseArchiveRow], mode: HouseArchiveMode) -> [String] {
    guard mode == .voters, let column = table.headers.first(where: { $0.contains("أسماء جديدة") }) else { return [] }
    return rows.flatMap { row in
      (row.cells[column] ?? "").split { $0 == "," || $0 == "،" }
        .map { $0.trimmingCharacters(in: blank) }
        .filter { !$0.isEmpty }
    }
  }

  /// The winners' districts, from every row of the sheet.
  static func districts(_ rows: [HouseArchiveRow]) -> [String] {
    Set(rows.compactMap { $0.cells[districtColumn].filled }).sorted()
  }
}
