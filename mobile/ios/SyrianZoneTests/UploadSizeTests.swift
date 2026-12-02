@testable import SyrianZone
import Testing

/// The size a picked photo is sent at: small enough to upload fast, never so
/// small that the server refuses its short edge.
struct UploadSizeTests {
  @Test
  func aLargePhotoIsScaledTo2048() {
    #expect(UploadSize.longSide(width: 4032, height: 3024, minSide: 200) == 2048)
    #expect(UploadSize.longSide(width: 3024, height: 4032, minSide: 64) == 2048)
  }

  @Test
  func aSmallPhotoKeepsItsSize() {
    #expect(UploadSize.longSide(width: 1000, height: 800, minSide: 200) == 1000)
    #expect(UploadSize.longSide(width: 200, height: 200, minSide: 200) == 200)
    #expect(UploadSize.longSide(width: 2048, height: 200, minSide: 200) == 2048)
  }

  @Test
  func aWidePhotoKeepsItsSizeRatherThanLoseItsShortEdge() {
    // 3000x280 scaled to 2048 would be 191 pixels tall; the server needs 200.
    #expect(UploadSize.longSide(width: 3000, height: 280, minSide: 200) == 3000)
    #expect(UploadSize.longSide(width: 3000, height: 70, minSide: 64) == 3000)
    // Exactly 200 after scaling leaves no pixel for rounding.
    #expect(UploadSize.longSide(width: 4096, height: 400, minSide: 200) == 4096)
    #expect(UploadSize.longSide(width: 4096, height: 402, minSide: 200) == 2048)
  }

  @Test
  func aPhotoUnderTheMinimumIsRefused() {
    #expect(UploadSize.longSide(width: 150, height: 3000, minSide: 200) == nil)
    #expect(UploadSize.longSide(width: 63, height: 63, minSide: 64) == nil)
  }
}
