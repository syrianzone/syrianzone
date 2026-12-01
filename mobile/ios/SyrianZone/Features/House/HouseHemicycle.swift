import SwiftUI

// MARK: - Groupings

/// How the hemicycle colours the seats, as on the web's chart
/// (`Pages/House/ParliamentChart2026.tsx`).
enum HouseDimension: String, CaseIterable, Hashable, Sendable {
  case selection, governorate, gender, age, social

  var title: String {
    switch self {
    case .selection: "طريقة التعيين"
    case .governorate: "المحافظة"
    case .gender: "الجنس"
    case .age: "الفئة العمرية"
    case .social: "التواصل الاجتماعي"
    }
  }

  /// The member's group in this grouping.
  func group(of member: HouseMember) -> String {
    switch self {
    case .selection: return member.selectionMethod.nonEmpty ?? "غير محدد"
    case .governorate: return member.governorateName
    case .gender: return member.gender == "F" ? "F" : "M"
    case .social: return member.hasSocialMedia ? "has_social" : "no_social"
    case .age:
      guard let age = member.currentAge else { return "unknown" }
      switch age {
      case ..<30: return "lt30"
      case 30..<40: return "30s"
      case 40..<50: return "40s"
      case 50..<60: return "50s"
      default: return "60p"
      }
    }
  }

  func label(_ group: String) -> String {
    switch (self, group) {
    case (.gender, "F"): "إناث"
    case (.gender, _): "ذكور"
    case (.social, "has_social"): "لديه حساب"
    case (.social, _): "بدون حساب"
    case (.age, "lt30"): "أقل من 30"
    case (.age, "30s"): "30-39"
    case (.age, "40s"): "40-49"
    case (.age, "50s"): "50-59"
    case (.age, "60p"): "60+"
    case (.age, _): "غير محدد"
    default: group
    }
  }

  /// The web's colours for each group.
  func color(_ group: String, governorates: [String]) -> Color {
    let hex: String = switch self {
    case .selection: ["انتخابات": "#556A4E", "تعيين": "#A73F46"][group] ?? "#888888"
    case .gender: group == "F" ? "#A73F46" : "#556A4E"
    case .social: group == "has_social" ? "#556A4E" : "#A73F46"
    case .age: ["lt30": "#00a5a9", "30s": "#8b902d", "40s": "#8a5100", "50s": "#cb6d62", "60p": "#005d95"][group] ?? "#888888"
    case .governorate:
      Self.governorateColors[(governorates.firstIndex(of: group) ?? 0) % Self.governorateColors.count]
    }
    return Color(hex: hex) ?? .gray
  }

  private static let governorateColors = [
    "#cb6d62",
    "#8a5100",
    "#8b902d",
    "#10703a",
    "#00a5a9",
    "#005d95",
    "#a482d2",
    "#854079",
    "#556A4E",
    "#A73F46",
    "#b5892e",
    "#5b7fa6",
    "#7a5c3e",
    "#4e8a7a"
  ]
}

extension HouseMember {
  var hasSocialMedia: Bool {
    facebookUrl.nonEmpty != nil || twitterUrl.nonEmpty != nil
  }

  /// This year's age, from the birth year (as the web computes it).
  var currentAge: Int? {
    guard let year = birthYear, (1900...2100).contains(year) else { return age }
    return SyriaCalendar.year(Date()) - year
  }

  var stableID: String {
    memberNumber ?? id.map(String.init) ?? nameAr
  }
}

// MARK: - Layout

/// One seat on the chart, in a 400 × 196 canvas whose centre is (200, 188).
struct HouseSeat: Identifiable {
  let id: String
  let point: CGPoint
  let group: String
}

enum HemicycleLayout {
  static let size = CGSize(width: 400, height: 196)
  private static let center = CGPoint(x: 200, y: 188)
  private static let innerRadius = 72.0
  private static let outerRadius = 178.0
  private static let rows = 7
  static let dotRadius = 4.2

  /// The web's half-donut: seven concentric rows spanning the full 180°,
  /// each row's seats split between the groups in proportion, so every group
  /// fills a wedge; the largest group sits on the right.
  static func seats(for members: [HouseMember], dimension: HouseDimension, order: [String]) -> [HouseSeat] {
    let count = members.count
    guard count > 0 else { return [] }
    let radii = (0..<rows).map { innerRadius + (outerRadius - innerRadius) * Double($0 + 1) / Double(rows) }
    let radiusSum = radii.reduce(0, +)
    var caps = radii.map { max(1, Int((Double(count) * $0 / radiusSum).rounded())) }
    var difference = count - caps.reduce(0, +)
    var index = rows - 1
    while difference != 0, index > -rows * 4 {
      caps[((index % rows) + rows) % rows] += difference.signum()
      difference -= difference.signum()
      index -= 1
    }

    var byGroup: [String: [HouseMember]] = [:]
    for member in members {
      byGroup[dimension.group(of: member), default: []].append(member)
    }
    let totals = byGroup.mapValues(\.count)
    var taken: [String: Int] = [:]
    var seats: [HouseSeat] = []

    for (row, cap) in caps.enumerated() {
      // This row's share of each group, by largest remainder.
      var shares = order.map { group -> (group: String, seats: Int, fraction: Double) in
        let exact = Double(totals[group] ?? 0) * Double(cap) / Double(count)
        return (group, Int(exact.rounded(.down)), exact - exact.rounded(.down))
      }
      var left = cap - shares.map(\.seats).reduce(0, +)
      for position in shares.indices.sorted(by: { shares[$0].fraction > shares[$1].fraction }) where left > 0 {
        shares[position].seats += 1
        left -= 1
      }
      // Never more than a group has left.
      for position in shares.indices {
        let available = (totals[shares[position].group] ?? 0) - (taken[shares[position].group] ?? 0)
        if shares[position].seats > available {
          left += shares[position].seats - available
          shares[position].seats = available
        }
      }
      var step = 0
      while left > 0, step <= count + order.count {
        let position = step % shares.count
        let group = shares[position].group
        if (totals[group] ?? 0) - (taken[group] ?? 0) - shares[position].seats > 0 {
          shares[position].seats += 1
          left -= 1
        }
        step += 1
      }

      // Left to right on screen; the first group ends up on the right.
      var slot = 0
      for share in shares.reversed() {
        for _ in 0..<share.seats {
          let angle = Double.pi * (1 - (Double(slot) + 0.5) / Double(cap))
          let next = taken[share.group, default: 0]
          taken[share.group] = next + 1
          if let member = byGroup[share.group]?[safe: next] {
            seats.append(HouseSeat(
              id: member.stableID,
              point: CGPoint(x: center.x + radii[row] * cos(angle), y: center.y - radii[row] * sin(angle)),
              group: share.group
            ))
          }
          slot += 1
        }
      }
    }
    return seats
  }
}

