import Foundation

/// The pound redenomination as the web bundles it (`resources/data/currency.json`),
/// exported by scripts/generate.sh to `Resources/currency.json`.
struct CurrencyData: Decodable, Sendable {
  struct Source: Decodable, Sendable {
    let labelAr: String
    let url: String
  }

  struct Meta: Decodable, Sendable {
    let titleAr: String
    let asOf: String
    let sources: [Source]
  }

  struct Ratio: Decodable, Sendable {
    let oldPerNew: Int
    let summaryAr: String
    let sourceUrl: String
  }

  struct LegalStatus: Decodable, Sendable {
    let headlineAr: String
    let summaryAr: String
    let sourceUrl: String
  }

  struct Picture: Decodable, Sendable {
    let path: String
    let width: Int
    let height: Int
    let alt: String
    let creditAr: String?
  }

  struct Note: Decodable, Identifiable, Sendable {
    let value: Int
    let typeAr: String
    let nameAr: String
    let colorAr: String
    let motifsAr: String
    let backAr: String?
    /// New notes: what they replace in old pounds.
    let oldEquivalent: Int?
    /// Old notes: what they're worth in new pounds, and their withdrawal.
    let newEquivalent: Double?
    let statusAr: String?
    let withdrawalPhaseAr: String?
    let frontImage: Picture?
    let backImage: Picture?
    let sourceUrl: String

    var id: Int {
      value
    }
  }

  struct TimelineEntry: Decodable, Sendable {
    let date: String
    let dateLabelAr: String
    let titleAr: String
    let detailAr: String
    let sourceUrl: String
    let sourceLabelAr: String
  }

  struct Exchange: Decodable, Sendable {
    let titleAr: String
    let portalUrl: String
    let portalLabelAr: String
    let windowYears: Int
    let feesAr: String
    let summaryAr: String
    let rulesAr: [String]
    let sourceUrl: String
  }

  struct Question: Decodable, Identifiable, Sendable {
    let id: String
    let questionAr: String
    let answerAr: String
    let sourceUrl: String?
  }

  let meta: Meta
  let ratio: Ratio
  let legalStatus: LegalStatus
  let denominationsNoteAr: String
  let commonAmountsOld: [Int]
  let newDenominations: [Note]
  let oldDenominations: [Note]
  let timeline: [TimelineEntry]
  let exchangeInfo: Exchange
  let faq: [Question]

  static let shared: CurrencyData = Bundled.load("currency")

  /// The new notes in circulation, smallest first.
  var noteValues: [Int] {
    newDenominations.map(\.value).sorted()
  }

  func newNote(_ value: Int) -> Note? {
    newDenominations.first { $0.value == value }
  }
}

// MARK: - Converting

/// The web's converter (`Domain/currency/converter.ts`): the same parsing,
/// rounding and fewest-notes breakdown, so both give the same answers.
enum PoundConverter {
  enum Direction: Hashable, Sendable {
    case oldToNew
    case newToOld
  }

  /// A typed amount, with a dot or a comma for either job, as people type
  /// both: `10.000` is ten thousand and `1,5` is one and a half. Nil for
  /// anything that could only be guessed.
  static func parse(_ raw: String) -> Double? {
    var text = ""
    for scalar in raw.unicodeScalars {
      switch scalar.value {
      case 0x0660...0x0669: text.unicodeScalars.append(Unicode.Scalar(scalar.value - 0x0660 + 48)!)
      case 0x06F0...0x06F9: text.unicodeScalars.append(Unicode.Scalar(scalar.value - 0x06F0 + 48)!)
      case 0x060C: text.append(",")
      case 0x20, 0xA0, 0x2009, 0x066C, 0x5F: continue
      default:
        if !CharacterSet.whitespacesAndNewlines.contains(scalar) {
          text.unicodeScalars.append(scalar)
        }
      }
    }
    // A separator just typed, with its digits still to come.
    if text.count > 1, let last = text.last, separators.contains(last) {
      text.removeLast()
    }
    guard let number = plainNumber(text[...]), let value = Double(number), value <= 9_007_199_254_740_991 else {
      return nil
    }
    return value
  }

  /// `value` written so that `parse` reads it back: `12.345` alone would mean
  /// twelve thousand.
  static func typed(_ value: Double) -> String {
    let text = format(value, fraction: 6).replacingOccurrences(of: ",", with: "")
    let parts = text.split(separator: ".")
    return parts.count == 2 && parts[1].count == 3 ? text + "0" : text
  }

  /// `.`, `,` and the Arabic decimal point.
  private static let separators = ".,\u{066B}"

  /// `text` with nothing but its decimal point: `1000.5` for `1.000,5`.
  private static func plainNumber(_ text: Substring) -> String? {
    if let whole = wholeNumber(text) {
      return whole
    }
    // Not a whole number: the last separator is the decimal point (a comma
    // takes one or two digits, for piastres).
    guard let index = text.lastIndex(where: { separators.contains($0) }) else {
      return nil
    }
    let mark = text[index]
    let decimals = text[text.index(after: index)...]
    guard isDigits(decimals), mark != "," || decimals.count <= 2 else {
      return nil
    }
    // `1.00.000`: one separator cannot both group and mark the decimals.
    guard !text[..<index].contains(mark), let integer = wholeNumber(text[..<index]) else {
      return nil
    }
    return "\(integer).\(decimals)"
  }

