import ComposableArchitecture
import SwiftUI

// MARK: - Result

struct PlanResult: View {
  @Bindable var store: StoreOf<PrioritiesFeature>

  var body: some View {
    let data = store.data
    let plan = store.current
    let complexity = data.complexity(of: plan)
    VStack(spacing: 16) {
      if let persona = data.persona(of: plan) {
        PersonaCard(topic: persona, plan: plan, data: data)
      } else {
        IncompleteCard(remaining: store.remaining) {
          store.send(.binding(.set(\.tab, .plan)), animation: .snappy)
        }
      }

      ResultSection(title: "مقارنة بروفايلك الخاص مع", systemImage: "chart.dots.scatter") {
        ScrollView(.horizontal, showsIndicators: false) {
          HStack(spacing: 8) {
            ForEach(data.comparisons, id: \.id) { comparison in
              CategoryChip(title: comparison.title, selected: store.comparison?.id == comparison.id) {
                store.send(.binding(.set(\.comparisonID, comparison.id)), animation: .snappy)
              }
            }
          }
          .padding(.vertical, 2)
        }
        // The card's padding: chips scroll to the card's edge.
        .chipRowBleed(16)
        if let comparison = store.comparison {
          RadarChart(data: data, plan: plan, comparison: comparison)
            .frame(height: 310)
          ComparisonRows(data: data, plan: plan, comparison: comparison)
        }
      }

      ResultSection(title: "مقياس تداخل وتعقيد رؤيتك", systemImage: "point.3.connected.trianglepath.dotted") {
        ComplexityGauge(complexity: complexity)
        if complexity.dependencies.isEmpty {
          Text("قم باختيار \"الملفات الفرعية الأكثر إلحاحاً\" داخل المحاور لتفعيل خريطة الترابط وفك التشابك السوري.")
            .font(.subheadline)
            .foregroundStyle(.secondary)
        }
        ForEach(complexity.dependencies) { dependency in
          DependencyRow(dependency: dependency)
        }
      }

      ShareSection(data: data, plan: plan)
    }
    .padding(.horizontal)
  }
}

struct ResultSection<Content: View>: View {
  let title: String
  let systemImage: String
  @ViewBuilder let content: () -> Content

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Label(title, systemImage: systemImage).font(.headline)
      content()
    }
    .padding(16)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 22))
  }
}

struct IncompleteCard: View {
  let remaining: Int
  let edit: () -> Void

  var body: some View {
    VStack(spacing: 10) {
      Image(systemName: "hourglass").font(.largeTitle).foregroundStyle(.orange)
      Text("بانتظار توزيع النقاط").font(.caption.weight(.bold)).foregroundStyle(.secondary)
      Text("لم تحدد أولوياتك الكبرى بعد").font(.headline).multilineTextAlignment(.center)
      Text("قم بتوزيع نقاط الاهتمام الـ 100 بالكامل واختيار ملفاتك الفرعية للحصول على تصنيفك التوافقي الدقيق ومقارنته بالاستطلاعات الوطنية.")
        .font(.subheadline)
        .foregroundStyle(.secondary)
        .multilineTextAlignment(.center)
      Button("وزّع \(remaining) نقطة متبقية", action: edit).buttonStyle(.bordered)
    }
    .frame(maxWidth: .infinity)
    .padding(20)
    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 22))
  }
}

/// The persona of a finished plan, in its file's colour.
struct PersonaCard: View {
  let topic: Priorities.Topic
  let plan: PrioritiesPlan
  let data: Priorities

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      HStack(alignment: .top) {
        Text(topic.persona.emoji).font(.system(size: 54))
        Spacer()
        Text("\(topic.shortName) · \(plan.points(topic.id)) نقطة")
          .font(.caption.weight(.semibold))
          .padding(.horizontal, 10)
          .padding(.vertical, 5)
          .background(.white.opacity(0.2), in: Capsule())
      }
      Text(topic.persona.tag)
        .font(.caption.weight(.bold))
        .opacity(0.85)
      Text(topic.persona.title)
        .font(.title2.bold())
      Text(topic.persona.desc)
        .font(.subheadline)
        .opacity(0.92)
      // The plan's shape in one strip, largest share first.
      GeometryReader { proxy in
        HStack(spacing: 2) {
          ForEach(data.topics.sorted { plan.points($0.id) > plan.points($1.id) }, id: \.id) { item in
            let share = Double(plan.points(item.id)) / Double(max(data.budget, 1))
            if share > 0 {
              Rectangle().fill(item.id == topic.id ? .white : .white.opacity(0.45))
                .frame(width: max(proxy.size.width * share - 2, 2))
            }
          }
        }
        .clipShape(Capsule())
      }
      .frame(height: 8)
    }
    .foregroundStyle(.white)
    .padding(20)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(
      LinearGradient(colors: [topic.color, topic.color.mix(with: .black, by: 0.35)], startPoint: .topLeading, endPoint: .bottomTrailing),
      in: RoundedRectangle(cornerRadius: 26)
    )
    .shadow(color: topic.color.opacity(0.35), radius: 16, y: 8)
    .accessibilityElement(children: .combine)
  }
}

