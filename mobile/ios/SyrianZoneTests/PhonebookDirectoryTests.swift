@testable import SyrianZone
import Testing

/// The website's phonebook rules. The expected values are what the page's own
/// functions (resources/js/Pages/Phonebook/Index.tsx) give for the same input.
struct PhonebookDirectoryTests {
  private struct Entry: PhonebookListing {
    let id: String
    let nameAr: String
    let nameEn: String
    let number: String
    let categoryId: String
    let categoryAr: String
    let categoryEn: String
  }

  private static let entries = [
    Entry(id: "aleppo", nameAr: "الخط الساخن للطوارئ في محافظة حلب", nameEn: "Aleppo Governorate Emergency Hotline", number: "021 110", categoryId: "aleppo", categoryAr: "محافظة حلب", categoryEn: "Aleppo Governorate"),
    Entry(id: "police", nameAr: "الشرطة", nameEn: "Police", number: "112", categoryId: "emergency", categoryAr: "أرقام الطوارئ", categoryEn: "Emergency"),
    Entry(id: "bank", nameAr: "مصرف سورية المركزي", nameEn: "Central Bank of Syria", number: "011-998 5000", categoryId: "bank", categoryAr: "مصرف سورية المركزي", categoryEn: "Central Bank"),
    Entry(id: "embassy", nameAr: "السفارة السورية في القاهرة", nameEn: "Syrian Embassy in Cairo", number: "+20 2 2792 4325", categoryId: "embassies", categoryAr: "السفارات", categoryEn: "Embassies"),
    Entry(id: "fire", nameAr: "الإطفاء", nameEn: "Fire Brigade", number: "113", categoryId: "emergency", categoryAr: "أرقام الطوارئ", categoryEn: "Emergency"),
    Entry(id: "audit", nameAr: "الجهاز المركزي للرقابة المالية", nameEn: "Central Organization for Financial Control", number: "0982 397 000", categoryId: "audit", categoryAr: "الرقابة المالية", categoryEn: "Financial Control")
  ]

  private func ids(category: String? = nil, query: String = "") -> [String] {
    PhonebookDirectory.results(Self.entries, categoryID: category, query: query).map(\.id)
  }

  @Test
  func serviceNumbersComeFirst() {
    #expect(ids() == ["police", "fire", "aleppo", "bank", "embassy", "audit"])
  }

  @Test
  func namesAndCategoriesMatchInBothLanguages() {
    #expect(ids(query: "الطوارى") == ["police", "fire"])
    #expect(ids(query: "emergency") == ["police", "fire", "aleppo"])
    #expect(ids(query: "central") == ["bank", "audit"])
    #expect(ids(query: "xyz").isEmpty)
  }

  @Test
  func numbersMatchInAnyForm() {
    #expect(ids(query: "0119985000") == ["bank"])
    #expect(ids(query: "963982397000") == ["audit"])
    #expect(ids(query: "2792 4325") == ["embassy"])
    #expect(ids(query: "(021)") == ["aleppo"])
    #expect(ids(query: "+963 11 998").isEmpty)
  }

  @Test
  func theCategoryNarrowsTheResults() {
    #expect(ids(category: "emergency") == ["police", "fire"])
    #expect(ids(category: "emergency", query: "113") == ["fire"])
    #expect(ids(category: "bank", query: "police").isEmpty)
  }

  @Test(arguments: [
    (1, "رقم واحد"),
    (2, "رقمان"),
    (3, "3 أرقام"),
    (10, "10 أرقام"),
    (11, "11 رقماً"),
    (99, "99 رقماً"),
    (100, "100 رقم"),
    (102, "102 رقم"),
    (103, "103 أرقام"),
    (111, "111 رقماً"),
    (248, "248 رقماً")
  ])
  func theCountUsesArabicPlurals(count: Int, text: String) {
    #expect(PhonebookDirectory.count(count) == text)
  }

  @Test
  func shortCodesAreThreeDigits() {
    #expect(PhoneNumber.isShortCode("112"))
    #expect(PhoneNumber.isShortCode("1 1 2"))
    #expect(!PhoneNumber.isShortCode("0112"))
    #expect(!PhoneNumber.isShortCode("11a"))
  }

  /// The `tel:` numbers of the web's `getTelUrl`, checked with node for the
  /// same input. Only whitespace, dashes and brackets go.
  @Test(arguments: [
    ("011-222 3334", "0112223334"),
    ("+20 2 2792 4325", "+20227924325"),
    ("(011) 222", "011222"),
    ("00963 11 222", "0096311222"),
    ("(+963) 11 2212345", "+963112212345"),
    ("0112212345,12", "0112212345,12"),
    ("011\u{A0}222\t3334", "0112223334"),
    ("١١٠", "١١٠"),
    ("هاتف: 113", "هاتف:113")
  ])
  func theDialledNumberIsTheWebsites(number: String, dialled: String) {
    #expect(PhoneNumber.dialable(number) == dialled)
  }

  @Test(arguments: [
    ("0982 397 000", "963982397000"),
    ("+963 982 397 000", "963982397000"),
    ("00963982397000", "963982397000"),
    ("(+963) 982-397-000", "963982397000"),
    ("0112223334", "0112223334")
  ])
  func whatsAppTakesInternationalDigits(number: String, digits: String) {
    #expect(PhoneNumber.whatsApp(number) == digits)
  }

  @Test
  func theNumberStaysLeftToRightInArabicText() {
    let text = PhoneNumber.isolated("+20 2 2792 4325")
    #expect(text.unicodeScalars.first == "\u{2066}")
    #expect(text.unicodeScalars.last == "\u{2069}")
    #expect(text.contains("+20 2 2792 4325"))
  }
}
