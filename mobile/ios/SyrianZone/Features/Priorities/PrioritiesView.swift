import Charts
import ComposableArchitecture
import SwiftUI

// MARK: - Screen

struct PrioritiesView: View {
  @Bindable var store: StoreOf<PrioritiesFeature>

  var body: some View {
    ScrollView {
      VStack(spacing: 20) {
        if store.sharedPlan != nil {
          SharedPlanBanner(store: store)
        }

        BudgetRing(data: store.data, plan: store.current, limitHits: store.limitHits)
          .padding(.top, 4)

        Picker("العرض", selection: $store.tab) {
          Text("خطتك").tag(PrioritiesFeature.Tab.plan)
          Text("النتيجة").tag(PrioritiesFeature.Tab.result)
        }
        .pickerStyle(.segmented)
        .padding(.horizontal)

        switch store.tab {
        case .plan:
          PlanEditor(store: store)
            .transition(.move(edge: .leading).combined(with: .opacity))
        case .result:
          PlanResult(store: store)
            .transition(.move(edge: .trailing).combined(with: .opacity))
        }
      }
      .padding(.bottom, 24)
      .animation(.snappy, value: store.tab)
    }
    .background(Color(.systemGroupedBackground))
    .safeAreaInset(edge: .bottom) {
      if store.tab == .plan, store.sharedPlan == nil {
        PlanBar(store: store)
      }
    }
    .overlay(alignment: .top) {
      if let notice = store.notice {
        NoticeToast(text: notice) { store.send(.dismissNotice, animation: .snappy) }
          .padding(.horizontal)
          .transition(.move(edge: .top).combined(with: .opacity))
      }
    }
    .animation(.snappy, value: store.notice)
    .sensoryFeedback(.warning, trigger: store.limitHits)
    .onChange(of: store.limitHits) {
      // The slider's value does not change, so VoiceOver must hear why, as
      // the website's status region says it.
      if let notice = store.notice {
        AccessibilityNotification.Announcement(notice).post()
      }
    }
    .toolbar {
      ToolbarItem(placement: .primaryAction) {
        Button("إعادة تعيين كافة النقاط والخيارات", systemImage: "arrow.counterclockwise") {
          store.send(.resetTapped, animation: .snappy)
        }
        .disabled(store.sharedPlan != nil || (store.plan.total == 0 && store.plan.subFiles.isEmpty))
      }
    }
    .navigationTitle("أولويات سوريا")
    .navigationBarTitleDisplayMode(.inline)
    .task { await store.send(.task).finish() }
  }
}

// MARK: - Budget ring

/// The 100 points as a ring: each file's share in its colour, what's left in
/// grey, and the points left (or a tick) in the middle.
struct BudgetRing: View {
  let data: Priorities
  let plan: PrioritiesPlan
  let limitHits: Int
  @State private var shake = 0.0

  var body: some View {
    let remaining = data.budget - plan.total
    ZStack {
      Chart {
        ForEach(data.topics, id: \.id) { topic in
          SectorMark(
            angle: .value("النقاط", plan.points(topic.id)),
            innerRadius: .ratio(0.7),
            angularInset: 1.5
          )
          .cornerRadius(4)
          .foregroundStyle(topic.color.gradient)
        }
        SectorMark(angle: .value("المتبقي", remaining), innerRadius: .ratio(0.7), angularInset: 1.5)
          .cornerRadius(4)
          .foregroundStyle(Color(.tertiarySystemFill))
      }
      .chartLegend(.hidden)
      .animation(.spring(duration: 0.45, bounce: 0.15), value: plan)

      VStack(spacing: 2) {
        if remaining == 0 {
          Image(systemName: "checkmark.seal.fill")
            .font(.system(size: 40))
            .foregroundStyle(.green)
            .symbolEffect(.bounce, value: remaining == 0)
          Text("اكتملت الموازنة").font(.subheadline.weight(.semibold))
        } else {
          Text("\(remaining)")
            .font(.system(size: 52, weight: .bold, design: .rounded).monospacedDigit())
            .contentTransition(.numericText(value: Double(remaining)))
          Text("نقطة متبقية").font(.subheadline).foregroundStyle(.secondary)
        }
      }
      .animation(.snappy, value: remaining)
    }
    .frame(width: 220, height: 220)
    .offset(x: shake)
    .onChange(of: limitHits) {
      // A short shake when the budget stops a change.
      withAnimation(.spring(duration: 0.12)) { shake = 8 }
      withAnimation(.spring(duration: 0.4, bounce: 0.7).delay(0.12)) { shake = 0 }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(remaining == 0 ? "اكتملت الموازنة" : "\(remaining) نقطة متبقية من \(data.budget)")
  }
}

// MARK: - Plan editor

struct PlanEditor: View {
  let store: StoreOf<PrioritiesFeature>

