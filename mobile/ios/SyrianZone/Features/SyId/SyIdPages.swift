import SwiftUI

// MARK: - Logo

/// The emblem (the web's /syid/logo): its files in every variant, what it
/// stands for, and the rules for using it, each with its source.
struct SyIdLogoPage: View {
  let data: SyIdData

  var body: some View {
    let logo = data.logo
    Section {
      VStack(alignment: .leading, spacing: 8) {
        SyIdPicture(logo.heroImage).frame(maxHeight: 240)
        Text(logo.heroImage.captionAr).font(.subheadline).foregroundStyle(.secondary)
        FormatsLine(text: "SVG · PNG 4K (3840×3840) · PNG 1080p · PDF")
      }
      .padding(.vertical, 4)
    } header: {
      Text("شعار الجمهورية العربية السورية الجديد (العقاب الذهبي)")
    }

    Section {
      ForEach(logo.variants.first?.downloads ?? []) { file in
        SyIdLinkRow(file)
      }
    } header: {
      Text("التحميل المباشر (النسخة الذهبية الرسمية)")
    } footer: {
      Text("خلفية شفافة")
    }

    Section {
      SyIdLinkRow(title: "تحميل الحزمة (ZIP)", url: URL(string: data.mediaBase + data.meta.officialZipPath))
      SyIdLinkRow(title: "الموقع الرسمي", systemImage: "arrow.up.forward.square", url: URL(string: data.meta.officialSiteUrl))
    } header: {
      Text("الحزمة الرسمية الكاملة (SVG + PDF + EPS + PNG)")
    } footer: {
      Text(data.meta.officialSiteNoteAr)
    }

    // The first part a link can open sits outside the ForEach (see `SyIdFeature.anchor`).
    if let first = logo.variants.first {
      variantSection(first, of: logo)
    }
    ForEach(logo.variants.dropFirst()) { variant in
      variantSection(variant, of: logo)
    }

    SourcedSection(title: "دلالات الشعار ورمزية العقاب الذهبي", items: logo.symbolism, anchor: "symbolism")
    SourcedSection(title: "ضوابط الاستخدام الرسمي للشعار", items: logo.usageRules, anchor: "usage-rules")
    SyIdQuestions(title: "الأسئلة الشائعة حول شعار سوريا الجديد", questions: logo.faq, showsSources: true)

    Section {
      SyIdPageRow(
        page: .flag,
        title: "علم سوريا الجديد: الصور والنسب والنسخ",
        detail: "نسخ إيموجي العلم 🇸🇾 وتحميل ملفات SVG وPNG 4K والنسب الهندسية والخلفيات."
      )
      .id("related")
      SyIdPageRow(
        page: .identity,
        title: "دليل الهوية البصرية السورية الشامل",
        detail: "لوحات الألوان والخطوط وأيقونات المحافظات الأربع عشرة وخريطة سوريا الرقمية."
      )
    }

    // The declaration is about the flag, not the emblem.
    SyIdSources(title: "المصادر الرسمية المرجعية", sources: data.meta.sources.filter { $0.id != "constitutional-declaration" })
  }

  private func variantSection(_ variant: SyIdData.LogoVariant, of logo: SyIdData.Logo) -> some View {
    Section {
      VStack(alignment: .leading, spacing: 8) {
        SyIdPicture(path: variant.previewPath, width: variant.previewWidth, height: variant.previewHeight, alt: variant.altAr)
          .frame(maxHeight: 144)
          .padding(24)
          // The web's two stages: the identity's charcoal and its wheat.
          .background(
            Color(hex: variant.previewBg == "dark" ? "#161616" : "#edebe0") ?? .clear,
            in: RoundedRectangle(cornerRadius: 12, style: .continuous)
          )
        Text(variant.titleAr).font(.headline)
        Text(variant.descriptionAr).font(.subheadline).foregroundStyle(.secondary)
      }
      .padding(.vertical, 4)
      .id(variant.id == logo.variants.first?.id ? "variants" : "variant-\(variant.id)")
      ForEach(variant.downloads) { file in
        SyIdLinkRow(file)
      }
    } header: {
      if variant.id == logo.variants.first?.id {
        Text("النسخ اللونية والأحادية للشعار")
      }
    } footer: {
      if variant.id == logo.variants.last?.id {
        Text("جميع النسخ المتوفرة من الأصول الرسمية للشعار: الذهبية للعرض الأساسي والسوداء للخلفيات الفاتحة والبيضاء للخلفيات الداكنة.")
      }
    }
  }
}

