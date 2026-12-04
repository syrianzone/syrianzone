@testable import SyrianZone
import ComposableArchitecture
import Foundation
import Testing

/// The chart screen's reducer: each change lands in the chart kept on the
/// device, and the dot sheet closes when its dot goes.
@MainActor
@Suite(.serialized)
struct AlignmentFeatureTests {
  typealias Dot = AlignmentChart.Dot

  private func makeStore(_ chart: AlignmentChart = AlignmentChart()) -> TestStoreOf<AlignmentFeature> {
    Shared(.alignmentChart).withLock { $0 = chart }
    return TestStore(initialState: AlignmentFeature.State()) {
      AlignmentFeature()
    } withDependencies: {
      // At the epoch the clock gives 0, so the ids count 1, 2, 3.
      $0.date.now = Date(timeIntervalSince1970: 0)
    }
  }

  @Test
  func aTapAddsADotThatTheSheetRenamesAndRemoves() async {
    let store = makeStore()
    await store.send(.chartTapped(x: 0.25, y: 0.75)) {
      $0.$chart.withLock { $0.dots = [Dot(id: 1, x: 0.25, y: 0.75, color: "#f44336", name: "نقطة 1")] }
    }
    await store.send(.addAtCenterTapped) {
      $0.$chart.withLock { $0.dots.append(Dot(id: 2, x: 0.5, y: 0.5, color: "#4caf50", name: "نقطة 2")) }
    }
    await store.send(.dotTapped(1)) {
      $0.editing = 1
    }
    await store.send(.dotRenamed(1, "أنا")) {
      $0.$chart.withLock { $0.dots[0].name = "أنا" }
    }
    await store.send(.dotColored(1, "#2196f3")) {
      $0.$chart.withLock { $0.dots[0].color = "#2196f3" }
    }
    await store.send(.dotColored(1, "blue"))
    await store.send(.dotRemoved(1)) {
      $0.$chart.withLock { chart in chart.dots.removeAll { $0.id == 1 } }
      $0.editing = nil
    }
  }

  @Test
  func aDragMovesTheDotInsideTheChart() async {
    let store = makeStore(AlignmentChart(dots: [Dot(id: 4, x: 0.5, y: 0.5, color: "#f44336", name: "أنا")]))
    await store.send(.dotMoved(4, x: 0.8, y: -0.3)) {
      $0.$chart.withLock {
        $0.dots[0].x = 0.8
        $0.dots[0].y = 0
      }
    }
    await store.send(.dotTapped(4)) {
      $0.editing = 4
    }
    await store.send(.editingClosed) {
      $0.editing = nil
    }
  }

  /// iPad can show the chart in two windows that share it. A sheet whose
  /// dot goes in the other window closes, and does not stay open on an id
  /// that a new dot could take.
  @Test
  func theSheetClosesWhenItsDotGoesInAnotherWindow() async {
    let store = makeStore(AlignmentChart(dots: [Dot(id: 3, x: 0.5, y: 0.5, color: "#f44336", name: "أنا")]))
    store.exhaustivity = .off
    await store.send(.dotTapped(3))
    await store.send(.dotsChanged)
    #expect(store.state.editing == 3)
    // The other window removes the dot.
    Shared(.alignmentChart).withLock { $0.dots = [] }
    await store.send(.dotsChanged)
    #expect(store.state.editing == nil)
  }

  @Test
  func clearingRemovesTheDotsAndKeepsAxesAndColours() async {
    let store = makeStore(AlignmentChart(dots: [
      Dot(id: 1, x: 0.2, y: 0.2, color: "#f44336", name: "أ"),
      Dot(id: 2, x: 0.8, y: 0.8, color: "#4caf50", name: "ب")
    ]))
    await store.send(.axisRenamed(.left, "يسار")) {
      $0.$chart.withLock { $0.axes.left = "يسار" }
    }
    await store.send(.quadrantColored(.bottomRight, "#000000")) {
      $0.$chart.withLock { $0.colors.bottomRight = "#000000" }
    }
    await store.send(.quadrantColored(.bottomRight, "black"))
    await store.send(.dotTapped(2)) {
      $0.editing = 2
    }
    await store.send(.allDotsRemoved) {
      $0.$chart.withLock { $0.dots = [] }
      $0.editing = nil
    }
  }
}
