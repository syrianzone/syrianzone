import Nuke
import NukeUI
import SwiftUI

/// Shows a spinner, an error with a retry button, or the content, depending on
/// the loading state and whether any data has arrived yet.
struct LoadingContainer<Content: View>: View {
  let state: LoadingState
  let isEmpty: Bool
  var emptyTitle = "لا توجد نتائج"
  let retry: () -> Void
  @ViewBuilder let content: () -> Content
  @State private var connectivity = Connectivity.shared

  var body: some View {
    Group {
      if isEmpty {
        switch state {
        case .idle:
          ContentUnavailableView(emptyTitle, systemImage: "tray")
        case .loading:
          ProgressView()
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        case .failed:
          failure
        }
      } else {
        content()
      }
    }
    // A screen that failed for want of a connection loads by itself when
    // the connection comes back.
    .onChange(of: connectivity.isOnline) { _, online in
      if online, state == .failed {
        retry()
      }
    }
  }

  /// Offline and a server that didn't answer are different problems with
  /// different advice.
  @ViewBuilder
  private var failure: some View {
    if connectivity.isOnline {
      ContentUnavailableView {
        Label("تعذّر الوصول إلى الخادم", systemImage: "exclamationmark.icloud")
      } description: {
        Text("قد يكون الاتصال بطيئاً أو الخادم مشغولاً. أعد المحاولة بعد قليل.")
      } actions: {
        Button("إعادة المحاولة", systemImage: "arrow.clockwise", action: retry)
          .buttonStyle(.borderedProminent)
          .labelStyle(.titleAndIcon)
      }
    } else {
      ContentUnavailableView {
        Label("لا يوجد اتصال", systemImage: "wifi.slash")
      } description: {
        Text("لم تُفتح هذه الصفحة من قبل على هذا الجهاز، فلا نسخة محفوظة منها. ستُحمَّل وحدها حين يعود الاتصال.")
      }
    }
  }
}

/// A remote image with a neutral placeholder; used for portraits, icons and photos.
/// Loaded by Nuke: decoded at the size shown and kept in the disk cache, so a
/// list scrolled twice doesn't download its images twice.
struct RemoteImage: View {
  let url: URL?
  var size: CGFloat = 44
  var cornerRadius: CGFloat = 8
  var systemImage = "photo"

  var body: some View {
    LazyImage(request: url.map {
      ImageRequest(url: $0, processors: [.resize(size: CGSize(width: size, height: size), contentMode: .aspectFill, crop: true)])
    }) { state in
      if let image = state.image {
        image.resizable().scaledToFill()
      } else {
        Image(systemName: systemImage)
          .foregroundStyle(.secondary)
          .frame(maxWidth: .infinity, maxHeight: .infinity)
          .background(.quaternary)
      }
    }
    .frame(width: size, height: size)
    .clipShape(RoundedRectangle(cornerRadius: cornerRadius))
    .accessibilityHidden(true)
  }
}

/// A small coloured status label.
struct Pill: View {
  let text: String
  var color: Color = .accentColor

  var body: some View {
    Text(text)
      .font(.caption.weight(.semibold))
      .padding(.horizontal, 8)
      .padding(.vertical, 3)
      .foregroundStyle(color)
      .background(color.opacity(0.15), in: Capsule())
  }
}

/// A titled value row that hides itself when the value is missing.
struct InfoRow: View {
  let title: String
  let value: String?

  init(_ title: String, _ value: String?) {
    self.title = title
    self.value = value
  }

  var body: some View {
    if let value = value.nonEmpty {
      LabeledContent(title, value: value)
    }
  }
}

/// A list row with a thumbnail, a title and up to two lines of detail.
struct ItemRow: View {
  let title: String
  var subtitle: String?
  var detail: String?
  var imageURL: URL?
  var systemImage = "photo"
  var showsImage = true

  var body: some View {
    HStack(spacing: 12) {
      if showsImage {
        RemoteImage(url: imageURL, systemImage: systemImage)
      }
      VStack(alignment: .leading, spacing: 2) {
        Text(title).font(.body.weight(.medium))
        if let subtitle = subtitle.nonEmpty {
          Text(subtitle).font(.subheadline).foregroundStyle(.secondary)
        }
        if let detail = detail.nonEmpty {
          Text(detail).font(.caption).foregroundStyle(.secondary).lineLimit(2)
        }
      }
    }
    .accessibilityElement(children: .combine)
  }
}

// MARK: - Wide windows

extension View {
  /// Keeps lines of text and rows at a comfortable reading width in a wide
  /// window (iPad, an unfolded iPhone Duo) by centring the scrolling content;
  /// a narrower window keeps the system's margins.
  func readableWidth(_ maxWidth: CGFloat = 680) -> some View {
    modifier(ReadableWidth(maxWidth: maxWidth))
  }
}

private struct ReadableWidth: ViewModifier {
  let maxWidth: CGFloat
  @State private var width: CGFloat = 0

  func body(content: Content) -> some View {
    // Live: follows rotation, Stage Manager resizing and folding.
    let excess = width - maxWidth
    content
      .contentMargins(.horizontal, excess > 40 ? excess / 2 : nil, for: .scrollContent)
      .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
  }
}

/// A filter capsule for a horizontal row of categories.
struct CategoryChip: View {
  let title: String
  let selected: Bool
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      Text(title)
        .font(.subheadline)
        .padding(.horizontal, 12)
        .padding(.vertical, 6)
        .background(selected ? Color.accentColor.opacity(0.18) : Color(.tertiarySystemFill), in: Capsule())
        .foregroundStyle(selected ? Color.accentColor : .primary)
    }
    .buttonStyle(.plain)
    .hoverEffect(.highlight)
    .accessibilityAddTraits(selected ? .isSelected : [])
  }
}

// MARK: - Chip rows

extension View {
  /// A List section holding a horizontal row of chips: edge to edge on the
  /// plain background, so chips scroll to the screen's edge instead of being
  /// cut at a card's padding, starting in line with the cards' content.
  func chipRowSection() -> some View {
    listRowInsets(EdgeInsets(top: 2, leading: 0, bottom: 2, trailing: 0))
      .listRowBackground(Color.clear)
      .contentMargins(.horizontal, 20, for: .scrollContent)
  }

  /// A horizontal chip row inside padded content (a card, a padded screen):
  /// reaches out over the `padding` so chips scroll to the container's edge
  /// while still starting in line with the content.
  func chipRowBleed(_ padding: CGFloat) -> some View {
    contentMargins(.horizontal, padding, for: .scrollContent)
      .padding(.horizontal, -padding)
  }
}

// MARK: - Tinted glyphs

/// A small glyph in the accent colour, a little lighter in dark mode: the
/// accents are tuned for buttons and text on light backgrounds, and a dark
/// green glyph on a dark grey circle is hard to see.
struct LegibleTint: ViewModifier {
  @Environment(\.colorScheme) private var colorScheme

  func body(content: Content) -> some View {
    content
      .foregroundStyle(.tint)
      .brightness(colorScheme == .dark ? 0.22 : 0)
  }
}

extension View {
  func legibleTint() -> some View {
    modifier(LegibleTint())
  }
}
