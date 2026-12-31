import ComposableArchitecture
import SwiftUI

/// الهوية البصرية: the state's visual identity (the web's /syid, /syid/logo
/// and /syid/flag), with its colours, typefaces, emblem, flag and files.
/// Everything but the pictures ships with the app, and the files stay on the
/// website: a row opens its link.
@Reducer
struct SyIdFeature: Sendable {
  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var page = Page.identity
    /// The part of the page a link opens on (`/syid#fonts`); nil for the
    /// top, and again once the page has scrolled there.
    var anchor: String?
  }

  /// The row a link's fragment opens. The website's links carry its heading
  /// ids (`/syid/flag#flag-colors-heading`); the app's own (`#fonts`) and the
  /// headings at the top of a page pass through, and an id with no row opens
  /// the top.
  ///
  /// NOTE: a row a link opens sits outside any ForEach. The list finds the id
  /// of a row it has not drawn yet only there; inside a ForEach the link
  /// opened the top.
  static func anchor(for fragment: String) -> String {
    websiteAnchors[fragment] ?? fragment
  }

  private static let websiteAnchors = [
    "syid-civil-id-callout-heading": "civil-id",
    "syid-faq-heading": "faq",
    "variants-heading": "variants",
    "symbolism-heading": "symbolism",
    "usage-rules-heading": "usage-rules",
    "related-syid-heading": "related",
    "logo-faq-heading": "faq",
    "flag-copy-status": "emoji",
    "flag-downloads-heading": "downloads",
    "flag-proportions-heading": "proportions",
    "flag-colors-heading": "colors",
    "wallpapers-heading": "wallpapers",
    "flag-guide-heading": "guide",
    "flag-faq-heading": "faq",
    "flag-related-heading": "related"
  ]

  /// The section's pages, by what follows `/syid/` in their paths.
  enum Page: String, Sendable {
    case identity = ""
    case logo
    case flag
  }

  // MARK: - Action

  enum Action {
    /// The page has scrolled to its anchor.
    case anchorShown
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .anchorShown:
        // Used once: coming back to the page keeps where the person was.
        state.anchor = nil
        return .none
      }
    }
  }
}

// MARK: - View

struct SyIdView: View {
  let store: StoreOf<SyIdFeature>
  private let data = SyIdData.shared

  var body: some View {
    ScrollViewReader { proxy in
      List {
        switch store.page {
        case .identity: IdentityPage(data: data)
        case .logo: SyIdLogoPage(data: data)
        case .flag: SyIdFlagPage(data: data)
        }
      }
      // By `id`: on a wide window a second link changes this screen in place.
      .task(id: store.anchor) {
        guard let anchor = store.anchor else { return }
        proxy.scrollTo(anchor, anchor: .top)
        // The list places rows it has not drawn yet by an estimate, and the
        // stamps are one very tall row. A second jump, when the rows around
        // the first landing are drawn, ends on the anchor.
        do {
          try await Task.sleep(for: .milliseconds(300))
        } catch {
          return
        }
        proxy.scrollTo(anchor, anchor: .top)
        store.send(.anchorShown)
      }
    }
    .navigationTitle(title)
    .navigationBarTitleDisplayMode(store.page == .identity ? .automatic : .inline)
  }

  private var title: String {
    switch store.page {
    case .identity: "الهوية البصرية"
    case .logo: "الشعار"
    case .flag: "العلم السوري"
    }
  }
}

private struct IdentityPage: View {
  let data: SyIdData

  var body: some View {
    Section {
      SyIdPageRow(
        page: .logo,
        title: "شعار الجمهورية العربية السورية (العقاب الذهبي)",
        detail: "تحميل الشعار بالنسخ الذهبية والأحادية مع دلالاته الرسمية وضوابط استخدامه.",
        formats: "SVG · PNG 4K (3840×3840) · PDF",
        picture: data.logo.heroImage
      )
      SyIdPageRow(
        page: .flag,
        title: "علم سوريا الجديد: النسخ والتحميل والنسب",
        detail: "نسخ إيموجي العلم 🇸🇾 وتحميل الملفات والنسب الهندسية 2:3 وأكواد الألوان والخلفيات.",
        formats: "SVG · PNG 4K (3840×2560) · DWG",
        picture: data.flag.heroImage
      )
    } footer: {
      Text("دليل متكامل للمواد الرقمية والملفات الرسمية المتصلة بالهوية البصرية السورية: الشعار والعلم ولوحات الألوان والخطوط وأيقونات المحافظات.")
    }

    // Many people looking for «هوية» want the identity card, not this page.
    Section {
      SyIdLinkRow(title: "تطبيق الشؤون المدنية الرسمي لحجز المواعيد والوثائق", systemImage: "chevron.forward", url: Site.url("/govapps/civic"))
        .id("civil-id")
      SyIdLinkRow(title: "متابعة موعد إطلاق البطاقة الشخصية الجديدة", systemImage: "chevron.forward", url: Site.url("/promises/40"))
    } header: {
      Text("تبحث عن البطاقة الشخصية (الهوية المدنية) أو خدمات السجل المدني؟")
    } footer: {
      Text("تختص هذه الصفحة بملفات الهوية البصرية الرسمية للدولة السورية (الشعار والعلم والألوان والخطوط وأيقونات المحافظات). أما خدمات البطاقة الشخصية وقيود النفوس وحجز مواعيد السجل المدني فتتوفر مباشرةً عبر الروابط أعلاه.")
    }

    PalettesSection(palettes: data.palettes)
    TypefacesSection(fonts: data.fonts)
    FlagSummarySection(flag: data.flag)
    MaterialsSection(data: data)
    SyIdStampsSection()
    ProvinceMapSection(mediaBase: data.mediaBase)
    SyIdQuestions(title: "الأسئلة الشائعة حول الهوية البصرية السورية", questions: data.faq)
  }
}