/// Six axes, one per file: the plan as a filled shape over the chosen
/// profile's outline. Drawn left to right whatever the language, with the
/// labels still in Arabic.
struct RadarChart: View {
  let data: Priorities
  let plan: PrioritiesPlan
  let comparison: Priorities.ComparisonsPayloadPayload

  var body: some View {
    let topics = data.topics
    // The website's radar axis runs to 45, or further when a value does.
    let scale = Double(max(topics.map { max(plan.points($0.id), comparison.points.additionalProperties[$0.id] ?? 0) }.max() ?? 0, 45))
    GeometryReader { proxy in
      let size = min(proxy.size.width, proxy.size.height)
      let center = CGPoint(x: proxy.size.width / 2, y: proxy.size.height / 2)
      let radius = size / 2 - 34
      ZStack {
        // Rings and spokes.
        ForEach(1...4, id: \.self) { ring in
          RadarPolygon(values: Array(repeating: Double(ring) / 4, count: topics.count), center: center, radius: radius)
            .stroke(Color(.separator), lineWidth: 0.5)
        }
        ForEach(topics.indices, id: \.self) { index in
          Path { path in
            path.move(to: center)
            path.addLine(to: RadarPolygon.point(index: index, count: topics.count, value: 1, center: center, radius: radius))
          }
          .stroke(Color(.separator), lineWidth: 0.5)
        }
        // The profile, then the plan over it.
        let theirs = topics.map { Double(comparison.points.additionalProperties[$0.id] ?? 0) / scale }
        RadarPolygon(values: theirs, center: center, radius: radius)
          .stroke(Color.secondary, style: StrokeStyle(lineWidth: 2, dash: [5, 4]))
        let mine = topics.map { Double(plan.points($0.id)) / scale }
        RadarPolygon(values: mine, center: center, radius: radius)
          .fill(Color.accentColor.opacity(0.25))
        RadarPolygon(values: mine, center: center, radius: radius)
          .stroke(Color.accentColor, lineWidth: 2.5)
        ForEach(topics.indices, id: \.self) { index in
          let point = RadarPolygon.point(index: index, count: topics.count, value: 1, center: center, radius: radius + 20)
          Text(topics[index].shortName)
            .font(.caption2.weight(.semibold))
            .foregroundStyle(topics[index].color)
            .environment(\.layoutDirection, .rightToLeft)
            .fixedSize()
            .position(point)
        }
      }
      .animation(.spring(duration: 0.5, bounce: 0.2), value: mineKey)
      .animation(.spring(duration: 0.5, bounce: 0.2), value: comparison.id)
    }
    .environment(\.layoutDirection, .leftToRight)
    .safeAreaInset(edge: .bottom, spacing: 8) {
      HStack(spacing: 14) {
        legend("نقاط موازنتك الحالية", Color.accentColor, dashed: false)
        legend(comparison.title, .secondary, dashed: true)
      }
      .font(.caption2)
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("مخطط يقارن خطتك مع \(comparison.title)")
  }

  private var mineKey: [Int] {
    data.topics.map { plan.points($0.id) }
  }

  private func legend(_ title: String, _ color: Color, dashed: Bool) -> some View {
    HStack(spacing: 4) {
      Capsule()
        .stroke(color, style: StrokeStyle(lineWidth: 2, dash: dashed ? [3, 2] : []))
        .frame(width: 16, height: 4)
      Text(title).foregroundStyle(.secondary)
    }
  }
}

/// A polygon through one value per axis (0…1), the first axis at the top.
struct RadarPolygon: Shape {
  var values: [Double]
  let center: CGPoint
  let radius: CGFloat

  var animatableData: AnimatableVector {
    get { AnimatableVector(values) }
    set { values = newValue.values }
  }

