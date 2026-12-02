import SwiftUI

/// The active members as a half circle of seats, coloured by the chosen
/// grouping (`ParliamentChart2026.tsx`). A tap on a group filters the list
/// below. Changing the grouping moves the seats to their new places.
struct HouseHemicycle: View {
  let members: [HouseMember]
  let year: Int
  @Binding var dimension: HouseDimension
  /// The list's filter of this grouping's kind.
  let selected: String?
  let select: (String) -> Void
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  var body: some View {
    let active = HouseRoster.active(members)
    let groups = HouseRoster.breakdown(active, by: dimension, year: year)
    let governorates = Set(active.map { HouseDimension.governorate.group(of: $0, year: year) }).sorted()
    let seats = HemicycleLayout.seats(for: active, dimension: dimension, order: groups.map(\.group), year: year)
    let motion: Animation? = reduceMotion ? nil : .snappy(duration: 0.25)

    VStack(spacing: 12) {
      ScrollView(.horizontal, showsIndicators: false) {
        HStack(spacing: 8) {
          ForEach(HouseDimension.allCases, id: \.self) { item in
            CategoryChip(title: item.title, selected: dimension == item) {
              withAnimation(motion) { dimension = item }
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
            Circle()
              .fill(dimension.color(seat.group, governorates: governorates))
              .frame(width: HemicycleLayout.dotRadius * 2 * scale, height: HemicycleLayout.dotRadius * 2 * scale)
              .opacity(selected == nil || selected == seat.group ? 1 : 0.18)
              .position(x: seat.point.x * scale, y: seat.point.y * scale)
          }
          // The total, or the chosen group's, in the middle of the arc.
          VStack(spacing: 0) {
            Text("\(groups.first(where: { $0.group == selected })?.count ?? active.count)")
              .font(.system(size: 30, weight: .bold, design: .rounded).monospacedDigit())
              .contentTransition(.numericText())
            Text(selected.map { dimension.label($0) } ?? "عضواً")
              .font(.caption)
              .foregroundStyle(.secondary)
          }
          .position(x: 200 * scale, y: 160 * scale)
        }
      }
      // The arc is drawn in screen space, whatever the language.
      .environment(\.layoutDirection, .leftToRight)
      .aspectRatio(HemicycleLayout.size.width / HemicycleLayout.size.height, contentMode: .fit)
      .animation(motion, value: dimension)
      .animation(motion, value: selected)
      .accessibilityElement(children: .ignore)
      .accessibilityLabel("توزيع \(active.count) عضواً حسب \(dimension.title)")
      .accessibilityValue(groups.map { "\(dimension.label($0.group)): \($0.count)" }.joined(separator: "، "))

      FlowLayout(spacing: 8) {
        ForEach(groups, id: \.group) { item in
          let chosen = selected == item.group
          Button {
            select(item.group)
          } label: {
            HStack(spacing: 6) {
              Circle().fill(dimension.color(item.group, governorates: governorates)).frame(width: 9, height: 9)
              Text(dimension.label(item.group)).font(.caption.weight(.medium))
              Text("\(item.count) (\(HouseRoster.percent(item.count, of: active.count))%)")
                .font(.caption2.monospacedDigit())
                .foregroundStyle(.secondary)
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(chosen ? Color.accentColor.opacity(0.18) : Color(.tertiarySystemFill), in: Capsule())
          }
          .buttonStyle(.plain)
          .accessibilityAddTraits(chosen ? .isSelected : [])
          .accessibilityHint("يصفّي القائمة")
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      Text("اضغط على أي فئة لتصفية القائمة أدناه.")
        .font(.caption)
        .foregroundStyle(.secondary)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    .sensoryFeedback(.selection, trigger: selected)
  }
}

extension HouseDimension {
  /// The website's colour for each group. A governorate's colour follows its
  /// place among the members' spellings in code point order.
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
