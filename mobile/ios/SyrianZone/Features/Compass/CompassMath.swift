import Foundation

/// The arithmetic behind the compass's drawings and its statistics, as the
/// website does it (`AxisBars`, `CompassCanvas`, `CompassShareCard`,
/// `QuestionAverage`). Positions are fractions measured from the physical
/// left and top, so the views lay them out left to right.
enum CompassMath {
  /// Below this many answers the website withholds a question's average.
  static let minimumResponses = 5

  /// The filled part of an axis bar, from the centre toward the person's
  /// side: where it starts and how wide it is, both 0...1 of the bar. A
  /// mirrored axis draws its `right` pole on the physical left.
  static func axisFill(_ value: Double, mirrored: Bool) -> (start: Double, width: Double) {
    let width = min(abs(value), 1) / 2
    return ((value >= 0) == mirrored ? 0.5 - width : 0.5, width)
  }

  /// The person on the plane: federal (+1) on the physical left, civil
  /// liberty (+1) at the top. Nil unless both axes have an answer.
  static func planePoint(centralFederal: Double?, authLib: Double?) -> (x: Double, y: Double)? {
    guard let centralFederal, let authLib else { return nil }
    return ((1 - centralFederal) / 2, (1 - authLib) / 2)
  }

  /// The answered axes, the strongest lean first. Ties keep the quiz's axis
  /// order, as the website's stable sort does.
  static func leaningAxes(_ scores: [String: Double?], order: [String]) -> [(id: String, value: Double)] {
    let answered: [(id: String, value: Double)] = order.compactMap { id in
      guard let value = scores[id] ?? nil else { return nil }
      return (id, value)
    }
    return answered.indices
      .sorted { a, b in
        let (left, right) = (abs(answered[a].value), abs(answered[b].value))
        return left == right ? a < b : left > right
      }
      .map { answered[$0] }
  }

  /// The mean answer, -2...2, from the counts of the answers -2...+2. Nil
  /// when nobody answered.
  static func meanAnswer(_ counts: [Int]) -> Double? {
    let total = counts.reduce(0, +)
    guard total > 0 else { return nil }
    return Double(counts.enumerated().reduce(0) { $0 + $1.element * ($1.offset - 2) }) / Double(total)
  }

  /// A score as the website prints it: two decimals, and a plus sign when positive.
  static func signed(_ value: Double) -> String {
    (value > 0 ? "+" : "") + String(format: "%.2f", value)
  }

  /// A part of a total as a whole percentage, 0 when the total is empty.
  static func percent(_ part: Double, of total: Double) -> Int {
    total > 0 ? Int((part / total * 100).rounded()) : 0
  }
}
