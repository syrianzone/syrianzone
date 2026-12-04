import ComposableArchitecture
import CoreText
import SwiftUI

/// The web reader's font, KFGQPC HAFS Uthmanic Script, in the file the
/// website serves (`Resources/quran-hafs.woff2`, copied unmodified: its
/// licence, inside the file, allows copying and distributing it free of
/// charge, not altering it).
enum QuranFont {
  /// The font's PostScript name. Reading it registers the font once.
  /// NOTE: if iOS cannot load the file, text set in this name falls back to
  /// the system's Arabic font.
  static let name: String = {
    if let url = Bundle.main.url(forResource: "quran-hafs", withExtension: "woff2") {
      _ = CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
    }
    return "KFGQPCHAFSUthmanicScript-Regula"
  }()

  /// The text sizes the reader offers, in percent of the default.
  static let sizes = 80...200

  /// The text's font at a size in percent. It follows Dynamic Type, as a
  /// title does.
  static func font(_ percent: Int, of size: CGFloat = 24) -> Font {
    .custom(name, size: size * CGFloat(percent) / 100, relativeTo: .title3)
  }
}

/// One page of the mushaf: its surah and juz above, its number below, and
/// between them the text, which scrolls when it is taller than the screen.
struct MushafPageView: View {
  let store: StoreOf<QuranFeature>
  let page: Int
  /// How many pages a turn moves: two when the reader shows facing pages.
  let step: Int
  private let mushaf = Mushaf.shared

  var body: some View {
    let parts = mushaf.parts(onPage: page)
    VStack(spacing: 0) {
      HStack {
        Text(parts.first.map { "سورة \(mushaf.surahs[$0.surah - 1].name)" } ?? "")
        Spacer()
        Text("الجزء \(mushaf.juz(ofPage: page))")
      }
      .font(.footnote)
      .foregroundStyle(.secondary)
      .padding(.horizontal, 16)
      // As tall as the button focus mode puts in its gap.
      .frame(minHeight: 44)

      ScrollViewReader { proxy in
        ScrollView {
          VStack(spacing: 16) {
            ForEach(parts) { part in
              if part.hasTitle {
                SurahTitle(name: mushaf.surahs[part.surah - 1].name, font: QuranFont.font(store.textSize, of: 26))
              }
              if part.hasBasmalah {
                // Every basmalah is the text of al-Fatihah's first ayah.
                Text(mushaf.surahs[0].ayahs[0].text)
                  .font(QuranFont.font(store.textSize, of: 26))
                  .foregroundStyle(.tint)
              }
              if !part.ayahs.isEmpty {
                Text(text(of: part))
                  .font(QuranFont.font(store.textSize))
                  .lineSpacing(8 * CGFloat(store.textSize) / 100)
                  .multilineTextAlignment(.center)
                  .accessibilityValue(savedNote(in: part))
                  .id(AyahID(surah: part.surah, ayah: part.ayahs.lowerBound))
              }
            }
          }
          .padding(.horizontal, 16)
          .padding(.bottom, 16)
          .frame(maxWidth: 560)
          .frame(maxWidth: .infinity)
          // Once the text is laid out, and again when its size changes.
          .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { _ in reveal(in: parts, proxy) }
        }
        .onChange(of: store.jumps) { reveal(in: parts, proxy) }
      }
      // An ayah is a link in the running text: a tap on it lands here, not
      // on the app's own link handling.
      .environment(\.openURL, OpenURLAction { url in
        if let id = mushaf.place(for: String(url.absoluteString.dropFirst(Self.scheme.count)))?.ayah {
          store.send(.ayahTapped(id))
        }
        return .handled
      })

      HStack {
        turn("الصفحة السابقة", systemImage: "chevron.backward", by: -step)
        Spacer()
        Text("\(page)")
          .font(.footnote.monospacedDigit())
          .foregroundStyle(.secondary)
          .accessibilityLabel("صفحة \(page) من \(Mushaf.pageCount)")
        Spacer()
        turn("الصفحة التالية", systemImage: "chevron.forward", by: step)
      }
      .padding(.horizontal, 4)
    }
  }

  private func turn(_ title: String, systemImage: String, by step: Int) -> some View {
    let target = Mushaf.page(page, offsetBy: step)
    return Button {
      if let target {
        store.send(.pageChanged(target))
      }
    } label: {
      // The frame is in the label, so all of it takes the tap.
      Image(systemName: systemImage)
        .frame(minWidth: 44, minHeight: 44)
        .contentShape(.rect)
    }
    .accessibilityLabel(title)
    .disabled(target == nil)
  }

  /// Brings the marked ayah on screen. A surah's text is one view, so the
  /// ayah's place in it is taken from the letters before it: near enough
  /// to land on screen, not exact.
  private func reveal(in parts: [Mushaf.Part], _ proxy: ScrollViewProxy) {
    guard
      let id = store.selection,
      let part = parts.first(where: { $0.surah == id.surah && $0.ayahs.contains(id.ayah) })
    else { return }
    let lengths = part.ayahs.map { mushaf.surahs[id.surah - 1].ayahs[$0 - 1].text.count }
    let before = lengths.prefix(id.ayah - part.ayahs.lowerBound).reduce(0, +)
    let place = UnitPoint(x: 0.5, y: CGFloat(before) / CGFloat(max(lengths.reduce(0, +), 1)))
    proxy.scrollTo(AyahID(surah: part.surah, ayah: part.ayahs.lowerBound), anchor: place)
  }

  /// What VoiceOver says after a surah's text: which of its ayahs are saved.
  private func savedNote(in part: Mushaf.Part) -> String {
    let saved = part.ayahs.filter { store.bookmarks.contains(AyahID(surah: part.surah, ayah: $0)) }
    return saved.isEmpty ? "" : "آيات محفوظة: " + saved.map { "\($0)" }.joined(separator: "، ")
  }

  private static let scheme = "ayah:"

  /// The surah's ayahs on this page as one running text, each closed by its
  /// number in the mushaf's own digits, as the web's reader keeps them. A
  /// saved ayah's number is underlined, and in the accent colour.
  private func text(of part: Mushaf.Part) -> AttributedString {
    var text = AttributedString()
    for number in part.ayahs {
      let id = AyahID(surah: part.surah, ayah: number)
      var ayah = AttributedString(mushaf.surahs[part.surah - 1].ayahs[number - 1].text)
      ayah.swiftUI.foregroundColor = .primary
      let isSaved = store.bookmarks.contains(id)
      var mark = AttributedString(Mushaf.mark(number))
      mark.swiftUI.foregroundColor = isSaved ? Color.accentColor : .secondary
      // Not by colour alone. Under the number only: a line under the text
      // would cross the marks below its letters.
      if isSaved {
        mark.swiftUI.underlineStyle = .single
      }
      // A no-break space keeps the mark on the line of the ayah's last word.
      ayah += AttributedString("\u{00A0}") + mark
      ayah.link = URL(string: "\(Self.scheme)\(id.surah):\(id.ayah)")
      if store.selection == id {
        ayah.swiftUI.backgroundColor = Color.accentColor.opacity(0.18)
      }
      text += ayah + AttributedString(" ")
    }
    return text
  }
}

/// The frame a surah's name stands in where the surah starts.
private struct SurahTitle: View {
  let name: String
  let font: Font

  var body: some View {
    Text("سورة \(name)")
      .font(font)
      .frame(maxWidth: .infinity)
      .padding(.vertical, 8)
      .background(Color.accentColor.opacity(0.08), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
      .overlay {
        RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(Color.accentColor.opacity(0.35))
      }
      .accessibilityAddTraits(.isHeader)
  }
}