// MARK: - Colours

private struct PalettesSection: View {
  let palettes: [SyIdData.Palette]
  @State private var format = SyIdData.ColorFormat.hex

  var body: some View {
    Section("لوحة الألوان") {
      Picker("صيغة كود اللون", selection: $format) {
        ForEach(SyIdData.ColorFormat.allCases, id: \.self) { format in
          Text(format.rawValue).tag(format)
        }
      }
      .pickerStyle(.segmented)
      .id("colors")
      ForEach(palettes, id: \.nameAr) { palette in
        SyIdPaletteRow(palette: palette, format: format)
      }
    }
  }
}

// MARK: - Typefaces

/// The paid typeface the identity names (bought from its foundry, with the
/// website's discount code) and the free one close to it. Neither ships with
/// the app, so the only specimen is the website's picture.
private struct TypefacesSection: View {
  let fonts: [SyIdData.FontWeight]
  @State private var format = "TTF"

  var body: some View {
    Section("الخطوط") {
      VStack(alignment: .leading, spacing: 8) {
        SyIdPicture(
          path: "/syid-assets/materials/qomra2.webp",
          width: 2,
          height: 1,
          alt: "خط قمرة الرسمي المعتمد في الهوية البصرية السورية",
          isFramed: true
        )
        Text("خط قمرة (Qomra Font)").font(.headline)
        Text("الخط المعتمد في نصوص الهوية البصرية السورية الجديدة، من تصميم وكالة iWantype.")
          .font(.subheadline)
          .foregroundStyle(.secondary)
      }
      .padding(.vertical, 4)
      .id("fonts")
      HStack {
        Text("رمز الخصم (25%)")
        Spacer()
        SyIdCopyButton(value: "syrianzone") { copied in
          HStack(spacing: 8) {
            Text("syrianzone").font(.body.monospaced())
            Image(systemName: copied ? "checkmark" : "doc.on.doc").accessibilityHidden(true)
          }
          .frame(minHeight: 44)
        }
        .buttonStyle(.borderless)
        .accessibilityLabel("نسخ رمز الخصم")
      }
      SyIdLinkRow(title: "شراء الخطوط من iWantype", systemImage: "arrow.up.forward.square", url: URL(string: "https://iwantype.com/product/qomra/"))
    }

    Section {
      VStack(alignment: .leading, spacing: 4) {
        Text("خط حيّاكم الله").font(.headline)
        Text("خط مجاني قريب من خط قمرة المدفوع المعتمد في الهوية البصرية السورية.")
          .font(.subheadline)
          .foregroundStyle(.secondary)
      }
      .padding(.vertical, 4)
      .id("free-font")
      Picker("صيغة ملف الخط", selection: $format) {
        ForEach(["TTF", "WOFF", "WOFF2"], id: \.self) { format in
          Text(format).tag(format)
        }
      }
      .pickerStyle(.segmented)
      ForEach(fonts, id: \.file) { weight in
        let file = "\(weight.file).\(format.lowercased())"
        SyIdLinkRow(title: weight.nameAr, detail: file, url: Site.url("/syid-assets/fonts/HayyakumAllah/\(format)/\(file)"))
      }
    } footer: {
      Text("يأتي بأربعة أوزان (Light وRegular وMedium وBold) بصيغ TTF وWOFF وWOFF2 لتناسب مختلف أغراض التصميم.")
    }
  }
}

// MARK: - Flag

private struct FlagSummarySection: View {
  let flag: SyIdData.Flag

