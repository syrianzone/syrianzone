import Foundation

/// An ayah's address: its surah and its number in it, both from 1.
struct AyahID: Codable, Hashable, Sendable {
  var surah: Int
  var ayah: Int
}

/// The Quran (Hafs) on the 604 pages of the web's Madina mushaf, from
/// `Resources/quran.json` (scripts/export-app-data.ts). A page ends where an
/// ayah ends, so an ayah is on one page only.
struct Mushaf: Decodable, Sendable {
  struct Surah: Decodable, Sendable {
    let name: String
    /// The page its title is on. For 21 surahs that is the foot of the page
    /// before the first ayah.
    let page: Int
    let ayahs: [Ayah]
  }

  struct Ayah: Decodable, Sendable {
    let text: String
    let page: Int

    /// A row is `[text, page]`.
    init(from decoder: any Decoder) throws {
      var row = try decoder.unkeyedContainer()
      text = try row.decode(String.self)
      page = try row.decode(Int.self)
    }
  }

  struct JuzStart: Decodable, Sendable {
    let surah: Int
    let ayah: Int
    /// The page the web's reader counts the juz from. Five juz start in the
    /// middle of it, and juz 18 with a title at its foot.
    let page: Int
  }

  /// A surah's share of a page.
  struct Part: Equatable, Identifiable, Sendable {
    let surah: Int
    /// The surah's title is on this page.
    let hasTitle: Bool
    /// The surah's ayahs on this page. Empty when only its title is.
    let ayahs: Range<Int>

    var id: Int {
      surah
    }

    /// Every surah opens with the basmalah except at-Tawbah. In al-Fatihah
    /// it is ayah 1.
    var hasBasmalah: Bool {
      ayahs.first == 1 && surah != 1 && surah != 9
    }
  }

  /// A place to open: a page, and the ayah to mark on it.
  struct Place: Equatable, Sendable {
    var page: Int
    var ayah: AyahID?
  }

  static let pageCount = 604
  static let shared: Mushaf = Bundled.load("quran")

  let juz: [JuzStart]
  let surahs: [Surah]

  /// What a page shows, surah by surah in reading order.
  func parts(onPage page: Int) -> [Part] {
    surahs.enumerated().compactMap { index, surah in
      // Most surahs are nowhere near the page: skip them without a scan.
      guard surah.page <= page, let last = surah.ayahs.last, last.page >= page else { return nil }
      let onPage = surah.ayahs.indices.filter { surah.ayahs[$0].page == page }
      let ayahs = onPage.first.map { $0 + 1..<$0 + 1 + onPage.count } ?? 1..<1
      return Part(surah: index + 1, hasTitle: surah.page == page, ayahs: ayahs)
    }
  }

  func ayah(_ id: AyahID) -> Ayah? {
    guard surahs.indices.contains(id.surah - 1) else { return nil }
    let ayahs = surahs[id.surah - 1].ayahs
    return ayahs.indices.contains(id.ayah - 1) ? ayahs[id.ayah - 1] : nil
  }

  /// The juz a page is counted in, as the web's `juzNumberForPage` counts it.
  func juz(ofPage page: Int) -> Int {
    juz.lastIndex { $0.page <= page }.map { $0 + 1 } ?? 1
  }

  /// An ayah's closing mark as the web's mushaf data writes it: the number
  /// in the mushaf's own digits, between ornate brackets.
  static func mark(_ ayah: Int) -> String {
    let digits = Array("٠١٢٣٤٥٦٧٨٩")
    return "\u{FD3F}" + String(String(ayah).compactMap { $0.wholeNumberValue.map { digits[$0] } }) + "\u{FD3E}"
  }

  /// The page `step` pages on (back, when negative), nil past either cover.
  static func page(_ page: Int, offsetBy step: Int) -> Int? {
    (1...pageCount).contains(page + step) ? page + step : nil
  }

  /// Where typed text leads, as the web reader's jump box reads it: a page
  /// (`100`) or an ayah (`2:255`, `2 255`, `البقرة 255`). The digits may be
  /// Arabic ones, which an Arabic keyboard types.
  func place(for input: String) -> Place? {
    let words = input.split { $0.isWhitespace || ":：-/".contains($0) }
    guard let last = words.last, let number = Self.number(last) else { return nil }
    guard words.count > 1 else {
      return Place(page: min(max(number, 1), Self.pageCount))
    }
    let head = words.dropLast().joined(separator: " ")
    let name = head.normalizedArabic.replacingOccurrences(of: "سوره ", with: "")
    let surah = Self.number(head[...]) ?? surahs.firstIndex { $0.name.normalizedArabic == name }.map { $0 + 1 }
    let id = AyahID(surah: surah ?? 0, ayah: number)
    return ayah(id).map { Place(page: $0.page, ayah: id) }
  }

  /// A number of up to three digits, Western or Arabic.
  private static func number(_ text: Substring) -> Int? {
    guard (1...3).contains(text.count) else { return nil }
    var value = 0
    for character in text {
      guard let digit = character.wholeNumberValue else { return nil }
      value = value * 10 + digit
    }
    return value
  }
}
