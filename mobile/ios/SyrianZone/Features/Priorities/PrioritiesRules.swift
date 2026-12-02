import Foundation

/// A person's plan: points per file and the chosen sub-files, in the order
/// they were chosen. The device keeps it in `priorities-plan.json`, so a
/// change to its stored shape must keep the old file readable.
struct PrioritiesPlan: Codable, Equatable, Sendable {
  var points: [String: Int] = [:]
  var subFiles: [String] = []

  var total: Int {
    points.values.reduce(0, +)
  }

  func points(_ topic: String) -> Int {
    points[topic] ?? 0
  }

  /// The items, most points first. A tie keeps the content's order, as the
  /// website's stable sort does, so the persona and the top three match it.
  func ranked<Item>(_ items: [Item], by id: (Item) -> String) -> [Item] {
    items.enumerated().sorted { lhs, rhs in
      let (left, right) = (points(id(lhs.element)), points(id(rhs.element)))
      return left == right ? lhs.offset < rhs.offset : left > right
    }.map(\.element)
  }

  /// The file a finished plan gives the most points. Nil until the whole
  /// budget is spent.
  func persona<Item>(_ items: [Item], budget: Int, by id: (Item) -> String) -> Item? {
    total >= budget ? ranked(items, by: id).first : nil
  }

  /// The website's share payload (`Pages/Priorities/shareState.ts`): base64
  /// of `id:points,…|subId,…` in UTF-8, each topic in the content's order.
  func shareState(order: [String]) -> String {
    let pointsPart = order.map { "\($0):\(points($0))" }.joined(separator: ",")
    return Data("\(pointsPart)|\(subFiles.joined(separator: ","))".utf8).base64EncodedString()
  }

  /// The website's link to the plan. `URLSearchParams` percent-encodes each
  /// `+`, `/` and `=` of the base64, so the app does too.
  func shareURL(order: [String]) -> URL {
    let state = shareState(order: order).addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? ""
    return URL(string: "https://syrian.zone/priorities?state=\(state)")!
  }
}

/// What a share payload can name: the content's ids and its limits
/// (`KnownPriorities` in shareState.ts).
struct PrioritiesKnown: Equatable, Sendable {
  let topics: [String]
  let subFiles: [String]
  let budget: Int
  let maxSubFiles: Int
}

extension PrioritiesPlan {
  /// Reads a share payload as `decodeShareState` does: known ids only, points
  /// clamped so that their running total stays in the budget, sub-files
  /// de-duplicated and capped. Nil when the payload is not base64 of UTF-8.
  init?(shareState raw: String, known: PrioritiesKnown) {
    // Old links put raw base64 in the query, so a `+` can arrive as a space.
    // `atob` then skips other ASCII whitespace and reads unpadded base64.
    var base64 = raw.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: " ", with: "+")
    base64.unicodeScalars.removeAll { "\t\n\r\u{0C}".unicodeScalars.contains($0) }
    if base64.count.isMultiple(of: 4) {
      base64 = String(base64.dropLast(base64.hasSuffix("==") ? 2 : base64.hasSuffix("=") ? 1 : 0))
    }
    guard base64.count % 4 != 1, base64.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "+" || $0 == "/") }) else { return nil }
    base64 += String(repeating: "=", count: (4 - base64.count % 4) % 4)
    guard let bytes = Data(base64Encoded: base64), let text = String(data: bytes, encoding: .utf8) else { return nil }

    let parts = text.split(separator: "|", omittingEmptySubsequences: false)
    let topics = Set(known.topics)
    var points: [String: Int] = [:]
    var total = 0
    for item in parts[0].split(separator: ",") {
      let pair = item.split(separator: ":", omittingEmptySubsequences: false)
      let id = String(pair[0])
      guard topics.contains(id), points[id] == nil, pair.count > 1, let value = Self.parseInt(pair[1]) else { continue }
      let clamped = min(max(value, 0), known.budget - total)
      points[id] = clamped
      total += clamped
    }
    var chosen: [String] = []
    for id in (parts.count > 1 ? parts[1] : "").split(separator: ",").map(String.init) where known.subFiles.contains(id) && !chosen.contains(id) {
      chosen.append(id)
    }
    self.init(points: points, subFiles: Array(chosen.prefix(known.maxSubFiles)))
  }

  /// `Number.parseInt(text, 10)`: leading whitespace, a sign, then the
  /// digits up to the first other character. Nil when there is no digit.
  private static func parseInt(_ text: Substring) -> Int? {
    // NOTE: JavaScript reads a number of 309 or more digits as Infinity and
    // drops it. Here it clamps to the budget like any other large number.
    let rest = text.drop { $0.isWhitespace }
    let signed = rest.first == "-" || rest.first == "+"
    let digits = rest.dropFirst(signed ? 1 : 0).prefix { $0.isASCII && $0.isNumber }
    guard !digits.isEmpty else { return nil }
    return (rest.first == "-" ? -1 : 1) * (Int(digits) ?? Int.max)
  }
}

/// The website's planning rules (`PrioritiesApp.tsx`), on plain values so
/// that they compile and run off a Mac.
enum PrioritiesRules {
  /// How tangled a plan is: a base, plus each chosen sub-file, plus each
  /// chosen one that has a dependency rule, capped at 100.
  static func complexity(chosen: [String], ruled: Set<String>, base: Int, perSubFile: Int, perDependency: Int) -> Int {
    guard !chosen.isEmpty else { return base }
    return min(base + chosen.count * perSubFile + chosen.filter(ruled.contains).count * perDependency, 100)
  }

  /// The index in `mins` of the level a complexity reaches: the highest
  /// minimum at or below it, else the lowest level.
  static func level(of value: Int, mins: [Int]) -> Int? {
    let order = mins.indices.sorted { mins[$0] == mins[$1] ? $0 < $1 : mins[$0] > mins[$1] }
    return order.first { value >= mins[$0] } ?? order.last
  }

  /// The text the website copies for a finished plan (`handleCopyText`).
  static func summary(persona: String, top: [(emoji: String, name: String, points: Int)], subFiles: [String], complexity: String) -> String {
    var text = "🇸🇾 *بروفايل أولوياتي التوافقية لمستقبل سوريا ما بعد التحرير* 🇸🇾\n"
    text += "لقد قمت بموازنة الـ 100 نقطة اهتمام، وحصلت على بروفايل: *\"\(persona)\"*\n\n"
    text += "💡 *ترتيب الأولويات الثلاث الكبرى لدي:* \n"
    for (index, topic) in top.enumerated() {
      text += "\(index + 1). \(topic.emoji) \(topic.name): %\(topic.points) \n"
    }
    if !subFiles.isEmpty {
      text += "\n🎯 *الملفات الفرعية الأكثر إلحاحاً في خطتي:* \n"
      for name in subFiles {
        text += " - \(name)\n"
      }
    }
    text += "\n📊 *مقياس تداخل وتعقيد رؤيتي التخطيطية:* \(complexity)\n"
    text += "\n🔗 قم بموازنة أولوياتك وفك شفرة تداخل الملفات السيادية والتنموية معنا!"
    return text
  }
}
