import SwiftUI

// MARK: - Section

/// أيقونات المحافظات: a stamp per governorate with its landmark, printed in
/// the colours of the theme chosen. A stamp opens its file on the website.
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
            if let url = Site.url("/syid-assets/icons/governorates/with-frame/\(stamp.file)") {
              Link(destination: url) {
                VStack(spacing: 4) {
                  SyIdStampView(stamp: stamp, theme: theme)
                  Text(stamp.nameAr).font(.caption.weight(.semibold)).foregroundStyle(Color.primary)
                  Text("\(stamp.landmarkAr) · SVG").font(.caption2).foregroundStyle(.secondary)
                }
              }
              .buttonStyle(.plain)
              .accessibilityLabel("أيقونة محافظة \(stamp.nameAr) (\(stamp.landmarkAr))، ملف SVG")
            }
          }
        }
        .padding(.vertical, 4)
      }

      SyIdLinkRow(
        title: "تحميل الحزمة الكاملة (Google Drive)",
        systemImage: "arrow.up.forward.square",
        url: URL(string: "https://drive.google.com/drive/folders/1rRpQ98QKB_hnTofuN7zTVdk0YpH73CLL")
      )
    } header: {
      Text("أيقونات المحافظات السورية")
    } footer: {
      Text("تصميم: ولاء ([X / Twitter](https://x.com/walaa_akdesign) • [Instagram](https://www.instagram.com/walaa_akdesign/))")
    }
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
