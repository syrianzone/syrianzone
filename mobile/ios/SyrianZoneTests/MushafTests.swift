@testable import SyrianZone
import Foundation
import Testing

/// The bundled mushaf against what the Madina mushaf prints, and the
/// lookups the reader makes in it.
struct MushafTests {
  let mushaf = Mushaf.shared

  /// The web's `SURAH_AYAH_COUNTS`.
  static let ayahCounts = [
    7,
    286,
    200,
    176,
    120,
    165,
    206,
    75,
    129,
    109,
    123,
    111,
    43,
    52,
    99,
    128,
    111,
    110,
    98,
    135,
    112,
    78,
    118,
    64,
    77,
    227,
    93,
    88,
    69,
    60,
    34,
    30,
    73,
    54,
    45,
    83,
    182,
    88,
    75,
    85,
    54,
    53,
    89,
    59,
    37,
    35,
    38,
    29,
    18,
    45,
    60,
    49,
    62,
    55,
    78,
    96,
    29,
    22,
    24,
    13,
    14,
    11,
    11,
    18,
    12,
    12,
    30,
    52,
    52,
    44,
    28,
    28,
    20,
    56,
    40,
    31,
    50,
    40,
    46,
    42,
    29,
    19,
    36,
    25,
    22,
    17,
    19,
    26,
    30,
    20,
    15,
    21,
    11,
    8,
    8,
    19,
    5,
    8,
    8,
    11,
    11,
    8,
    3,
    9,
    5,
    4,
    7,
    3,
    6,
    3,
    5,
    4,
    5,
    6
  ]

  @Test
  func everySurahHasItsAyahs() {
    #expect(mushaf.surahs.map(\.ayahs.count) == Self.ayahCounts)
    #expect(mushaf.surahs.first?.name == "الفاتحة")
    #expect(mushaf.surahs.last?.name == "الناس")
  }

  @Test
  func thePagesHoldEveryAyahOnceAndInOrder() {
    let onPages = (1...Mushaf.pageCount).flatMap { page in
      mushaf.parts(onPage: page).flatMap { part in part.ayahs.map { AyahID(surah: part.surah, ayah: $0) } }
    }
    let all = mushaf.surahs.enumerated().flatMap { index, surah in
      surah.ayahs.indices.map { AyahID(surah: index + 1, ayah: $0 + 1) }
    }
    #expect(onPages == all)
    #expect(onPages.count == 6236)
    let parts = (1...Mushaf.pageCount).flatMap { mushaf.parts(onPage: $0) }
    #expect(parts.allSatisfy { $0.hasTitle || !$0.ayahs.isEmpty })
  }

  @Test
  func everySurahHasOneTitle() {
    let titled = (1...Mushaf.pageCount).flatMap { mushaf.parts(onPage: $0).filter(\.hasTitle).map(\.surah) }
    #expect(titled == Array(1...114))
  }

  @Test
  func theFirstPageIsAlFatihah() {
    let parts = mushaf.parts(onPage: 1)
    #expect(parts == [Mushaf.Part(surah: 1, hasTitle: true, ayahs: 1..<8)])
    // Its basmalah is ayah 1, not a line of its own.
    #expect(parts.first?.hasBasmalah == false)
  }