  static func point(index: Int, count: Int, value: Double, center: CGPoint, radius: CGFloat) -> CGPoint {
    let angle = -Double.pi / 2 + Double(index) / Double(max(count, 1)) * 2 * .pi
    return CGPoint(x: center.x + cos(angle) * radius * value, y: center.y + sin(angle) * radius * value)
  }

  func path(in _: CGRect) -> Path {
    var path = Path()
    for index in values.indices {
      let point = Self.point(index: index, count: values.count, value: min(max(values[index], 0), 1), center: center, radius: radius)
      if index == 0 {
        path.move(to: point)
      } else {
        path.addLine(to: point)
      }
    }
    path.closeSubpath()
    return path
  }
}

/// An animatable list of numbers, so the radar's shape morphs between plans.
struct AnimatableVector: VectorArithmetic {
  var values: [Double]

  init(_ values: [Double]) {
    self.values = values
  }

  static var zero: AnimatableVector {
    AnimatableVector([])
  }

  static func + (lhs: AnimatableVector, rhs: AnimatableVector) -> AnimatableVector {
    combine(lhs, rhs, +)
  }

  static func - (lhs: AnimatableVector, rhs: AnimatableVector) -> AnimatableVector {
    combine(lhs, rhs, -)
  }

  mutating func scale(by rhs: Double) {
    values = values.map { $0 * rhs }
  }

  var magnitudeSquared: Double {
    values.reduce(0) { $0 + $1 * $1 }
  }

  private static func combine(_ lhs: AnimatableVector, _ rhs: AnimatableVector, _ operation: (Double, Double) -> Double) -> AnimatableVector {
    let count = max(lhs.values.count, rhs.values.count)
    return AnimatableVector((0..<count).map { index in
      operation(index < lhs.values.count ? lhs.values[index] : 0, index < rhs.values.count ? rhs.values[index] : 0)
    })
  }
}

/// Your points against the profile's, per file, with the difference.
struct ComparisonRows: View {
  let data: Priorities
  let plan: PrioritiesPlan
  let comparison: Priorities.ComparisonsPayloadPayload

  var body: some View {
    VStack(spacing: 8) {
      ForEach(data.topics, id: \.id) { topic in
        let mine = plan.points(topic.id)
        let theirs = comparison.points.additionalProperties[topic.id] ?? 0
        let delta = mine - theirs
        HStack(spacing: 8) {
          Text(topic.emoji)
          Text(topic.shortName).font(.subheadline)
          Spacer()
          Text("\(mine)").font(.subheadline.weight(.semibold).monospacedDigit()).foregroundStyle(topic.color)
          Text("مقابل \(theirs)").font(.caption.monospacedDigit()).foregroundStyle(.secondary)
          Text(delta == 0 ? "=" : delta > 0 ? "+\(delta)" : "\(delta)")
            .font(.caption.weight(.bold).monospacedDigit())
            .frame(minWidth: 34)
            .padding(.vertical, 2)
            .background((delta >= 0 ? Color.green : Color.red).opacity(delta == 0 ? 0 : 0.15), in: Capsule())
            .foregroundStyle(delta == 0 ? Color.secondary : delta > 0 ? Color.green : Color.red)
        }
        .accessibilityElement(children: .combine)
      }
    }
  }
}

/// How tangled the plan is, as a half-circle gauge with its level.
struct ComplexityGauge: View {
  let complexity: Priorities.Complexity

  var body: some View {
    let color: Color = complexity.dependencies.isEmpty ? .secondary : complexity.value >= 70 ? .red : complexity.value >= 35 ? .orange : .green
    VStack(spacing: 10) {
      ZStack(alignment: .bottom) {
        HalfArc()
          .stroke(Color(.tertiarySystemFill), style: StrokeStyle(lineWidth: 16, lineCap: .round))
        HalfArc()
          .trim(from: 0, to: Double(complexity.value) / 100)
          .stroke(color.gradient, style: StrokeStyle(lineWidth: 16, lineCap: .round))
        VStack(spacing: 0) {
          Text("\(complexity.value)")
            .font(.system(size: 38, weight: .bold, design: .rounded).monospacedDigit())
            .contentTransition(.numericText(value: Double(complexity.value)))
          Text("من 100").font(.caption).foregroundStyle(.secondary)
        }
      }
      // The arc fills left to right in any language.
      .environment(\.layoutDirection, .leftToRight)
      .frame(width: 200, height: 108)
      .animation(.spring(duration: 0.6), value: complexity.value)

      Text(complexity.label).font(.headline).foregroundStyle(color)
      Text(complexity.explanation)
        .font(.subheadline)
        .foregroundStyle(.secondary)
        .multilineTextAlignment(.center)
    }
    .frame(maxWidth: .infinity)
    .accessibilityElement(children: .combine)
  }
}

/// The top half of a circle, from the left end to the right end, sitting on
/// the bottom edge of its frame.
struct HalfArc: Shape {
  func path(in rect: CGRect) -> Path {
    let inset: CGFloat = 8
    let radius = min(rect.width / 2, rect.height) - inset
    var path = Path()
    path.addArc(
      center: CGPoint(x: rect.midX, y: rect.maxY - inset),
      radius: radius,
      startAngle: .degrees(180),
      endAngle: .degrees(0),
      clockwise: false
    )
    return path
  }
}

struct DependencyRow: View {
  let dependency: Priorities.Dependency

