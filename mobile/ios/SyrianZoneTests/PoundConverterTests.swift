@testable import SyrianZone
import Testing

/// The website's own cases (`resources/js/Domain/currency/converter.test.ts`):
/// an amount must mean the same in the app as on the page.
struct PoundConverterTests {
  @Test(arguments: [
    ("10000", 10000.0),
    ("10,000", 10000.0),
    ("10.000", 10000.0),
    ("١٠.٠٠٠", 10000.0),
    ("1.000.000", 1_000_000.0),
    ("1,5", 1.5),
    ("12,50", 12.5),
    ("1،000", 1000.0),
    ("1،5", 1.5),
    ("1.000,50", 1000.5),
    ("1,000.50", 1000.5),
    ("0.500", 0.5),
    ("12.3450", 12.345),
    ("1٬000٫500", 1000.5),
    ("1٫500", 1.5),
    ("10.", 10.0),
    ("10,", 10.0)
  ])
  func readsADotOrACommaAsPeopleTypeThem(typed: String, value: Double) {
    #expect(PoundConverter.parse(typed) == value)
  }

  @Test(arguments: ["", "-5", "abc", "10,0000", "1.00.000", "1,000.000,5", "1.000.00", ".", ",5.", "1,,000"])
  func refusesAnAmountItCouldOnlyGuess(typed: String) {
    #expect(PoundConverter.parse(typed) == nil)
  }

  @Test(arguments: [12.345, 0.125, 123.45, 1234.5, 10000.0, 0.3333])
  func readsBackEveryAmountTheSwapButtonWrites(value: Double) {
    #expect(PoundConverter.parse(PoundConverter.typed(value)) == value)
  }
}
