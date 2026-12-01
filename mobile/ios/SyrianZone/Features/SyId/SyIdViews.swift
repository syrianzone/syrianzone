import ComposableArchitecture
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

/// A palette's name over its colours, each showing its code in `format`.
struct SyIdPaletteRow: View {
  let palette: SyIdData.Palette
  var format = SyIdData.ColorFormat.hex

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      Text(palette.nameAr).font(.subheadline.weight(.semibold))
      HStack(spacing: 8) {
        ForEach(palette.colors, id: \.hex) { color in
          SyIdSwatch(hex: color.hex, values: [color.value(format)])
        }
      }
    }
    .padding(.vertical, 4)
  }
}

// MARK: - Links and pictures

/// A row that opens a link: a file on the website (the default glyph), a
/// shop, a source.
struct SyIdLinkRow: View {
  let title: String
  /// A file's name, or its dimensions and size.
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
              // `Color.secondary`: the style `.secondary` would be a shade of the link's tint.
              // Only the digits are monospaced: an Arabic word in a monospaced face is stretched.
              Text(detail)
                .font(.caption.monospacedDigit())
                .foregroundStyle(Color.secondary)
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

extension SyIdLinkRow {
  /// A file, with its size and dimensions.
  init(_ file: SyIdData.Download) {
    self.init(title: file.labelAr ?? file.format, detail: "\(file.dimensionsAr) · \(file.sizeLabel)", url: Site.url(file.path))
  }
}

/// A row that opens another page of the section.
struct SyIdPageRow: View {
  let page: SyIdFeature.Page
  let title: String
  let detail: String
  /// The file formats the page offers, read left to right.
  var formats: String?
  var picture: SyIdData.Picture?

  var body: some View {
    NavigationLink(state: Route.State.syId(SyIdFeature.State(page: page))) {
      HStack(spacing: 12) {
        if let picture {
          SyIdPicture(picture).frame(width: 72, height: 56)
        }
        VStack(alignment: .leading, spacing: 2) {
          Text(title).font(.body.weight(.medium))
          Text(detail).font(.caption).foregroundStyle(.secondary)
          if let formats {
            Text(formats)
              .font(.caption2.monospaced())
              .foregroundStyle(.secondary)
              .environment(\.layoutDirection, .leftToRight)
          }
        }
      }
      .padding(.vertical, 2)
      .accessibilityElement(children: .combine)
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
  /// Rounded, with a hairline: for pictures with a background of their own.
  var isFramed = false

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
      .clipShape(RoundedRectangle(cornerRadius: isFramed ? 8 : 0))
      .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(Color(.separator)).opacity(isFramed ? 1 : 0))
      .frame(maxWidth: .infinity)
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(alt)
      .accessibilityAddTraits(.isImage)
  }
}

extension SyIdPicture {
  init(_ picture: SyIdData.Picture, isFramed: Bool = false) {
    self.init(path: picture.path, width: picture.width, height: picture.height, alt: picture.altAr, isFramed: isFramed)
  }
}

// MARK: - Sections more than one page has

struct SyIdQuestions: View {
  let title: String
  let questions: [SyIdData.Question]
  /// The flag page names each answer's source, unless it is this website.
  var showsSources = false

  var body: some View {
    Section(title) {
      ForEach(questions) { question in
        DisclosureGroup {
          Text(question.answerAr).foregroundStyle(.secondary)
          if showsSources, !question.sourceUrl.hasPrefix(Site.baseURL.absoluteString) {
            SyIdLinkRow(title: question.sourceLabelAr, systemImage: "arrow.up.forward.square", url: URL(string: question.sourceUrl))
          }
        } label: {
          Text(question.questionAr).font(.body.weight(.medium))
        }
      }
    }
  }
}

/// The volunteer guide to the flag: its cover, who made it, and the PDF.
struct SyIdGuideRows: View {
  let guide: SyIdData.Guide
  /// Where the section's header doesn't already name the guide.
  var title: String?
  let caption: String
  let download: String

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      if let title {
        Text(title).font(.headline)
      }
      SyIdPicture(path: guide.previewPath, width: guide.previewWidth, height: guide.previewHeight, alt: guide.altAr, isFramed: true)
      Text(caption).font(.subheadline).foregroundStyle(.secondary)
    }
    .padding(.vertical, 4)
    .id("guide")
    SyIdLinkRow(title: "إعداد: \(guide.contributorNameAr)", systemImage: "arrow.up.forward.square", url: URL(string: guide.contributorUrl))
    SyIdLinkRow(title: download, url: URL(string: guide.pdfUrl))
  }
}

struct SyIdSources: View {
  let title: String
  let sources: [SyIdData.Source]

  var body: some View {
    Section(title) {
      ForEach(sources) { source in
        SyIdLinkRow(title: source.labelAr, systemImage: "arrow.up.forward.square", url: URL(string: source.url))
      }
    }
  }
}
