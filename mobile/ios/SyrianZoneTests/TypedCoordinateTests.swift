@testable import SyrianZone
import Testing

/// The new-location field of a submitted place, read as the website's
/// manage dialog reads it (decimal degrees, latitude first).
struct TypedCoordinateTests {
  @Test(arguments: [
    "34.73941, 36.67507",
    "34.73941,36.67507",
    "34.73941 36.67507",
    "34.73941; 36.67507",
    "34.73941، 36.67507",
    "  34.73941 ,  36.67507  "
  ])
  func readsTheSeparatorsTheWebsiteAccepts(text: String) {
    #expect(TypedCoordinate.read(text) == .valid(TypedCoordinate(lat: 34.73941, lng: 36.67507)))
  }

  @Test(arguments: ["", "34.7", "abc, def", "34,7 36,6", "34.7, 36.6, 1", "95, 36", "34, 200", "٣٤٫٧, ٣٦٫٦"])
  func refusesWhatIsNotAPair(text: String) {
    #expect(TypedCoordinate.read(text) == .invalid)
  }

  @Test(arguments: ["0, 0", "48.85, 2.35", "33.5, 35.4", "37.6, 40"])
  func refusesAPointOutsideSyria(text: String) {
    #expect(TypedCoordinate.read(text) == .outside)
  }

  @Test
  func theBoxEdgesAreInside() {
    #expect(TypedCoordinate.read("32, 35.5") == .valid(TypedCoordinate(lat: 32, lng: 35.5)))
    #expect(TypedCoordinate.read("37.5, 42.5") == .valid(TypedCoordinate(lat: 37.5, lng: 42.5)))
  }

  @Test
  func prefillsWithFiveDecimals() {
    #expect(TypedCoordinate.text(lat: 33.5138, lng: 36.2765) == "33.51380, 36.27650")
    #expect(TypedCoordinate.read(TypedCoordinate.text(lat: 33.5138, lng: 36.2765)) == .valid(TypedCoordinate(lat: 33.5138, lng: 36.2765)))
  }
}
