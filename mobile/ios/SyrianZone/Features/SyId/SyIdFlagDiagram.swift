import SwiftUI

/// The flag on its grid with the measures around it, as the web's diagram
/// lays them out: the whole and the star centres above, the stripes after,
/// the stars and their gaps below, a star's height before.
struct SyIdFlagDiagram: View {
  let flag: SyIdData.Flag

  /// The web's star, in a 100 by 95 box.
  private static let star: [(x: Double, y: Double)] = [
    (50, 0),
    (61.2, 36.2),
    (100, 36.2),
    (69.1, 58.8),
    (79.4, 95),
    (50, 72.5),
    (20.6, 95),
    (30.9, 58.8),
    (0, 36.2),
    (38.8, 36.2)
  ]

  /// Grid units kept free around the flag for the measures.
  private static let margin = (before: 3.4, above: 5.2, after: 5.2, below: 3.4)

  /// The dimension lines: each runs along the flag through `marks`, at
  /// `across` on the other axis, with every span's length written beside it.
  private var runs: [(marks: [Double], across: Double, horizontal: Bool)] {
    let specs = flag.specs
    let stars = [specs.starSideMargin, specs.starSize, specs.starGap, specs.starSize, specs.starGap, specs.starSize, specs.starSideMargin]
      .reduce(into: [0.0]) { marks, span in marks.append((marks.last ?? 0) + span) }
    let star = [(specs.gridHeight - specs.starSize) / 2, (specs.gridHeight + specs.starSize) / 2]
    return [
      ((0...4).map { Double($0) * specs.gridWidth / 4 }, -3, true),
      (stars, specs.gridHeight + 3, true),
      ((0...3).map { Double($0) * specs.stripeHeight }, specs.gridWidth + 3, false),
      (star, -3, false)
    ]
  }

  var body: some View {
    let specs = flag.specs
    let width = specs.gridWidth
    let height = specs.gridHeight
    Canvas { context, size in
      let unit = Double(size.width) / (Self.margin.before + width + Self.margin.after)
      context.translateBy(x: Self.margin.before * unit, y: Self.margin.above * unit)
      // Sized from the drawing, not from Dynamic Type: a number has less than
      // two units of room, and the diagram's label says the measures aloud.
      let label = { (value: Double) -> Text in
        Text(verbatim: "\(Int(value))").font(.system(size: 1.5 * unit).monospacedDigit()).foregroundStyle(.secondary)
      }

      for (index, stripe) in flag.colors.prefix(3).enumerated() {
        let rect = CGRect(x: 0, y: Double(index) * specs.stripeHeight * unit, width: width * unit, height: specs.stripeHeight * unit)
        context.fill(Path(rect), with: .color(Color(hex: stripe.hex) ?? .clear))
      }
      // As tall as the spec says, and as wide as the star's own shape makes it.
      let starUnit = specs.starSize / 95 * unit
      for center in (1...3).map({ Double($0) * width / 4 * unit }) {
        var star = Path()
        star.addLines(Self.star.map { CGPoint(x: center + ($0.x - 50) * starUnit, y: height / 2 * unit + ($0.y - 47.5) * starUnit) })
        star.closeSubpath()
        context.fill(star, with: .color(flag.colors.last.flatMap { Color(hex: $0.hex) } ?? .clear))
      }
      context.stroke(Path(CGRect(x: 0, y: 0, width: width * unit, height: height * unit)), with: .color(Color(.separator)), lineWidth: 1)

      var lines = Path()
      for run in runs {
        // Ticks and numbers sit between the line and the flag.
        let inward: Double = run.across < 0 ? 1 : -1
        let point = { (along: Double, across: Double) in
          run.horizontal ? CGPoint(x: along * unit, y: across * unit) : CGPoint(x: across * unit, y: along * unit)
        }
        lines.move(to: point(run.marks[0], run.across))
        lines.addLine(to: point(run.marks[run.marks.count - 1], run.across))
        for mark in run.marks {
          lines.move(to: point(mark, run.across))
          lines.addLine(to: point(mark, run.across + inward * 0.8))
        }
        for (start, end) in zip(run.marks, run.marks.dropFirst()) {
          context.draw(label(end - start), at: point((start + end) / 2, run.across + inward * 1.7))
        }
      }
      context.stroke(lines, with: .color(.secondary), lineWidth: 1)
      context.draw(label(width), at: CGPoint(x: width / 2 * unit, y: -4.3 * unit))
      context.draw(label(height), at: CGPoint(x: (width + 4.3) * unit, y: height / 2 * unit))
    }
    .aspectRatio(
      (Self.margin.before + width + Self.margin.after) / (Self.margin.above + height + Self.margin.below),
      contentMode: .fit
    )
    // A drawing with sides, not text: it must not mirror.
    .environment(\.layoutDirection, .leftToRight)
    .accessibilityLabel(specs.diagramAriaLabelAr)
    .accessibilityAddTraits(.isImage)
  }
}
