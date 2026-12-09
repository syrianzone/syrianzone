@testable import SyrianZone
import SwiftUI
import Testing

/// The stamps reach the app as path descriptions written by a script. A
/// description `Path` cannot read draws nothing, so nothing else would notice.
struct SyIdStampsTests {
  @Test
  func everyGovernorateHasAStamp() {
    #expect(SyIdStamps.shared.stamps.map(\.id).sorted() == GovernorateFacts.all.map(\.id).sorted())
  }

  @Test
  func everyLayerIsAPathInsideTheStamp() {
    let data = SyIdStamps.shared
    // Half a stroke of room: outlines are 1.6 wide.
    let box = CGRect(x: 0, y: 0, width: data.width, height: data.height).insetBy(dx: -1, dy: -1)
    for layer in data.frame + data.stamps.flatMap(\.layers) {
      let path = Path(layer.d)
      #expect(path.map { !$0.isEmpty && box.contains($0.boundingRect) } == true, "\(layer.d.prefix(40))")
      if let clip = layer.clip {
        #expect(Path(clip) != nil)
      }
    }
  }
}
