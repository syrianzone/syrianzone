import SwiftUI
import UniformTypeIdentifiers

// MARK: - Section

/// أيقونات المحافظات: a stamp per governorate with its landmark, printed in
/// the colours of the theme chosen. A stamp shares its file in those colours.
struct SyIdStampsSection: View {
  private let data = SyIdStamps.shared
  @State private var themeID = SyIdStamps.shared.themes.first?.id

  var body: some View {
    Section {
      FlowLayout(spacing: 8) {
        ForEach(data.themes) { theme in
          let isSelected = theme.id == themeID
          Button {
            themeID = theme.id
          } label: {
            HStack(spacing: 8) {
              Circle()
                .fill(Color(hex: theme.primary) ?? .clear)
                .overlay(Circle().strokeBorder(Color(.separator)))
                .frame(width: 14, height: 14)
              Text(theme.name).font(.subheadline)
            }
            .padding(.horizontal, 12)
            .frame(minHeight: 44)
            .background(isSelected ? Color.accentColor.opacity(0.18) : Color(.tertiarySystemFill), in: Capsule())
          }
          .buttonStyle(.plain)
          .accessibilityAddTraits(isSelected ? .isSelected : [])
        }
      }
      .id("icons")
      .listRowSeparator(.hidden)
      .sensoryFeedback(.selection, trigger: themeID)

      if let theme = data.themes.first(where: { $0.id == themeID }) {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 140), spacing: 12, alignment: .top)], spacing: 16) {
          ForEach(data.stamps) { stamp in
            let file = SyIdStampShare(stamp: stamp, theme: theme)
            ShareLink(item: file, preview: SharePreview(file.name)) {
              VStack(spacing: 4) {
                SyIdStampView(stamp: stamp, theme: theme)
                Text(stamp.nameAr).font(.caption.weight(.semibold)).foregroundStyle(Color.primary)
                Text("\(stamp.landmarkAr) · SVG").font(.caption2).foregroundStyle(.secondary)
              }
            }
            .buttonStyle(.plain)
            .accessibilityLabel("تحميل أيقونة محافظة \(stamp.nameAr) (\(stamp.landmarkAr)) بصيغة SVG بنمط \(theme.name)")
          }
        }
        .padding(.vertical, 4)
      }

      SyIdLinkRow(
        title: "تحميل الحزمة الكاملة (Google Drive)",
        systemImage: "arrow.up.forward.square",
        url: URL(string: "https://drive.google.com/drive/folders/1rRpQ98QKB_hnTofuN7zTVdk0YpH73CLL")
      )
      SyIdLinkRow(title: "تصميم: ولاء (X / Twitter)", systemImage: "arrow.up.forward.square", url: URL(string: "https://x.com/walaa_akdesign"))
      SyIdLinkRow(
        title: "تصميم: ولاء (Instagram)",
        systemImage: "arrow.up.forward.square",
        url: URL(string: "https://www.instagram.com/walaa_akdesign/")
      )
    } header: {
      Text("أيقونات المحافظات السورية")
    }
  }
}

// MARK: - File

/// A stamp's SVG in a theme's colours, made when the person shares it: the
/// website's file, recoloured as the web's page does before a download.
struct SyIdStampShare: Transferable, Sendable {
  let stamp: SyIdStamps.Stamp
  let theme: SyIdStamps.Theme

  var name: String {
    SyIdStampFile.name(governorate: stamp.nameAr, theme: theme.name)
  }

  static var transferRepresentation: some TransferRepresentation {
    FileRepresentation(exportedContentType: .svg) { item in
      guard let url = Site.url("/syid-assets/icons/governorates/with-frame/\(item.stamp.file)") else { throw URLError(.badURL) }
      let (data, response) = try await URLSession.shared.data(from: url)
      // An error page is not artwork.
      guard (response as? HTTPURLResponse)?.statusCode == 200, let svg = String(bytes: data, encoding: .utf8), svg.contains("<svg") else {
        throw URLError(.badServerResponse)
      }
      let file = FileManager.default.temporaryDirectory.appending(path: item.name)
      try Data(SyIdStampFile.recolored(svg, primary: item.theme.primary, background: item.theme.bg).utf8).write(to: file)
      return SentTransferredFile(file)
    }
    .suggestedFileName { $0.name }
  }
}

// MARK: - Stamp

/// One stamp on its paper: the frame every stamp has, then its own layers,
/// in the order the artwork paints them.
struct SyIdStampView: View {
  let stamp: SyIdStamps.Stamp
  let theme: SyIdStamps.Theme

  var body: some View {
    let data = SyIdStamps.shared
    let ink = Color(hex: theme.primary) ?? .primary
    let paper = Color(hex: theme.bg) ?? .white
    Canvas { context, size in
      context.scaleBy(x: Double(size.width) / data.width, y: Double(size.height) / data.height)
      for layer in data.frame + stamp.layers {
        guard let path = Path(layer.d) else { continue }
        // A copy, so a clip ends with its layer.
        var layerContext = context
        if let clip = layer.clip.flatMap({ Path($0) }) {
          layerContext.clip(to: clip)
        }
        if let fill = layer.fill {
          layerContext.fill(path, with: .color(fill == .ink ? ink : paper))
        }
        if layer.stroke == true {
          layerContext.stroke(path, with: .color(ink), style: StrokeStyle(lineWidth: 1.6, lineCap: .round, lineJoin: .round))
        }
      }
    }
    .aspectRatio(data.width / data.height, contentMode: .fit)
    .padding(8)
    .background(paper, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(Color(.separator)))
    // Artwork with Latin lettering: it must not mirror.
    .environment(\.layoutDirection, .leftToRight)
  }
}