/// Statements with their sources: what the emblem means, how to use it.
private struct SourcedSection: View {
  let title: String
  let items: [SyIdData.SourcedItem]
  /// Names the first statement, so a link opens the page on this part.
  let anchor: String

  var body: some View {
    Section(title) {
      if let first = items.first {
        row(first).id(anchor)
      }
      ForEach(items.dropFirst()) { item in
        row(item)
      }
    }
  }

  private func row(_ item: SyIdData.SourcedItem) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(item.titleAr).font(.headline)
      Text(item.bodyAr).font(.subheadline).foregroundStyle(.secondary)
      if let url = URL(string: item.sourceUrl) {
        Link(destination: url) {
          Text(item.sourceLabelAr)
            .font(.caption)
            .multilineTextAlignment(.leading)
            .frame(minHeight: 44)
        }
        // Borderless, so the row itself is not the link.
        .buttonStyle(.borderless)
      }
    }
    .padding(.top, 4)
  }
}

/// The file formats a page offers: Latin, so left to right.
private struct FormatsLine: View {
  let text: String

  var body: some View {
    Text(text)
      .font(.caption2.monospaced())
      .foregroundStyle(.secondary)
      .environment(\.layoutDirection, .leftToRight)
  }
}

// MARK: - Flag

/// The flag (the web's /syid/flag): its emoji to copy, its files, its
/// proportions and colours, the wallpapers and the volunteer guide.
struct SyIdFlagPage: View {
  let data: SyIdData
  @Environment(\.dynamicTypeSize) private var dynamicTypeSize