extension Array {
  subscript(safe index: Int) -> Element? {
    indices.contains(index) ? self[index] : nil
  }
}

// MARK: - View

/// The assembly as a half-circle of seats, coloured by the chosen grouping;
/// a group's chip filters the members below. Changing the grouping moves the
/// seats to their new places.
struct HouseHemicycle: View {
  let members: [HouseMember]
  @Binding var dimension: HouseDimension
  @Binding var selectedGroup: String?

  var body: some View {
    let active = members.filter { $0.status == "active" }
    let governorates = Set(active.map(\.governorateName)).sorted()
    let groups = Dictionary(grouping: active) { dimension.group(of: $0) }
      .map { (group: $0.key, count: $0.value.count) }
      .sorted { ($0.count, $1.group) > ($1.count, $0.group) }
    let seats = HemicycleLayout.seats(for: active, dimension: dimension, order: groups.map(\.group))

    VStack(spacing: 14) {
      ScrollView(.horizontal, showsIndicators: false) {
        HStack(spacing: 8) {
          ForEach(HouseDimension.allCases, id: \.self) { item in
            CategoryChip(title: item.title, selected: dimension == item) {
              withAnimation(.spring(duration: 0.6, bounce: 0.15)) {
                dimension = item
                selectedGroup = nil
              }
            }
          }
        }
        .padding(.vertical, 2)
      }
      // The card's row padding: chips scroll to the card's edge.
      .chipRowBleed(20)

      GeometryReader { proxy in
        let scale = proxy.size.width / HemicycleLayout.size.width
        ZStack(alignment: .topLeading) {
          ForEach(seats) { seat in
            let dimmed = selectedGroup != nil && selectedGroup != seat.group
            Circle()
              .fill(dimension.color(seat.group, governorates: governorates))
              .frame(width: HemicycleLayout.dotRadius * 2 * scale, height: HemicycleLayout.dotRadius * 2 * scale)
              .opacity(dimmed ? 0.18 : 1)
              .position(x: seat.point.x * scale, y: seat.point.y * scale)
          }
          // The total, in the middle of the arc.
          VStack(spacing: 0) {
            Text("\(selectedCount(groups) ?? active.count)")
              .font(.system(size: 30, weight: .bold, design: .rounded).monospacedDigit())
              .contentTransition(.numericText())
            Text(selectedGroup.map { dimension.label($0) } ?? "عضواً")
              .font(.caption)
              .foregroundStyle(.secondary)
          }
          .position(x: 200 * scale, y: 160 * scale)
        }
      }
      // The arc is drawn in screen space, whatever the language.
      .environment(\.layoutDirection, .leftToRight)
      .aspectRatio(HemicycleLayout.size.width / HemicycleLayout.size.height, contentMode: .fit)
      .animation(.spring(duration: 0.6, bounce: 0.15), value: dimension)
      .animation(.snappy, value: selectedGroup)
      .accessibilityElement(children: .ignore)
      .accessibilityLabel("توزيع \(active.count) عضواً حسب \(dimension.title)")

      FlowLayout(spacing: 8) {
        ForEach(groups, id: \.group) { item in
          let selected = selectedGroup == item.group
          Button {
            withAnimation(.snappy) { selectedGroup = selected ? nil : item.group }
          } label: {
            HStack(spacing: 6) {
              Circle().fill(dimension.color(item.group, governorates: governorates)).frame(width: 9, height: 9)
              Text(dimension.label(item.group)).font(.caption.weight(.medium))
              Text("\(item.count) (\(percent(item.count, of: active.count)))")
                .font(.caption2.monospacedDigit())
                .foregroundStyle(.secondary)
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(selected ? Color.accentColor.opacity(0.18) : Color(.tertiarySystemFill), in: Capsule())
          }
          .buttonStyle(.plain)
          .accessibilityAddTraits(selected ? .isSelected : [])
          .accessibilityHint("يصفّي القائمة")
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      Text("اضغط على أي فئة لتصفية القائمة.")
        .font(.caption)
        .foregroundStyle(.secondary)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    .sensoryFeedback(.selection, trigger: selectedGroup)
  }

  private func selectedCount(_ groups: [(group: String, count: Int)]) -> Int? {
    selectedGroup.flatMap { selected in groups.first { $0.group == selected }?.count }
  }

  private func percent(_ part: Int, of total: Int) -> String {
    guard total > 0 else { return "0%" }
    return String(format: "%.1f%%", Double(part) / Double(total) * 100)
  }
}
