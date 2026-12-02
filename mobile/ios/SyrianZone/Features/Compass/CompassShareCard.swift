import SwiftUI

/// The result as an image to share, as the website's `CompassShareCard`
/// draws it: the spectrum as the headline, then the four axes the result
/// leans on most.
struct CompassShareCard: View {
  let spectrum: CompassData.Spectrum?
  let axes: [String: Double?]

  var body: some View {
    let engine = CompassEngine.shared
    let leaning = CompassMath.leaningAxes(axes, order: engine.axisIDs).prefix(4).map(\.id)
    let shown = (leaning.isEmpty ? Array(engine.axisIDs.prefix(4)) : leaning)
      .compactMap { id in engine.data.axes.first { $0.id == id } }
    VStack(alignment: .leading, spacing: 16) {
      Label("نتيجتي في البوصلة", systemImage: CompassSymbols.spectrum(spectrum?.icon))
        .font(.subheadline.bold())
        .foregroundStyle(.tint)
      Text(spectrum?.name ?? "نتيجتي السياسية").font(.largeTitle.bold())
      if let short = spectrum?.short {
        Text(short).font(.subheadline).foregroundStyle(.secondary)
      }
      Text("أبرز المحاور").font(.caption.bold()).foregroundStyle(.secondary)
      ForEach(shown) { axis in
        CompassAxisBar(axis: axis, value: axes[axis.id] ?? nil)
      }
      Divider()
      HStack {
        Text("بوصلة سوريا").bold()
        Spacer()
        Text(verbatim: "syrian.zone/compass")
      }
      .font(.caption)
      .foregroundStyle(.secondary)
    }
  }
}
