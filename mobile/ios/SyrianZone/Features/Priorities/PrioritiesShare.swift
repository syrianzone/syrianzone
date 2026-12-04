import SwiftUI

// MARK: - Share

/// Shares a finished plan as the website does: the card as an image, the
/// summary text, and the link that opens the same plan on the website.
struct ShareSection: View {
  let data: Priorities
  let plan: PrioritiesPlan
  @State private var image: Image?
  @Environment(\.colorScheme) private var colorScheme

  var body: some View {
    let title = data.persona(of: plan)?.persona.title ?? "أولوياتي لمستقبل سوريا"
    ResultSection(title: "تصدير البطاقة ومشاركة الرؤية", systemImage: "square.and.arrow.up") {
      Text("انشر بروفايلك الفريد بصورة مخصصة كستوري إنستغرام أو شارك الرابط.")
        .font(.subheadline)
        .foregroundStyle(.secondary)
      VStack(spacing: 8) {
        if let image {
          ShareLink(item: image, preview: SharePreview(title, image: image)) {
            Label("مشاركة بطاقة الأولويات", systemImage: "photo")
              .font(.headline)
              .frame(maxWidth: .infinity)
          }
          .buttonStyle(.borderedProminent)
        }
        ShareLink(item: data.summary(of: plan)) {
          Label("مشاركة ملخص الأولويات للنشر", systemImage: "text.quote")
            .frame(maxWidth: .infinity)
        }
        .buttonStyle(.bordered)
        ShareLink(item: data.shareURL(for: plan), preview: SharePreview(title, image: image ?? Image(systemName: "list.number"))) {
          Label("مشاركة رابط البروفايل الذكي", systemImage: "link")
            .frame(maxWidth: .infinity)
        }
        .buttonStyle(.bordered)
      }
      .labelStyle(.titleAndIcon)
      .controlSize(.large)
      Text("الرابط يفتح خطتك نفسها على الموقع. خطتك كاملة داخل الرابط، فكل من يفتحه يراها.")
        .font(.caption)
        .foregroundStyle(.secondary)
    }
    .task(id: plan) { render() }
  }

  @MainActor
  private func render() {
    // The card is a picture of a fixed size, so its text keeps one size.
    let card = PrioritiesShareCard(data: data, plan: plan)
      .environment(\.layoutDirection, .rightToLeft)
      .environment(\.colorScheme, colorScheme)
      .environment(\.dynamicTypeSize, .large)
    let renderer = ImageRenderer(content: card)
    renderer.scale = 3
    image = renderer.uiImage.map { Image(uiImage: $0) }
  }
}

// MARK: - Card

/// The website's «أولويات سوريا» share card (`PrioritiesShareCard.tsx`) in its
/// story format: the persona, the plan as a radar, and the top three files.
struct PrioritiesShareCard: View {
  let data: Priorities
  let plan: PrioritiesPlan

  /// The story frame's width less its side insets, as on the website.
  private let contentWidth: CGFloat = 308

  var body: some View {
    VStack(alignment: .leading, spacing: 18) {
      HStack(spacing: 12) {
        Text("المساحة السورية").font(.headline)
        Rectangle().fill(Color(.separator)).frame(width: 1, height: 20)
        Text("أولويات سوريا").font(.footnote.weight(.bold)).foregroundStyle(.secondary)
      }
      Spacer(minLength: 0)
      VStack(alignment: .leading, spacing: 6) {
        Text("أولوياتي لسوريا").font(.footnote.weight(.bold)).foregroundStyle(.tint)
        Text(data.persona(of: plan)?.persona.title ?? "أولوياتي لمستقبل سوريا").font(.title2.bold())
      }
      ShareCardRadar(data: data, plan: plan)
        .frame(width: 184, height: 184)
        .frame(maxWidth: .infinity)
      VStack(spacing: 0) {
        ForEach(Array(data.topThree(of: plan).enumerated()), id: \.element.id) { index, topic in
          let points = plan.points(topic.id)
          VStack(spacing: 7) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
              Text("\(index + 1)").font(.caption.bold()).foregroundStyle(.secondary).frame(width: 12)
              Text(topic.name).font(.footnote.bold()).lineLimit(2)
              Spacer(minLength: 10)
              Text("\(points)%").font(.system(.title3, design: .rounded).bold()).foregroundStyle(.tint)
            }
            Capsule()
              .fill(Color(.tertiarySystemFill))
              .frame(height: 6)
              .overlay(alignment: .leading) {
                Capsule().fill(.tint).frame(width: contentWidth * Double(points) / 100)
              }
          }
          .padding(.vertical, 8)
          .overlay(alignment: .top) { Divider() }
        }
      }
      Spacer(minLength: 0)
      HStack {
        Spacer()
        Text("syrian.zone/priorities").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
      }
      .padding(.top, 12)
      .overlay(alignment: .top) { Divider() }
    }
    .padding(EdgeInsets(top: 30, leading: 26, bottom: 24, trailing: 26))
    .frame(width: contentWidth + 52, height: 640)
    .background(Color(.systemBackground))
  }
}

/// The card's radar: each file's share of the largest one, so that a spread
/// plan still reads.
private struct ShareCardRadar: View {
  let data: Priorities
  let plan: PrioritiesPlan

  var body: some View {
    let topics = data.topics
    let largest = Double(max(1, topics.map { plan.points($0.id) }.max() ?? 0))
    let values = topics.map { Double(plan.points($0.id)) / largest }
    let center = CGPoint(x: 92, y: 92)
    let radius: CGFloat = 58
    ZStack {
      ForEach([0.5, 1], id: \.self) { ring in
        RadarPolygon(values: Array(repeating: ring, count: topics.count), center: center, radius: radius)
          .stroke(Color(.separator), lineWidth: 1)
      }
      ForEach(topics.indices, id: \.self) { index in
        Path { path in
          path.move(to: center)
          path.addLine(to: RadarPolygon.point(index: index, count: topics.count, value: 1, center: center, radius: radius))
        }
        .stroke(Color(.separator), lineWidth: 1)
      }
      RadarPolygon(values: values, center: center, radius: radius).fill(.tint.opacity(0.16))
      RadarPolygon(values: values, center: center, radius: radius).stroke(.tint, style: StrokeStyle(lineWidth: 2, lineJoin: .round))
      ForEach(topics.indices, id: \.self) { index in
        RoundedRectangle(cornerRadius: 2)
          .fill(.tint)
          .frame(width: 7, height: 7)
          .position(RadarPolygon.point(index: index, count: topics.count, value: values[index], center: center, radius: radius))
        // The website's card calls the housing file «الإعمار».
        Text(topics[index].id == "housing" ? "الإعمار" : topics[index].shortName)
          .font(.caption2.weight(.semibold))
          .foregroundStyle(.secondary)
          .fixedSize()
          .environment(\.layoutDirection, .rightToLeft)
          .position(RadarPolygon.point(index: index, count: topics.count, value: 1, center: center, radius: radius + 18))
      }
    }
    // Geometry, so it does not mirror.
    .environment(\.layoutDirection, .leftToRight)
    .accessibilityHidden(true)
  }
}
