import SwiftUI

/// One promise in the list: what was promised, by whom, where it stands and
/// its count in a sentence.
struct PromiseRow: View {
  let promise: PromiseSummary

  var body: some View {
    let counter = PromiseCounter(mode: promise.counter.mode.rawValue, value: promise.counter.value, state: promise.state)
    let content = VStack(alignment: .leading, spacing: 4) {
      Text(promise.title).font(.body.weight(.medium)).lineLimit(2)
      Text(speakers).font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
      HStack(alignment: .firstTextBaseline, spacing: 8) {
        PromiseStatePill(state: promise.state, keptLate: promise.keptLate)
        Text(counter.sentence).font(.caption).foregroundStyle(.secondary).lineLimit(2)
      }
    }
    .padding(.vertical, 4)
    .accessibilityElement(children: .combine)

    if let number = promise.number {
      RouteLink(state: Route.State.promise(PromiseDetailFeature.State(number: number, title: promise.title))) {
        content
      }
    } else {
      content
    }
  }

  /// Every speaker by name. A promise made by one person also says their title.
  private var speakers: String {
    let names = promise.speakerOptions.map(\.label).joined(separator: " و")
    guard promise.coSpeakers.isEmpty, let title = promise.speaker.title.nonEmpty else { return names }
    return "\(names) · \(title)"
  }
}

/// The tracker's totals by group, three to a row. They do not follow the
/// filters, and each number is a toggle that shows only its promises. The
/// total is in the list's header.
struct PromiseScoreboard: View {
  let stats: PromiseStats
  @Binding var filter: PromiseFilter
  @Environment(\.dynamicTypeSize) private var typeSize

  var body: some View {
    // Two to a row at the accessibility text sizes: three cut the labels.
    let columns = Array(repeating: GridItem(.flexible(), spacing: 8, alignment: .top), count: typeSize.isAccessibilitySize ? 2 : 3)
    LazyVGrid(columns: columns, spacing: 8) {
      tile(stats.fulfilled, .fulfilled, note: stats.keptLate > 0 ? "منها بعد الموعد: \(stats.keptLate)" : nil)
      tile(stats.partiallyFulfilled, .partial)
      tile(stats.broken, .broken)
      tile(stats.overdue, .overdue)
      tile(stats.open, .open)
      tile(stats.postponed + stats.retracted, .other)
    }
    .padding(.vertical, 4)
  }

  private func tile(_ value: Int, _ state: PromiseStateFilter, note: String? = nil) -> some View {
    let selected = filter.scoreboardState == state
    return Button {
      filter = filter.picking(scoreboard: state)
    } label: {
      VStack(spacing: 4) {
        Text("\(value)").font(.title3.bold().monospacedDigit()).foregroundStyle(state.color)
        Text(state.groupLabel).font(.caption2).foregroundStyle(.secondary)
        if let note {
          Text(note).font(.caption2).foregroundStyle(.tertiary)
        }
      }
      .multilineTextAlignment(.center)
      .frame(maxWidth: .infinity, minHeight: 44)
      .padding(.vertical, 4)
      .background(selected ? Color.accentColor.opacity(0.12) : .clear, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
      .contentShape(.rect(cornerRadius: 12))
    }
    .buttonStyle(.plain)
    .hoverEffect(.highlight)
    .accessibilityAddTraits(selected ? .isSelected : [])
    .sensoryFeedback(.selection, trigger: selected)
  }
}

/// Suggesting a promise is done on the website: the generated request types
/// the statement date as a timestamp where the server wants a day, so the
/// app opens the website's form instead of sending one it would refuse.
struct PromiseSuggestSection: View {
  var body: some View {
    if let url = Site.url("/promises/suggest") {
      Section {
        Link(destination: url) {
          Label("اقترح وعداً", systemImage: "plus.circle")
        }
      } footer: {
        Text("يُفتح النموذج على الموقع ويتطلب تسجيل الدخول. لا يُنشر شيء قبل مراجعة المحررين.")
      }
    }
  }
}

/// The order, and one choice in each of the website's filters.
struct PromiseFiltersMenu: View {
  @Binding var filter: PromiseFilter
  let options: PromisesIndex.FiltersPayload

  var body: some View {
    Menu {
      Picker("الترتيب", selection: $filter.sort) {
        ForEach(PromiseSort.allCases) { Text($0.label).tag($0) }
      }
      Menu("الحالة") {
        Picker("الحالة", selection: $filter.state) {
          Text("الكل").tag(PromiseStateFilter?.none)
          ForEach(PromiseStateFilter.allCases) { Text($0.label).tag(Optional($0)) }
        }
      }
      let national = PromiseOption(id: PromiseFilter.national, label: "على مستوى البلاد")
      picker("القطاع", options.sectors.map { PromiseOption(id: $0.id, label: $0.label) }, $filter.sector)
      picker("المحافظة", [national] + options.governorates.map { PromiseOption(id: $0.id, label: $0.label) }, $filter.governorate)
      picker("صاحب الوعد", options.speakers.map { PromiseOption(id: $0.id, label: $0.name) }, $filter.speaker)
      picker("الجهة المسؤولة", options.institutions.map { PromiseOption(id: $0.id, label: $0.name) }, $filter.institution)
      picker("الوسم", options.tags.map { PromiseOption(id: $0, label: "#\($0)") }, $filter.tag)
    } label: {
      Label("تصفية", systemImage: filter.hasFilters ? "line.3.horizontal.decrease.circle.fill" : "line.3.horizontal.decrease.circle")
    }
  }

  @ViewBuilder
  private func picker(_ title: String, _ options: [PromiseOption], _ selection: Binding<String?>) -> some View {
    if !options.isEmpty {
      Menu(title) {
        Picker(title, selection: selection) {
          Text("الكل").tag(String?.none)
          ForEach(options) { Text($0.label).tag(Optional($0.id)) }
        }
      }
    }
  }
}

// MARK: - State

extension PromiseState {
  /// How the tracker colours a state.
  static func color(_ state: String) -> Color {
    switch state {
    case "fulfilled": .green
    case "partially_fulfilled": .teal
    case "broken": .red
    case "overdue": .orange
    case "postponed", "retracted": .purple
    default: .blue
    }
  }
}

extension PromiseStateFilter {
  /// The colour of the states it gathers.
  var color: Color {
    switch self {
    case .overdue: .orange
    case .dueSoon, .open: .blue
    case .fulfilled: .green
    case .partial: .teal
    case .broken: .red
    case .other: .purple
    }
  }
}

/// The state as a badge. A promise kept after its deadline says so.
struct PromiseStatePill: View {
  let state: String
  var keptLate = false

  var body: some View {
    Pill(text: PromiseState.label(state) + (keptLate ? " (متأخراً)" : ""), color: PromiseState.color(state))
  }
}
