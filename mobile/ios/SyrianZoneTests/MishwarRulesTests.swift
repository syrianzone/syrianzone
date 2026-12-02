@testable import SyrianZone
import Foundation
import Testing

/// The website's own cases for Mishwar's checks: `parseLatLng` (the cases
/// in its comment in `FilterBar.tsx`), `SubmitSheet.tsx`, the coordinates
/// field of `SuggestPlaceEditButton.tsx`, and the query keys of
/// `Places/Index.tsx`.
struct MishwarRulesTests {
  @Test(arguments: [
    ("34.7394153, 36.6750744", PlacePoint(lat: 34.7394153, lng: 36.6750744)),
    ("34,73192° N, 36,70764° E", PlacePoint(lat: 34.73192, lng: 36.70764)),
    ("36,70764° E, 34,73192° N", PlacePoint(lat: 34.73192, lng: 36.70764)),
    ("34.7 S, 36.6 W", PlacePoint(lat: -34.7, lng: -36.6)),
    ("34 36", PlacePoint(lat: 34, lng: 36)),
    ("  33.5;36.3 ", PlacePoint(lat: 33.5, lng: 36.3)),
    ("n 33.5, e 36.3", PlacePoint(lat: 33.5, lng: 36.3))
  ])
  func readsCoordinates(text: String, point: PlacePoint) {
    #expect(MishwarRules.coordinates(in: text) == point)
  }

  @Test(arguments: [
    "34,73192, 36,70764",
    "91, 30",
    "34, 190",
    "34.7 N, 36.6 N",
    "دمشق",
    "-34.7 S, 36.6 W",
    "N34 S, 36",
    "34",
    "٣٣٫٥، ٣٦٫٣",
    ""
  ])
  func refusesWhatIsNotAPosition(text: String) {
    #expect(MishwarRules.coordinates(in: text) == nil)
  }

  @Test
  func syriaBoxIsInclusive() {
    #expect(MishwarRules.inSyria(PlacePoint(lat: 32.0, lng: 35.5)))
    #expect(MishwarRules.inSyria(PlacePoint(lat: 37.5, lng: 42.5)))
    #expect(!MishwarRules.inSyria(PlacePoint(lat: 31.99, lng: 36)))
    #expect(!MishwarRules.inSyria(PlacePoint(lat: 33.5, lng: 42.51)))
  }

  @Test
  func formChecksFieldsInOrder() {
    let damascus = PlacePoint(lat: 33.5138, lng: 36.2765)
    let longEnough = String(repeating: "م", count: 20)
    let check = { (name: String, category: Bool, description: String, point: PlacePoint?, photos: Int) in
      MishwarRules.problem(name: name, hasCategory: category, description: description, point: point, photoCount: photos)?.field
    }
    #expect(check("مقهى", true, longEnough, nil, 1) == .location)
    #expect(check("مقهى", true, longEnough, PlacePoint(lat: 40, lng: 36), 1) == .location)
    #expect(check("   ", true, longEnough, damascus, 1) == .name)
    #expect(check(String(repeating: "ا", count: 161), true, longEnough, damascus, 1) == .name)
    #expect(check("مقهى", false, longEnough, damascus, 1) == .category)
    #expect(check("مقهى", true, " " + String(repeating: "م", count: 19) + " ", damascus, 1) == .description)
    #expect(check("مقهى", true, String(repeating: "م", count: 1001), damascus, 1) == .description)
    #expect(check("مقهى", true, longEnough, damascus, 0) == .photos)
    #expect(check("مقهى", true, longEnough, damascus, 11) == .photos)
    #expect(check(String(repeating: "ا", count: 160), true, longEnough, damascus, 10) == nil)
  }

  @Test
  func editedCoordinates() {
    #expect(MishwarRules.editedCoordinates("  ") == .empty)
    #expect(MishwarRules.editedCoordinates("33.51380, 36.27650") == .point(PlacePoint(lat: 33.5138, lng: 36.2765)))
    #expect(MishwarRules.editedCoordinates("33.5 36.2") == .point(PlacePoint(lat: 33.5, lng: 36.2)))
    #expect(MishwarRules.editedCoordinates("33.5") == .unreadable)
    #expect(MishwarRules.editedCoordinates("33.5, 36.2, 1") == .unreadable)
    #expect(MishwarRules.editedCoordinates("north, 36.2") == .unreadable)
  }

  @Test
  func linkQuery() {
    let target = { (query: String) in
      MishwarLinkTarget(query: URLComponents(string: "https://syrian.zone/mishwar?\(query)")?.queryItems ?? [])
    }
    #expect(target("place=12") == .place(12))
    #expect(target("place=12&guide=3") == .place(12))
    #expect(target("place=+12&guide=3") == .guide(3))
    #expect(target("place=0") == nil)
    #expect(target("add_lat=33.5&add_lng=36.25") == .adding(PlacePoint(lat: 33.5, lng: 36.25)))
    #expect(target("add_lat=95&add_lng=36") == nil)
    #expect(target("guide=7") == .guide(7))
    #expect(target("guide=abc") == nil)
    #expect(target("view=grid") == .photos)
    #expect(target("view=map") == nil)
    #expect(target("gov=hama") == .governorate("hama"))
    #expect(target("gov=") == nil)
    #expect(target("") == nil)
  }

  /// The counter and the check count alike: harakat and emoji count as
  /// the server counts them.
  @Test
  func textLengthCountsAsTheServer() {
    #expect(MishwarRules.textLength("  مدرسة \n") == 5)
    #expect(MishwarRules.textLength("مَدْرَسَة") == 9)
    #expect(MishwarRules.textLength("❤️") == 2)
    let marked = String(repeating: "بَ", count: 500)
    #expect(marked.count == 500)
    #expect(MishwarRules.problem(name: "مقهى", hasCategory: true, description: marked + "ب", point: PlacePoint(lat: 33.5, lng: 36.3), photoCount: 1)?.field == .description)
  }

  /// The server checks the photo it gets: each side 200 to 6000 px.
  @Test
  func uploadSizeKeepsWhatTheServerTakes() {
    #expect(MishwarRules.uploadLongestSide(width: 4000, height: 3000) == 2000)
    #expect(MishwarRules.uploadLongestSide(width: 3000, height: 4000) == 2000)
    #expect(MishwarRules.uploadLongestSide(width: 1000, height: 800) == 1000)
    #expect(MishwarRules.uploadLongestSide(width: 4000, height: 300) == 2680)
    #expect(MishwarRules.uploadLongestSide(width: 6000, height: 200) == 6000)
    #expect(MishwarRules.uploadLongestSide(width: 150, height: 3000) == nil)
    #expect(MishwarRules.uploadLongestSide(width: 7000, height: 220) == nil)
  }

  @Test
  func rankNamesClamp() {
    #expect(MishwarRules.rankName(level: 0) == "مبتدئ")
    #expect(MishwarRules.rankName(level: 5) == "مرشد محلي")
    #expect(MishwarRules.rankName(level: 12) == "وزير السياحة")
  }

  @Test
  func distances() {
    #expect(MishwarRules.distance(meters: 154) == "154 م")
    #expect(MishwarRules.distance(meters: 2500) == "2.5 كم")
  }
}