  var body: some View {
    VStack(spacing: 12) {
      VStack(alignment: .leading, spacing: 6) {
        Text("أثر القرارات المتداخلة ومحدودية الموارد").font(.headline)
        Text("في مرحلة ما بعد التحرير، ليست الصعوبة في سرد الاحتياجات بل في فهم أن كل خيار تصنعه له متطلبات مسبقة وتبعات معقدة. وزع \(store.data.budget) نقطة تركيز على الملفات الكبرى، ثم حدد الملفات الفرعية الأكثر إلحاحاً لترى كيف تتداخل القرارات والضغوطات السيادية والتنموية معاً.")
          .font(.subheadline)
          .foregroundStyle(.secondary)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.bottom, 4)
      ForEach(store.data.topics, id: \.id) { topic in
        TopicCard(
          topic: topic,
          points: store.current.points(topic.id),
          budget: store.data.budget,
          chosen: store.current.subFiles,
          dependencies: store.data.dependencies,
          data: store.data,
          isExpanded: store.expandedTopic == topic.id,
          isEditable: store.sharedPlan == nil,
          send: { store.send($0) }
        )
      }
    }
    .padding(.horizontal)
  }
}

/// One file: its points with a slider and steppers, and, opened, what it
/// covers and its sub-files to choose from.
struct TopicCard: View {
  let topic: Priorities.Topic
  let points: Int
  let budget: Int
  let chosen: [String]
  let dependencies: [Priorities.DependenciesPayloadPayload]
  let data: Priorities
  let isExpanded: Bool
  let isEditable: Bool
  let send: (PrioritiesFeature.Action) -> Void
  @ScaledMetric(relativeTo: .title2) private var tile: CGFloat = 46

  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      Button {
        send(.topicTapped(topic.id))
      } label: {
        HStack(spacing: 12) {
          Text(topic.emoji)
            .font(.title2)
            .frame(width: tile, height: tile)
            .background(topic.color.opacity(0.16), in: RoundedRectangle(cornerRadius: 13))
          VStack(alignment: .leading, spacing: 2) {
            Text(topic.shortName).font(.headline)
            Text(topic.name).font(.caption).foregroundStyle(.secondary)
          }
          Spacer(minLength: 4)
          Text("\(points)")
            .font(.title2.bold().monospacedDigit())
            .foregroundStyle(points > 0 ? topic.color : .secondary)
            .contentTransition(.numericText(value: Double(points)))
          Image(systemName: "chevron.down")
            .font(.footnote.weight(.semibold))
            .foregroundStyle(.tertiary)
            .rotationEffect(.degrees(isExpanded ? 180 : 0))
        }
        .contentShape(.rect)
      }
      .buttonStyle(.plain)
      .accessibilityLabel("\(topic.name)، \(points) نقطة")
      .accessibilityHint(isExpanded ? "يطوي الملفات الفرعية" : "يعرض الملفات الفرعية")

      if isEditable {
        HStack(spacing: 10) {
          StepButton(systemImage: "minus", color: topic.color) { send(.step(topic: topic.id, by: -1)) }
            .disabled(points == 0)
            .accessibilityLabel("أنقص نقطة من \(topic.shortName)")
          Slider(
            value: Binding(get: { Double(points) }, set: { send(.setPoints(topic: topic.id, points: Int($0.rounded()))) }),
            in: 0...Double(budget),
            step: 1
          )
          .tint(topic.color)
          .accessibilityLabel("نقاط \(topic.shortName)")
          .accessibilityValue("\(points) من \(budget)")
          StepButton(systemImage: "plus", color: topic.color) { send(.step(topic: topic.id, by: 1)) }
            .accessibilityLabel("أضف نقطة إلى \(topic.shortName)")
        }
        // A tick every five points, so the slider feels its steps.
        .sensoryFeedback(.selection, trigger: points / 5)
      }

      if isExpanded {
        VStack(alignment: .leading, spacing: 10) {
          Text("وصف الملف الوطني:").font(.caption.weight(.bold))
          Text(topic.desc).font(.subheadline).foregroundStyle(.secondary)
          Text("الملفات الفرعية الأكثر إلحاحاً (اختر ما تراه أولوية تخصصية):").font(.caption.weight(.bold))
          ForEach(topic.subFiles, id: \.id) { subFile in
            SubFileRow(
              subFile: subFile,
              color: topic.color,
              isChosen: chosen.contains(subFile.id),
              missing: missing(for: subFile.id),
              isEditable: isEditable
            ) {
              send(.subFileTapped(subFile.id))
            }
          }
        }
        .transition(.opacity.combined(with: .move(edge: .top)))
      }
    }
    .padding(16)
    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 22))
    .overlay {
      RoundedRectangle(cornerRadius: 22)
        .stroke(topic.color.opacity(points > 0 ? 0.45 : 0), lineWidth: 1.5)
    }
    .animation(.snappy, value: isExpanded)
    .animation(.snappy, value: points)
  }

  /// What a chosen sub-file still needs from the others.
  private func missing(for id: String) -> [String] {
    guard chosen.contains(id), let rule = dependencies.first(where: { $0.subFile == id }) else { return [] }
    return rule.requires.filter { !chosen.contains($0) }.compactMap { data.subFile($0)?.name }
  }
}

