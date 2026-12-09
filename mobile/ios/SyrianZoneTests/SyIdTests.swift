@testable import SyrianZone
import ComposableArchitecture
import Testing

struct SyIdTests {
  /// The identity's own colours and the flag's, with the label that
  /// contrasts more on each. Two of them (#428177 and #988561) sit close
  /// to the crossing, where the website writes in white.
  @Test(arguments: [
    ("#ffffff", true),
    ("#edebe0", true),
    ("#b9a779", true),
    ("#988561", true),
    ("#428177", true),
    ("#054239", false),
    ("#002623", false),
    ("#6b1f2a", false),
    ("#4a151e", false),
    ("#260f14", false),
    ("#3d3a3b", false),
    ("#161616", false),
    ("#007A3D", false),
    ("#CE1126", false),
    ("#000000", false)
  ])
  func labelOnASwatchIsTheOneThatContrastsMore(hex: String, isLight: Bool) {
    #expect(SyIdColor.isLight(hex) == isLight)
  }

  @Test(arguments: ["", "#fff", "428177", "#gggggg", "#4281777"])
  func anythingButSixHexDigitsGetsAWhiteLabel(text: String) {
    #expect(!SyIdColor.isLight(text))
  }

  /// The website's `recolorSvg`: the artwork's ink in a style rule or a
  /// stroke, and its white as a style rule or an attribute, in any case.
  @Test
  func stampFileTakesTheThemesColours() {
    let svg = ".st0 { fill: #04018c; } .st2 { stroke: #04018C; fill:#fff; } <rect fill=\"#FFF\"/> <path fill=\"none\"/>"
    let themed = ".st0 { fill: #054239; } .st2 { stroke: #054239; fill: #edebe0; } <rect fill=\"#edebe0\"/> <path fill=\"none\"/>"
    #expect(SyIdStampFile.recolored(svg, primary: "#054239", background: "#edebe0") == themed)
  }

  @Test
  func stampFileHasTheWebsitesName() {
    #expect(SyIdStampFile.name(governorate: "ريف دمشق", theme: "Golden Wheat") == "أيقونة_ريف دمشق_Golden Wheat.svg")
  }

  /// A mismatch between the model and `Resources/syid.json` stops the app
  /// when the screen opens; here it stops the tests first.
  @Test
  func bundledIdentityDecodes() {
    let data = SyIdData.shared
    #expect(data.palettes.count == 4)
    #expect(data.palettes.allSatisfy { $0.colors.count == 3 })
    #expect(data.flag.colors.count == 4)
    #expect(data.fonts.count == 4)
    #expect(!data.faq.isEmpty)
    #expect(data.logo.variants.count == 3)
    #expect(!data.flag.downloads.isEmpty)
  }

  /// A page scrolls to a link's anchor one time, not each time it appears.
  @MainActor
  @Test
  func anAnchorIsUsedOnce() async {
    let store = TestStore(initialState: SyIdFeature.State(anchor: "fonts")) { SyIdFeature() }
    await store.send(.anchorShown) { $0.anchor = nil }
  }
}