  @Test
  func theLastPageHoldsThreeSurahs() {
    let parts = mushaf.parts(onPage: 604)
    #expect(parts == [
      Mushaf.Part(surah: 112, hasTitle: true, ayahs: 1..<5),
      Mushaf.Part(surah: 113, hasTitle: true, ayahs: 1..<6),
      Mushaf.Part(surah: 114, hasTitle: true, ayahs: 1..<7)
    ])
    #expect(parts.allSatisfy { $0.hasBasmalah })
  }

  @Test
  func aSurahCanStartMidPage() {
    #expect(mushaf.parts(onPage: 106) == [
      Mushaf.Part(surah: 4, hasTitle: false, ayahs: 176..<177),
      Mushaf.Part(surah: 5, hasTitle: true, ayahs: 1..<3)
    ])
  }

  @Test
  func aTitleCanStandAtTheFootOfThePageBefore() {
    #expect(mushaf.parts(onPage: 341) == [
      Mushaf.Part(surah: 22, hasTitle: false, ayahs: 73..<79),
      Mushaf.Part(surah: 23, hasTitle: true, ayahs: 1..<1)
    ])
    let next = mushaf.parts(onPage: 342)
    #expect(next == [Mushaf.Part(surah: 23, hasTitle: false, ayahs: 1..<18)])
    #expect(mushaf.parts(onPage: 341).last?.hasBasmalah == false)
    #expect(next.first?.hasBasmalah == true)
  }

  @Test
  func atTawbahHasNoBasmalah() {
    let parts = mushaf.parts(onPage: 187)
    #expect(parts == [Mushaf.Part(surah: 9, hasTitle: true, ayahs: 1..<7)])
    #expect(parts.first?.hasBasmalah == false)
  }

  @Test
  func aPageContinuesASurahWithoutTitleOrBasmalah() {
    let parts = mushaf.parts(onPage: 42)
    #expect(parts == [Mushaf.Part(surah: 2, hasTitle: false, ayahs: 253..<257)])
    #expect(parts.first?.hasBasmalah == false)
  }

  @Test
  func anAyahIsFoundOnItsPage() {
    #expect(mushaf.ayah(AyahID(surah: 1, ayah: 1))?.page == 1)
    #expect(mushaf.ayah(AyahID(surah: 2, ayah: 255))?.page == 42)
    #expect(mushaf.ayah(AyahID(surah: 18, ayah: 1))?.page == 293)
    #expect(mushaf.ayah(AyahID(surah: 114, ayah: 6))?.page == 604)
    #expect(mushaf.ayah(AyahID(surah: 13, ayah: 37))?.text.hasSuffix("وَاقٍ") == true)
  }

  @Test(arguments: [AyahID(surah: 0, ayah: 1), AyahID(surah: 115, ayah: 1), AyahID(surah: 2, ayah: 287), AyahID(surah: 1, ayah: 0)])
  func thereIsNoSuchAyah(id: AyahID) {
    #expect(mushaf.ayah(id) == nil)
  }

  @Test(arguments: [(1, 1), (21, 1), (22, 2), (61, 3), (62, 4), (341, 18), (581, 29), (582, 30), (604, 30)])
  func aPageIsCountedInAJuzAsOnTheWeb(page: Int, juz: Int) {
    #expect(mushaf.juz(ofPage: page) == juz)
  }

  @Test
  func theJuzStartWhereTheMushafStartsThem() {
    #expect(mushaf.juz.count == 30)
    #expect(mushaf.juz.map(\.page) == mushaf.juz.map(\.page).sorted())
    #expect(mushaf.juz[1].surah == 2 && mushaf.juz[1].ayah == 142)
    #expect(mushaf.juz[29].surah == 78 && mushaf.juz[29].ayah == 1)
    #expect(mushaf.juz.allSatisfy { mushaf.ayah(AyahID(surah: $0.surah, ayah: $0.ayah)) != nil })
  }

  /// Three ayahs as the web's mushaf data has them, less the kashida: a hamza
  /// (2:4, 13:38) or a small yeh (2:124) keeps the tatweel it stands on.
  static let golden: [(AyahID, [UInt32])] = [
    (AyahID(surah: 2, ayah: 4), [0x0648, 0x064E, 0x0671, 0x0644, 0x0651, 0x064E, 0x0630, 0x0650, 0x064A, 0x0646, 0x064E, 0x0020, 0x064A, 0x064F, 0x0624, 0x0652, 0x0645, 0x0650, 0x0646, 0x064F, 0x0648, 0x0646, 0x064E, 0x0020, 0x0628, 0x0650, 0x0645, 0x064E, 0x0627, 0x0653, 0x0020, 0x0623, 0x064F, 0x0646, 0x0632, 0x0650, 0x0644, 0x064E, 0x0020, 0x0625, 0x0650, 0x0644, 0x064E, 0x064A, 0x0652, 0x0643, 0x064E, 0x0020, 0x0648, 0x064E, 0x0645, 0x064E, 0x0627, 0x0653, 0x0020, 0x0623, 0x064F, 0x0646, 0x0632, 0x0650, 0x0644, 0x064E, 0x0020, 0x0645, 0x0650, 0x0646, 0x0020, 0x0642, 0x064E, 0x0628, 0x0652, 0x0644, 0x0650, 0x0643, 0x064E, 0x0020, 0x0648, 0x064E, 0x0628, 0x0650, 0x0671, 0x0644, 0x0652, 0x0640, 0x0654, 0x064E, 0x0627, 0x062E, 0x0650, 0x0631, 0x064E, 0x0629, 0x0650, 0x0020, 0x0647, 0x064F, 0x0645, 0x0652, 0x0020, 0x064A, 0x064F, 0x0648, 0x0642, 0x0650, 0x0646, 0x064F, 0x0648, 0x0646, 0x064E]),
    (AyahID(surah: 13, ayah: 38), [0x0648, 0x064E, 0x0644, 0x064E, 0x0642, 0x064E, 0x062F, 0x0652, 0x0020, 0x0623, 0x064E, 0x0631, 0x0652, 0x0633, 0x064E, 0x0644, 0x0652, 0x0646, 0x064E, 0x0627, 0x0020, 0x0631, 0x064F, 0x0633, 0x064F, 0x0644, 0x064B, 0x0627, 0x0020, 0x0645, 0x0651, 0x0650, 0x0646, 0x0020, 0x0642, 0x064E, 0x0628, 0x0652, 0x0644, 0x0650, 0x0643, 0x064E, 0x0020, 0x0648, 0x064E, 0x062C, 0x064E, 0x0639, 0x064E, 0x0644, 0x0652, 0x0646, 0x064E, 0x0627, 0x0020, 0x0644, 0x064E, 0x0647, 0x064F, 0x0645, 0x0652, 0x0020, 0x0623, 0x064E, 0x0632, 0x0652, 0x0648, 0x064E, 0x0670, 0x062C, 0x064B, 0x0627, 0x0020, 0x0648, 0x064E, 0x0630, 0x064F, 0x0631, 0x0651, 0x0650, 0x064A, 0x0651, 0x064E, 0x0629, 0x064B, 0x06DA, 0x0020, 0x0648, 0x064E, 0x0645, 0x064E, 0x0627, 0x0020, 0x0643, 0x064E, 0x0627, 0x0646, 0x064E, 0x0020, 0x0644, 0x0650, 0x0631, 0x064E, 0x0633, 0x064F, 0x0648, 0x0644, 0x064D, 0x0020, 0x0623, 0x064E, 0x0646, 0x0020, 0x064A, 0x064E, 0x0623, 0x0652, 0x062A, 0x0650, 0x0649, 0x064E, 0x0020, 0x0628, 0x0650, 0x0640, 0x0654, 0x064E, 0x0627, 0x064A, 0x064E, 0x0629, 0x064D, 0x0020, 0x0625, 0x0650, 0x0644, 0x0651, 0x064E, 0x0627, 0x0020, 0x0628, 0x0650, 0x0625, 0x0650, 0x0630, 0x0652, 0x0646, 0x0650, 0x0020, 0x0671, 0x0644, 0x0644, 0x0651, 0x064E, 0x0647, 0x0650, 0x06D7, 0x0020, 0x0644, 0x0650, 0x0643, 0x064F, 0x0644, 0x0651, 0x0650, 0x0020, 0x0623, 0x064E, 0x062C, 0x064E, 0x0644, 0x064D, 0x0020, 0x0643, 0x0650, 0x062A, 0x064E, 0x0627, 0x0628, 0x064C]),
    (AyahID(surah: 2, ayah: 124), [0x06DE, 0x0020, 0x0648, 0x064E, 0x0625, 0x0650, 0x0630, 0x0650, 0x0020, 0x0671, 0x0628, 0x0652, 0x062A, 0x064E, 0x0644, 0x064E, 0x0649, 0x0670, 0x0653, 0x0020, 0x0625, 0x0650, 0x0628, 0x0652, 0x0631, 0x064E, 0x0670, 0x0647, 0x0650, 0x0640, 0x06E7, 0x0645, 0x064E, 0x0020, 0x0631, 0x064E, 0x0628, 0x0651, 0x064F, 0x0647, 0x064F, 0x06E5, 0x0020, 0x0628, 0x0650, 0x0643, 0x064E, 0x0644, 0x0650, 0x0645, 0x064E, 0x0640, 0x0670, 0x062A, 0x064D, 0x0020, 0x0641, 0x064E, 0x0623, 0x064E, 0x062A, 0x064E, 0x0645, 0x0651, 0x064E, 0x0647, 0x064F, 0x0646, 0x0651, 0x064E, 0x06D6, 0x0020, 0x0642, 0x064E, 0x0627, 0x0644, 0x064E, 0x0020, 0x0625, 0x0650, 0x0646, 0x0651, 0x0650, 0x0649, 0x0020, 0x062C, 0x064E, 0x0627, 0x0639, 0x0650, 0x0644, 0x064F, 0x0643, 0x064E, 0x0020, 0x0644, 0x0650, 0x0644, 0x0646, 0x0651, 0x064E, 0x0627, 0x0633, 0x0650, 0x0020, 0x0625, 0x0650, 0x0645, 0x064E, 0x0627, 0x0645, 0x064B, 0x0627, 0x06D6, 0x0020, 0x0642, 0x064E, 0x0627, 0x0644, 0x064E, 0x0020, 0x0648, 0x064E, 0x0645, 0x0650, 0x0646, 0x0020, 0x0630, 0x064F, 0x0631, 0x0651, 0x0650, 0x064A, 0x0651, 0x064E, 0x062A, 0x0650, 0x0649, 0x06D6, 0x0020, 0x0642, 0x064E, 0x0627, 0x0644, 0x064E, 0x0020, 0x0644, 0x064E, 0x0627, 0x0020, 0x064A, 0x064E, 0x0646, 0x064E, 0x0627, 0x0644, 0x064F, 0x0020, 0x0639, 0x064E, 0x0647, 0x0652, 0x062F, 0x0650, 0x0649, 0x0020, 0x0671, 0x0644, 0x0638, 0x0651, 0x064E, 0x0640, 0x0670, 0x0644, 0x0650, 0x0645, 0x0650, 0x064A, 0x0646, 0x064E])
  ]

  @Test(arguments: golden)
  func theTextIsTheWebsScalarForScalar(id: AyahID, scalars: [UInt32]) {
    #expect(mushaf.ayah(id)?.text.unicodeScalars.map(\.value) == scalars)
  }

  /// A tatweel in the bundle is a seat: the export drops the ones that only
  /// justify a printed line. The counts are the web's mushaf data's.
  @Test
  func everyTatweelSeatsAMarkOrASmallLetter() {
    var riders: [UInt32: Int] = [:]
    for ayah in mushaf.surahs.flatMap(\.ayahs) {
      let scalars = Array(ayah.text.unicodeScalars)
      for index in scalars.indices where scalars[index] == "\u{0640}" {
        riders[index + 1 < scalars.count ? scalars[index + 1].value : 0, default: 0] += 1
      }
    }
    #expect(riders == [0x0670: 5924, 0x0654: 772, 0x06E7: 38, 0x06E5: 1, 0x06E8: 1])
  }

  @Test
  func anAyahIsClosedByItsNumberInTheMushafsDigits() {
    #expect(Mushaf.mark(7) == "\u{FD3F}\u{0667}\u{FD3E}")
    #expect(Mushaf.mark(255) == "\u{FD3F}\u{0662}\u{0665}\u{0665}\u{FD3E}")
    #expect(Mushaf.mark(10) == "\u{FD3F}\u{0661}\u{0660}\u{FD3E}")
  }

  @Test
  func pagesStopAtTheCovers() {
    #expect(Mushaf.page(1, offsetBy: 1) == 2)
    #expect(Mushaf.page(1, offsetBy: -1) == nil)
    #expect(Mushaf.page(2, offsetBy: -2) == nil)
    #expect(Mushaf.page(603, offsetBy: 1) == 604)
    #expect(Mushaf.page(603, offsetBy: 2) == nil)
    #expect(Mushaf.page(604, offsetBy: 1) == nil)
    #expect(Mushaf.page(604, offsetBy: -1) == 603)
  }

  @Test(arguments: [("100", 100), (" 7 ", 7), ("0", 1), ("999", 604), ("٤٢", 42)])
  func aNumberIsAPage(input: String, page: Int) {
    #expect(mushaf.place(for: input) == Mushaf.Place(page: page))
  }

  @Test(arguments: ["2:255", "2 255", "2-255", "2/255", "البقرة 255", "البقره: 255", "سورة البقرة 255", "٢:٢٥٥"])
  func anAyahCanBeWrittenManyWays(input: String) {
    #expect(mushaf.place(for: input) == Mushaf.Place(page: 42, ayah: AyahID(surah: 2, ayah: 255)))
  }

  @Test
  func aSurahNameCanHaveTwoWords() {
    #expect(mushaf.place(for: "آل عمران 5") == Mushaf.Place(page: 50, ayah: AyahID(surah: 3, ayah: 5)))
  }

  @Test(arguments: ["", "البقرة", "2:287", "115:1", "0:1", "2:255:3", "1234", "كتاب 3"])
  func otherTextLeadsNowhere(input: String) {
    #expect(mushaf.place(for: input) == nil)
  }
}
