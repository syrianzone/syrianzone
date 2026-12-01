import ComposableArchitecture
import SwiftUI

/// Opens a section: on a wide window its sidebar tab; on a narrow one, pushes
/// its native screen, or opens its website page in the web sheet (through the
/// app's `openURL`) when the app has none yet.
struct SectionLink<Label: View>: View {
  let section: AppSection
  @ViewBuilder let label: () -> Label
  @Environment(\.openURL) private var openURL
  @Environment(\.openSection) private var openSection
  @Environment(\.usesSidebar) private var usesSidebar

  var body: some View {
    if usesSidebar {
      Button { openSection(section.id) } label: {
        label().frame(maxWidth: .infinity, alignment: .leading).contentShape(.rect)
      }
      .buttonStyle(.plain)
    } else if let route = section.route {
      NavigationLink(state: route, label: label)
    } else if let url = section.webURL {
      Button { openURL(url) } label: {
        HStack {
          label()
          Spacer(minLength: 0)
          Image(systemName: "arrow.up.forward.square")
            .foregroundStyle(.tertiary)
            .accessibilityLabel("يفتح صفحة الموقع")
        }
      }
      .foregroundStyle(.primary)
    }
  }
}

/// A section's icon: the website's own (with its light and dark colours), or
/// a coloured rounded square with an SF Symbol when the website has none.
struct SectionIcon: View {
  let section: AppSection
  var size: CGFloat = 36

  var body: some View {
    if let asset = section.iconAsset {
      Image(asset)
        .resizable()
        .scaledToFit()
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    } else {
      symbol
    }
  }

  private var symbol: some View {
    Image(systemName: section.systemImage)
      .font(.system(size: size * 0.45, weight: .semibold))
      .foregroundStyle(.white)
      .frame(width: size, height: size)
      .background(section.tint.gradient, in: RoundedRectangle(cornerRadius: size * 0.26))
      .accessibilityHidden(true)
  }
}

/// A section as a list row: icon, title, and subtitle.
struct SectionRow: View {
  let section: AppSection

  var body: some View {
    HStack(spacing: 12) {
      SectionIcon(section: section)
      VStack(alignment: .leading, spacing: 2) {
        Text(section.title).font(.body.weight(.medium))
        if let subtitle = section.subtitle.nonEmpty {
          Text(subtitle).font(.caption).foregroundStyle(.secondary).lineLimit(2)
        }
      }
    }
    .padding(.vertical, 2)
  }
}

/// A section as a grid tile on Home.
struct SectionTile: View {
  let section: AppSection

  var body: some View {
    VStack(spacing: 8) {
      SectionIcon(section: section, size: 52)
      Text(section.title)
        .font(.caption.weight(.medium))
        .multilineTextAlignment(.center)
        .lineLimit(2, reservesSpace: true)
        .foregroundStyle(.primary)
    }
    .frame(maxWidth: .infinity)
    .contentShape(Rectangle())
  }
}

/// Records that a section was opened, so Home can offer it again.
/// Each tab's reducer calls this when a section's screen is pushed.
extension Shared where Value == [String] {
  func recordSection(of route: Route.State) {
    guard let id = route.sectionID else { return }
    withLock { Recents.record(id, in: &$0) }
  }
}
