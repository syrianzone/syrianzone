import ComposableArchitecture
import SwiftUI

/// الهوية البصرية: the state's visual identity (the web's /syid), with its
/// colours, typefaces, flag and files. Everything but the pictures ships with
/// the app, and the files stay on the website: a row opens its link.
@Reducer
struct SyIdFeature: Sendable {
  // MARK: - State

  @ObservableState
  struct State: Equatable {
    /// The part of the page a link opens on (`/syid#fonts`); nil for the top.
    var anchor: String?
  }

  // MARK: - Action

  enum Action {}

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    EmptyReducer()
  }
}

// MARK: - View

struct SyIdView: View {
  let store: StoreOf<SyIdFeature>
  private let data = SyIdData.shared

  var body: some View {
    SyIdList(anchor: store.anchor) {
      Section {
        Link(destination: Site.baseURL.appending(path: "syid/logo")) {
          IdentityPageRow(
            title: "شعار الجمهورية العربية السورية (العقاب الذهبي)",
            detail: "تحميل الشعار بالنسخ الذهبية والأحادية مع دلالاته الرسمية وضوابط استخدامه.",
            formats: "SVG · PNG 4K (3840×3840) · PDF",
            picture: data.logo.heroImage
          )
        }
        Link(destination: Site.baseURL.appending(path: "syid/flag")) {
          IdentityPageRow(
            title: "علم سوريا الجديد: النسخ والتحميل والنسب",
            detail: "نسخ إيموجي العلم 🇸🇾 وتحميل الملفات والنسب الهندسية 2:3 وأكواد الألوان والخلفيات.",
            formats: "SVG · PNG 4K (3840×2560) · DWG",
            picture: data.flag.heroImage
          )
        }
      } footer: {
        Text("دليل متكامل للمواد الرقمية والملفات الرسمية المتصلة بالهوية البصرية السورية: الشعار والعلم ولوحات الألوان والخطوط وأيقونات المحافظات.")
      }

      // Many people looking for «هوية» want the identity card, not this page.
      Section {
        SyIdLinkRow(title: "تطبيق الشؤون المدنية الرسمي لحجز المواعيد والوثائق", systemImage: "chevron.forward", url: Site.url("/govapps/civic"))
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
      ProvinceMapSection(mediaBase: data.mediaBase)
      SyIdQuestions(title: "الأسئلة الشائعة حول الهوية البصرية السورية", questions: data.faq)
    }
    .navigationTitle("الهوية البصرية")
  }
}

/// One of the section's other pages, with its picture.
private struct IdentityPageRow: View {
  let title: String
  let detail: String
  let formats: String
  let picture: SyIdData.Picture

  var body: some View {
    HStack(spacing: 12) {
      SyIdPicture(picture).frame(width: 72, height: 56)
      VStack(alignment: .leading, spacing: 2) {
        Text(title).font(.body.weight(.medium)).foregroundStyle(Color.primary)
        Text(detail).font(.caption).foregroundStyle(.secondary)
        Text(formats)
          .font(.caption2.monospaced())
          .foregroundStyle(.secondary)
          .environment(\.layoutDirection, .leftToRight)
      }
      .multilineTextAlignment(.leading)
    }
    .padding(.vertical, 2)
    .accessibilityElement(children: .combine)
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
          alt: "خط قمرة الرسمي المعتمد في الهوية البصرية السورية"
        )
        .clipShape(RoundedRectangle(cornerRadius: 8))
        Text("خط قمرة (Qomra Font)").font(.headline)
        Text("الخط المعتمد في نصوص الهوية البصرية السورية الجديدة، من تصميم وكالة iWantype.")
          .font(.subheadline)
          .foregroundStyle(.secondary)
      }
      .padding(.vertical, 4)
      .id("fonts")
      LabeledContent("رمز الخصم (25%)") {
        SyIdCopyButton(value: "syrianzone") { copied in
          Label("syrianzone", systemImage: copied ? "checkmark" : "doc.on.doc")
            .font(.body.monospaced())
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
      SyIdFlagDiagram(flag: flag).id("flag")
      SyIdLinkRow(title: "صفحة العلم الكاملة (نسخ 🇸🇾 والتحميل بدقة 4K)", systemImage: "chevron.forward", url: Site.url("/syid/flag"))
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
    let guide = data.flag.guide
    Section("المواد والدليل الإرشادي") {
      VStack(alignment: .leading, spacing: 8) {
        Text(guide.titleAr).font(.headline)
        SyIdPicture(path: guide.previewPath, width: guide.previewWidth, height: guide.previewHeight, alt: guide.altAr)
          .clipShape(RoundedRectangle(cornerRadius: 8))
        Text("دليل النسب الهندسية ومعايرة الألوان للعلم السوري (PDF)").font(.caption).foregroundStyle(.secondary)
      }
      .padding(.vertical, 4)
      .id("materials")
      SyIdLinkRow(title: "إعداد: \(guide.contributorNameAr)", systemImage: "arrow.up.forward.square", url: URL(string: guide.contributorUrl))
      SyIdLinkRow(title: "تحميل الدليل (PDF)", url: URL(string: guide.pdfUrl))
    }

    Section {
      SyIdLinkRow(title: "صفحة الشعار الكاملة", systemImage: "chevron.forward", url: Site.url("/syid/logo"))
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
          // Not `openURL`: that would open this screen again.
          openWebPage(page)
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
      Text("تُعرض خريطة المحافظات السورية وتُصدَّر بصيغتي SVG وGeoJSON في صفحة الموقع.")
    }
  }
}