  var body: some View {
    let size = "\(Int(flag.specs.gridWidth)) × \(Int(flag.specs.gridHeight))"
    Section {
      SyIdFlagDiagram(flag: flag).id("proportions")
      NavigationLink(state: Route.State.syId(SyIdFeature.State(page: .flag))) {
        Text("صفحة العلم الكاملة (نسخ 🇸🇾 والتحميل بدقة 4K)")
      }
      SyIdLinkRow(title: "PNG 4K (3840×2560)", url: Site.url("/syid-assets/downloads/syrian-flag-3840.png"))
      SyIdLinkRow(title: "SVG نظيف", url: Site.url("/syid-assets/downloads/syrian-flag.svg"))
      SyIdLinkRow(title: "مخطط النسب PNG", url: Site.url("/syid-assets/materials/syrian-flag-proportions.png"))
      SyIdLinkRow(title: "مخطط النسب SVG", url: Site.url("/syid-assets/materials/syrian-flag-proportions.svg"))
      SyIdLinkRow(title: "ملف DWG", url: Site.url("/syid-assets/materials/syrian-flag.dwg"))
    } header: {
      Text("العلم السوري ونسبه")
    } footer: {
      Text("مخطط النسب الهندسية للعلم السوري (\(size) وحدة بنسبة 2:3)، متاح بصيغ PNG بدقة 4K (3840×2560) وSVG وDWG.")
    }
  }
}

// MARK: - Guide and emblem files

private struct MaterialsSection: View {
  let data: SyIdData

  var body: some View {
    Section("المواد والدليل الإرشادي") {
      SyIdGuideRows(
        guide: data.flag.guide,
        title: data.flag.guide.titleAr,
        caption: "دليل النسب الهندسية ومعايرة الألوان للعلم السوري (PDF)",
        download: "تحميل الدليل (PDF)"
      )
    }

    Section {
      NavigationLink(state: Route.State.syId(SyIdFeature.State(page: .logo))) {
        Text("صفحة الشعار الكاملة")
      }
      .id("emblem")
      SyIdLinkRow(title: "تحميل الشعار (SVG)", url: Site.url("/syid-assets/materials/logo.ai.svg"))
      SyIdLinkRow(title: "تحميل PNG 4K", url: Site.url("/syid-assets/downloads/syrian-arab-republic-eagle-emblem-4k.png"))
      SyIdLinkRow(title: "تحميل PDF متّجه", url: Site.url("/syid-assets/downloads/syrian-arab-republic-eagle-emblem.pdf"))
      SyIdLinkRow(title: "تحميل الحزمة (ZIP)", url: URL(string: data.mediaBase + data.meta.officialZipPath))
      SyIdLinkRow(title: "الموقع الرسمي", systemImage: "arrow.up.forward.square", url: URL(string: data.meta.officialSiteUrl))
    } header: {
      Text("شعار الهوية والمواد الرسمية")
    } footer: {
      Text("الموقع الرسمي متوقف عن العمل حالياً، وتتوفر جميع المواد الرسمية المؤرشفة هنا للتحميل المباشر.")
    }
  }
}

// MARK: - Map

/// The web draws the provinces from a 164 KB GeoJSON and exports them as SVG
/// and GeoJSON in the browser. The app has neither the shapes nor the
/// exporter, so the map stays on the website's page.
private struct ProvinceMapSection: View {
  let mediaBase: String
  @Environment(\.openWebPage) private var openWebPage

  var body: some View {
    Section {
      if let page = Site.url("/syid") {
        Button {
          // Not `openURL`: that would open this screen again. Safari's sheet,
          // because the page's exports are downloads, which the app's own
          // web view does not save.
          openWebPage(page, style: .safariController)
        } label: {
          Label("خريطة سوريا التفاعلية (GeoJSON)", systemImage: "map")
        }
        .id("map")
      }
      SyIdLinkRow(title: "تحميل GeoJSON بدقة كاملة (R2)", url: URL(string: mediaBase + "/downloads/syria_provinces.geojson"))
      SyIdLinkRow(
        title: "خريطة سوريا صماء (Wikimedia)",
        systemImage: "arrow.up.forward.square",
        url: URL(string: "https://upload.wikimedia.org/wikipedia/commons/8/88/Blank_Syria_map.svg")
      )
      SyIdLinkRow(
        title: "خريطة تضاريس سوريا (Wikimedia)",
        systemImage: "arrow.up.forward.square",
        url: URL(string: "https://upload.wikimedia.org/wikipedia/commons/2/2d/Syria_physical_location_map.svg")
      )
    } header: {
      Text("خريطة سوريا الرقمية")
    } footer: {
      Text("تُعرض خريطة المحافظات السورية وتُصدَّر بصيغتي SVG وGeoJSON في صفحة الموقع، في قسم «خريطة سوريا الرقمية» قرب نهايتها.")
    }
  }
}