struct StepButton: View {
  let systemImage: String
  let color: Color
  let action: () -> Void
  @ScaledMetric private var size: CGFloat = 36

  var body: some View {
    Button(action: action) {
      Image(systemName: systemImage)
        .font(.body.weight(.bold))
        .frame(width: size, height: size)
        .background(color.opacity(0.14), in: Circle())
        .foregroundStyle(color)
        .frame(minWidth: 44, minHeight: 44)
        .contentShape(.rect)
    }
    .buttonStyle(.plain)
    // Holding a stepper keeps counting.
    .buttonRepeatBehavior(.enabled)
  }
}

struct SubFileRow: View {
  let subFile: Priorities.SubFile
  let color: Color
  let isChosen: Bool
  let missing: [String]
  let isEditable: Bool
  let toggle: () -> Void

  var body: some View {
    Button(action: toggle) {
      HStack(alignment: .top, spacing: 10) {
        Image(systemName: isChosen ? "checkmark.circle.fill" : "circle")
          .font(.title3)
          .foregroundStyle(isChosen ? color : Color(.tertiaryLabel))
          .contentTransition(.symbolEffect(.replace))
        VStack(alignment: .leading, spacing: 3) {
          Text(subFile.name).font(.subheadline.weight(.semibold)).multilineTextAlignment(.leading)
          Text(subFile.desc).font(.caption).foregroundStyle(.secondary).multilineTextAlignment(.leading)
          if !missing.isEmpty {
            Label("يتطلب أيضاً: \(missing.joined(separator: "، "))", systemImage: "link.badge.plus")
              .font(.caption.weight(.medium))
              .foregroundStyle(.orange)
          }
        }
        Spacer(minLength: 0)
      }
      .padding(10)
      .background(isChosen ? color.opacity(0.1) : Color(.tertiarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 14))
      .contentShape(.rect)
    }
    .buttonStyle(.plain)
    .disabled(!isEditable)
    .sensoryFeedback(.selection, trigger: isChosen)
    .accessibilityAddTraits(isChosen ? .isSelected : [])
  }
}

/// Points and sub-files left, and the way to the result once it's ready.
struct PlanBar: View {
  let store: StoreOf<PrioritiesFeature>

  var body: some View {
    HStack(spacing: 12) {
      VStack(alignment: .leading, spacing: 2) {
        Text(store.isComplete ? "وُزّعت كل النقاط" : "متبقي \(store.remaining) نقطة")
          .font(.subheadline.weight(.semibold))
          .contentTransition(.numericText(value: Double(store.remaining)))
        Text("الملفات الفرعية \(store.current.subFiles.count) من \(store.data.maxSubFiles)")
          .font(.caption)
          .foregroundStyle(.secondary)
      }
      Spacer()
      Button {
        store.send(.binding(.set(\.tab, .result)), animation: .snappy)
      } label: {
        Label("النتيجة", systemImage: "sparkles")
          .font(.headline)
      }
      .buttonStyle(.borderedProminent)
      .labelStyle(.titleAndIcon)
      .disabled(store.current.total == 0)
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 12)
    .background(.bar)
    .animation(.snappy, value: store.remaining)
  }
}

// MARK: - Shared plan

struct SharedPlanBanner: View {
  let store: StoreOf<PrioritiesFeature>

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      Label("تعرض خطة شاركها أحدهم", systemImage: "person.2.fill").font(.headline)
      Text("لا تتغيّر خطتك حتى تختار اعتماد هذه.").font(.subheadline).foregroundStyle(.secondary)
      HStack {
        Button("اعتمدها خطتي") { store.send(.keepSharedPlanTapped, animation: .snappy) }
          .buttonStyle(.borderedProminent)
          .labelStyle(.titleAndIcon)
        Button("عرض خطتي") { store.send(.closeSharedPlanTapped, animation: .snappy) }
          .buttonStyle(.bordered)
          .labelStyle(.titleAndIcon)
      }
    }
    .padding(16)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(Color.accentColor.opacity(0.12), in: RoundedRectangle(cornerRadius: 18))
    .padding(.horizontal)
  }
}

struct NoticeToast: View {
  let text: String
  let dismiss: () -> Void

  var body: some View {
    Button(action: dismiss) {
      Label(text, systemImage: "exclamationmark.circle.fill")
        .font(.subheadline.weight(.medium))
        .multilineTextAlignment(.leading)
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16))
        .shadow(color: .black.opacity(0.15), radius: 10, y: 4)
    }
    .buttonStyle(.plain)
  }
}