  var body: some View {
/// One chosen sub-file, and, when it depends on others, whether they are
/// chosen too, in the website's words.
    let color: Color = dependency.isFulfilled ? .green : .orange
    VStack(alignment: .leading, spacing: 8) {
      HStack(alignment: .firstTextBaseline, spacing: 8) {
        Text(dependency.subFile.name).font(.subheadline.weight(.semibold))
        Spacer(minLength: 0)
        Text(dependency.topic.shortName).font(.caption.weight(.bold)).foregroundStyle(dependency.topic.color)
      }
      if let warning = dependency.warning {
        VStack(alignment: .leading, spacing: 4) {
          Label(
            dependency.isFulfilled ? "تكامل مثالي واستيفاء العلاقة:" : "عقبة وعلاقة حرجة غير مستوفاة:",
            systemImage: dependency.isFulfilled ? "checkmark.circle.fill" : "exclamationmark.circle.fill"
          )
          .font(.caption.weight(.bold))
          .foregroundStyle(color)
          Text(dependency.isFulfilled ? "خيارك منسجم ومدروس، المتطلبات المتبادلة للتطبيق جاهزة تقنياً وأمنياً." : warning)
            .font(.caption)
          if !dependency.isFulfilled {
            Text("يتطلب تفعيل: \(dependency.missing.map(\.name).joined(separator: "، "))")
              .font(.caption.weight(.bold))
              .foregroundStyle(color)
          }
        }
      }
    }
    .padding(12)
    .frame(maxWidth: .infinity, alignment: .leading)
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(color.opacity(0.1), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    .background(Color(.tertiarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    .accessibilityElement(children: .combine)
  }
}

/// Share the plan as the website's link, or as an image of the persona card.
struct ShareSection: View {
  let data: Priorities
  let plan: PrioritiesPlan
  @State private var image: Image?
  @Environment(\.colorScheme) private var colorScheme

  var body: some View {
    let url = data.shareURL(for: plan)
    VStack(spacing: 10) {
      ShareLink(item: url, preview: SharePreview("أولوياتي لسوريا", image: image ?? Image(systemName: "list.number"))) {
        Label("شارك رابط خطتك", systemImage: "link")
          .font(.headline)
          .frame(maxWidth: .infinity)
      }
      .buttonStyle(.borderedProminent)
      .labelStyle(.titleAndIcon)
      .controlSize(.large)
      if let image {
        ShareLink(item: image, preview: SharePreview("أولوياتي لسوريا", image: image)) {
          Label("شارك كصورة", systemImage: "photo")
            .font(.headline)
            .frame(maxWidth: .infinity)
        }
        .buttonStyle(.bordered)
        .labelStyle(.titleAndIcon)
        .controlSize(.large)
      }
      Text("الرابط يفتح خطتك نفسها على الموقع. لا تُرسل خطتك إلى أي خادم.")
        .font(.caption)
        .foregroundStyle(.secondary)
        .multilineTextAlignment(.center)
    }
    .task(id: plan) { render() }
  }

  @MainActor
  private func render() {
    guard let persona = data.persona(of: plan) else {
      image = nil
      return
    }
    let card = PersonaCard(topic: persona, plan: plan, data: data)
      .frame(width: 380)
      .padding(20)
      .background(Color(.systemBackground))
      .environment(\.layoutDirection, .rightToLeft)
      .environment(\.colorScheme, colorScheme)
    let renderer = ImageRenderer(content: card)
    renderer.scale = 3
    image = renderer.uiImage.map { Image(uiImage: $0) }
  }
}