  /// A lone separator before three digits groups thousands, except after a
  /// leading zero: `10.000` is ten thousand, `0.500` is half.
  private static func wholeNumber(_ text: Substring) -> String? {
    if isDigits(text) {
      return String(text)
    }
    guard !text.hasPrefix("0"), let mark = text.first(where: { $0 == "." || $0 == "," }) else {
      return nil
    }
    let groups = text.split(separator: mark, omittingEmptySubsequences: false)
    guard groups.allSatisfy({ isDigits($0) }), groups[0].count <= 3, groups.dropFirst().allSatisfy({ $0.count == 3 }) else {
      return nil
    }
    return groups.joined()
  }

  private static func isDigits(_ text: Substring) -> Bool {
    !text.isEmpty && text.allSatisfy { $0.isASCII && $0.isNumber }
  }

  static func convert(_ amount: Double, _ direction: Direction, ratio: Int) -> Double {
    guard amount.isFinite, amount > 0 else { return 0 }
    switch direction {
    case .oldToNew: return round(amount / Double(ratio), places: 6)
    case .newToOld: return round(amount * Double(ratio), places: 4)
    }
  }

  private static func round(_ value: Double, places: Int) -> Double {
    guard value.isFinite else { return 0 }
    let factor = pow(10, Double(places))
    let sign: Double = value < 0 ? -1 : value > 0 ? 1 : 0
    let rounded = (((value + sign * 1e-12) * factor).rounded()) / factor
    return rounded == 0 ? 0 : rounded
  }

  struct Breakdown: Equatable, Sendable {
    struct Row: Equatable, Sendable {
      let note: Int
      let count: Int
    }

    let target: Double
    let payable: Double
    let remainder: Double
    let rows: [Row]

    var totalNotes: Int {
      rows.map(\.count).reduce(0, +)
    }

    var isExact: Bool {
      remainder == 0
    }
  }

  /// The fewest notes that pay `amount` new pounds, or the most of it that
  /// can be paid (no note smaller than 10) with what's left over. Minimum
  /// coin change, so 30 is 10 + 10 + 10 rather than 25 and 5 unpaid.
  static func breakdown(_ amount: Double, notes: [Int]) -> Breakdown {
    guard amount.isFinite, amount > 0 else {
      return Breakdown(target: max(amount, 0), payable: 0, remainder: 0, rows: [])
    }
    let ascending = Array(Set(notes.filter { $0 > 0 })).sorted()
    guard let largest = ascending.last else {
      return Breakdown(target: amount, payable: 0, remainder: round(amount, places: 6), rows: [])
    }
    let unit = ascending.reduce(ascending[0]) { gcd($0, $1) }
    let steps = ascending.map { $0 / unit }
    let maxStep = steps[steps.count - 1]
    let payableUnits = Int((amount / Double(unit) + 1e-11).rounded(.down))
    guard payableUnits > 0 else {
      return Breakdown(target: amount, payable: 0, remainder: round(amount, places: 6), rows: [])
    }

    // Large amounts: peel off largest notes so the table stays small, leaving
    // a tail where breaking one large note can still be the better answer.
    let cap = max(maxStep * 2, 200)
    var extraLargest = 0
    var tail = payableUnits
    if payableUnits > cap {
      extraLargest = (payableUnits - cap) / maxStep + 1
      tail = payableUnits - extraLargest * maxStep
    }

    let unreachable = Int.max / 2
    var best = [Int](repeating: unreachable, count: tail + 1)
    var choice = [Int](repeating: -1, count: tail + 1)
    best[0] = 0
    // Larger notes first, so ties prefer them.
    for index in steps.indices.reversed() {
      let step = steps[index]
      guard step <= tail else { continue }
      for units in step...tail where best[units - step] + 1 < best[units] {
        best[units] = best[units - step] + 1
        choice[units] = index
      }
    }
    var reached = tail
    while reached > 0, best[reached] >= unreachable {
      reached -= 1
    }

    var counts: [Int: Int] = [:]
    if extraLargest > 0 {
      counts[largest] = extraLargest
    }
    var cursor = reached
    while cursor > 0, choice[cursor] != -1 {
      let index = choice[cursor]
      counts[ascending[index], default: 0] += 1
      cursor -= steps[index]
    }

    let payable = Double(reached * unit + extraLargest * largest)
    let rows = ascending.reversed().compactMap { note in counts[note].map { Breakdown.Row(note: note, count: $0) } }
    return Breakdown(target: amount, payable: payable, remainder: round(amount - payable, places: 6), rows: rows)
  }

  private static func gcd(_ a: Int, _ b: Int) -> Int {
    var x = abs(a)
    var y = abs(b)
    while y != 0 {
      (x, y) = (y, x % y)
    }
    return max(x, 1)
  }

  private static let western = Locale(identifier: "en_US")

  /// `10,000.5`, Western digits, up to `fraction` decimals.
  static func format(_ value: Double, fraction: Int = 4) -> String {
    value.formatted(.number.precision(.fractionLength(0...fraction)).locale(western))
  }
}