  var body: some View {
    let flag = data.flag
    Section {
      VStack(alignment: .leading, spacing: 8) {
        SyIdPicture(flag.heroImage, isFramed: true)
        Text(flag.heroImage.captionAr).font(.subheadline).foregroundStyle(.secondary)
        FormatsLine(text: "SVG · PNG 4K (3840×2560) · Full HD · HD · DWG")
      }
      .padding(.vertical, 4)
    } header: {
      Text("علم الجمهورية العربية السورية الجديد")
    }

    Section {
      LabeledContent {
        SyIdCopyButton(value: flag.emoji) { copied in
          Label("نسخ \(flag.emoji)", systemImage: copied ? "checkmark" : "doc.on.doc")
        }
        .buttonStyle(.borderedProminent)
        .labelStyle(.titleAndIcon)
      } label: {
        Text(flag.emoji)
          .font(.largeTitle)
          .textSelection(.enabled)
          .accessibilityLabel("إيموجي علم سوريا")
      }
      .id("emoji")
    } header: {
      Text("نسخ إيموجي علم سوريا")
    } footer: {
      Text("انسخ الرمز مباشرة بضغطة واحدة، أو حدّده يدوياً للصقه في المحادثات والمنشورات.")
    }

    Section("المواصفة الدستورية (المادة 6)") {
      Text(flag.specs.constitutionalArticleAr)
      SyIdLinkRow(
        title: "المصدر: الإعلان الدستوري 2025 (سانا)",
        systemImage: "arrow.up.forward.square",
        url: URL(string: flag.specs.constitutionalSourceUrl)
      )
    }

    Section {
      if let first = flag.downloads.first {
        SyIdLinkRow(first).id("downloads")
      }
      ForEach(flag.downloads.dropFirst()) { file in
        SyIdLinkRow(file)
      }
    } header: {
      Text("تحميل علم سوريا بجميع الصيغ والأحجام")
    } footer: {
      FormatsLine(text: "Ratio \(flag.specs.aspectRatio)")
    }

    Section("النسب الهندسية للعلم السوري (\(Int(flag.specs.gridWidth)) × \(Int(flag.specs.gridHeight)) وحدة)") {
      SyIdFlagDiagram(flag: flag).id("proportions")
      ForEach(flag.proportionDownloads) { file in
        SyIdLinkRow(file)
      }
    }

    Section("أكواد ألوان العلم السوري والهوية البصرية") {
      // One column when the text is very large, so a code is not cut.
      let column = GridItem(dynamicTypeSize.isAccessibilitySize ? .flexible() : .adaptive(minimum: 140), spacing: 12)
      LazyVGrid(columns: [column], alignment: .leading, spacing: 12) {
        ForEach(flag.colors, id: \.hex) { color in
          VStack(alignment: .leading, spacing: 8) {
            Text(color.nameAr).font(.caption.weight(.semibold))
            SyIdSwatch(hex: color.hex, values: [color.hex, color.rgb])
          }
        }
      }
      .padding(.vertical, 4)
      .id("colors")
    }

    Section("لوحات ألوان الهوية البصرية السورية المرافقة") {
      ForEach(data.palettes, id: \.nameAr) { palette in
        SyIdPaletteRow(palette: palette)
      }
    }

    if let first = flag.wallpapers.first {
      wallpaperSection(first, of: flag)
    }
    ForEach(flag.wallpapers.dropFirst()) { wallpaper in
      wallpaperSection(wallpaper, of: flag)
    }

    Group {
      Section(flag.guide.titleAr) {
        SyIdGuideRows(guide: flag.guide, caption: flag.guide.noteAr, download: "تحميل الدليل الإرشادي (PDF)")
      }

      SyIdQuestions(title: "الأسئلة الشائعة", questions: flag.faq, showsSources: true)

      Section {
        SyIdPageRow(
          page: .logo,
          title: "شعار الجمهورية العربية السورية الجديد (العقاب الذهبي)",
          detail: "تحميل الشعار بصيغ SVG وPNG بدقة 4K وPDF بالنسخ الذهبية والأحادية مع دلالاته الرسمية."
        )
        .id("related")
        SyIdPageRow(
          page: .identity,
          title: "دليل الهوية البصرية السورية الشامل",
          detail: "الخطوط وأيقونات المحافظات الأربع عشرة وخريطة سوريا الرقمية."
        )
      }

      SyIdSources(title: "المصادر المرجعية", sources: data.meta.sources)
    }
  }

  private func wallpaperSection(_ wallpaper: SyIdData.Wallpaper, of flag: SyIdData.Flag) -> some View {
    Section {
      VStack(alignment: .leading, spacing: 8) {
        SyIdPicture(path: wallpaper.previewPath, width: wallpaper.width, height: wallpaper.height, alt: wallpaper.altAr, isFramed: true)
          .frame(maxHeight: 256)
        Text(wallpaper.titleAr).font(.headline)
        Text(wallpaper.descriptionAr).font(.subheadline).foregroundStyle(.secondary)
        FormatsLine(text: "\(Int(wallpaper.width)) × \(Int(wallpaper.height)) px · PNG 4K · SVG")
      }
      .padding(.vertical, 4)
      .id(wallpaper.id == flag.wallpapers.first?.id ? "wallpapers" : "wallpaper-\(wallpaper.id)")
      ForEach(wallpaper.downloads) { file in
        SyIdLinkRow(file)
      }
    } header: {
      if wallpaper.id == flag.wallpapers.first?.id {
        Text("خلفيات الهوية البصرية السورية")
      }
    }
  }
}
