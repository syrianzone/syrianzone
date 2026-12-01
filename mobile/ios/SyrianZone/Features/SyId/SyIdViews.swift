import Nuke
import NukeUI
import SwiftUI

// MARK: - Page

/// A page of the section: a list that opens on the part a link names
/// (`/syid#fonts`), or at the top.
struct SyIdList<Content: View>: View {
  let anchor: String?
  @ViewBuilder let content: () -> Content

  var body: some View {
    ScrollViewReader { proxy in
      List(content: content)
        // By `id`: on a wide window a second link changes this screen in place.
        .task(id: anchor) {
          if let anchor {
            proxy.scrollTo(anchor, anchor: .top)
          }
        }
    }
  }
}

// MARK: - Copying

/// Copies `value` when tapped, with a haptic, and tells its label for two
/// seconds that it did.
struct SyIdCopyButton<Label: View>: View {
  let value: String
  @ViewBuilder let label: (_ copied: Bool) -> Label
  @State private var copied = false

  var body: some View {
    Button {
      UIPasteboard.general.string = value
      UIAccessibility.post(notification: .announcement, argument: "نُسخ \(value)")
      copied = true
    } label: {
      label(copied)
    }
    .sensoryFeedback(.success, trigger: copied) { _, copied in copied }
    .animation(.easeOut(duration: 0.2), value: copied)
    .task(id: copied) {
      guard copied else { return }
      try? await Task.sleep(for: .seconds(2))
      copied = false
    }
  }
}

/// A colour with its codes written on it; a tap on a code copies it.
struct SyIdSwatch: View {
  let hex: String
  let values: [String]

  var body: some View {
    VStack(spacing: 0) {
      ForEach(values, id: \.self) { value in
        SyIdCopyButton(value: value) { copied in
          HStack(spacing: 4) {
            Text(value)
              .font(.caption2.monospaced().weight(.semibold))
              .lineLimit(2)
              .minimumScaleFactor(0.8)
            Spacer(minLength: 0)
            Image(systemName: copied ? "checkmark" : "doc.on.doc")
              .font(.caption2)
              .accessibilityHidden(true)
          }
          .frame(minHeight: 44)
          .contentShape(.rect)
          .foregroundStyle(SyIdColor.isLight(hex) ? Color.black : Color.white)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("نسخ كود اللون \(value)")
      }
    }
    .padding(.horizontal, 8)
    .padding(.vertical, 4)
    // Colour codes read left to right, whatever the page's direction.
    .environment(\.layoutDirection, .leftToRight)
    .background(Color(hex: hex) ?? .gray, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(Color(.separator)))
  }
}

// MARK: - Links and pictures

/// A row that opens a link: a file on the website (the default glyph), a
/// shop, a source.
struct SyIdLinkRow: View {
  let title: String
  /// File names and sizes, read left to right.
  var detail: String?
  var systemImage = "arrow.down.circle"
  let url: URL?

  var body: some View {
    if let url {
      Link(destination: url) {
        HStack(spacing: 12) {
          VStack(alignment: .leading, spacing: 2) {
            Text(title)
              .foregroundStyle(Color.primary)
              .multilineTextAlignment(.leading)
            if let detail {
              Text(detail)
                .font(.caption.monospaced())
                .foregroundStyle(.secondary)
                .environment(\.layoutDirection, .leftToRight)
            }
          }
          Spacer(minLength: 0)
          Image(systemName: systemImage).accessibilityHidden(true)
        }
      }
    }
  }
}

/// One of the website's own pictures, loaded by URL into the space its size
/// reserves, so the row doesn't jump when it arrives.
struct SyIdPicture: View {
  let path: String
  let width: Double
  let height: Double
  let alt: String

  var body: some View {
    Color.clear
      .aspectRatio(width / height, contentMode: .fit)
      .overlay {
        LazyImage(request: Site.url(path).map {
          // Some of them are 4K: decode no more than a phone can show.
          ImageRequest(url: $0, processors: [.resize(size: CGSize(width: 640, height: 640), contentMode: .aspectFit)])
        }) { state in
          if let image = state.image {
            image.resizable().scaledToFit()
          } else {
            Image(systemName: "photo").foregroundStyle(.tertiary)
          }
        }
      }
      .frame(maxWidth: .infinity)
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(alt)
      .accessibilityAddTraits(.isImage)
  }
}

extension SyIdPicture {
  init(_ picture: SyIdData.Picture) {
    self.init(path: picture.path, width: picture.width, height: picture.height, alt: picture.altAr)
  }
}

// MARK: - Flag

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
      let label = { (value: Double) -> Text in
        Text(verbatim: "\(Int(value))").font(.caption2.monospacedDigit()).foregroundStyle(.secondary)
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

// MARK: - Questions

struct SyIdQuestions: View {
  let title: String
  let questions: [SyIdData.Question]

  var body: some View {
    Section(title) {
      ForEach(questions) { question in
        DisclosureGroup {
          Text(question.answerAr).foregroundStyle(.secondary)
        } label: {
          Text(question.questionAr).font(.body.weight(.medium))
        }
      }
    }
  }
}
