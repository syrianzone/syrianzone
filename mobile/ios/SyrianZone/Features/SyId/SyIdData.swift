import Foundation

/// The visual identity as the web bundles it (`resources/data/syid.json`, plus
/// the free font's files from the page itself), exported by scripts/generate.sh
/// to `Resources/syid.json`. Only what the screens show is decoded.
struct SyIdData: Decodable, Sendable {
  struct Source: Decodable, Identifiable, Sendable {
    let id: String
    let labelAr: String
    let url: String
  }

  struct Meta: Decodable, Sendable {
    let officialSiteUrl: String
    let officialSiteNoteAr: String
    let officialZipPath: String
    let sources: [Source]
  }

  struct PaletteColor: Decodable, Sendable {
    let hex: String
    let hsl: String
    let cmyk: String
    let oklch: String

    func value(_ format: ColorFormat) -> String {
      switch format {
      case .hex: hex
      case .hsl: hsl
      case .cmyk: cmyk
      case .oklch: oklch
      }
    }
  }

  enum ColorFormat: String, CaseIterable, Sendable {
    case hex = "HEX"
    case hsl = "HSL"
    case cmyk = "CMYK"
    case oklch = "OKLCH"
  }

  struct Palette: Decodable, Sendable {
    let nameAr: String
    let colors: [PaletteColor]
  }

  struct Picture: Decodable, Sendable {
    let path: String
    let width: Double
    let height: Double
    let altAr: String
    let captionAr: String
  }

  /// A file on the website.
  struct Download: Decodable, Identifiable, Sendable {
    let id: String
    let format: String
    let labelAr: String?
    let path: String
    let dimensionsAr: String
    let sizeLabel: String
  }

  struct LogoVariant: Decodable, Identifiable, Sendable {
    let id: String
    let titleAr: String
    let descriptionAr: String
    let previewPath: String
    let previewWidth: Double
    let previewHeight: Double
    /// `light` or `dark`: what the variant is meant to sit on.
    let previewBg: String
    let altAr: String
    let downloads: [Download]
  }

  /// A statement with where it comes from: what the emblem means, how to use it.
  struct SourcedItem: Decodable, Identifiable, Sendable {
    let id: String
    let titleAr: String
    let bodyAr: String
    let sourceLabelAr: String
    let sourceUrl: String
  }

  struct Logo: Decodable, Sendable {
    let heroImage: Picture
    let variants: [LogoVariant]
    let symbolism: [SourcedItem]
    let usageRules: [SourcedItem]
    let faq: [Question]
  }

  struct FlagSpecs: Decodable, Sendable {
    let aspectRatio: String
    let gridWidth: Double
    let gridHeight: Double
    let stripeHeight: Double
    let starSize: Double
    let starGap: Double
    let starSideMargin: Double
    let constitutionalArticleAr: String
    let constitutionalSourceUrl: String
    let diagramAriaLabelAr: String
  }

  struct FlagColor: Decodable, Sendable {
    let nameAr: String
    let hex: String
    let rgb: String
  }

  struct Wallpaper: Decodable, Identifiable, Sendable {
    let id: String
    let titleAr: String
    let descriptionAr: String
    let previewPath: String
    let altAr: String
    let width: Double
    let height: Double
    let downloads: [Download]
  }

  struct Guide: Decodable, Sendable {
    let titleAr: String
    let contributorNameAr: String
    let contributorUrl: String
    let noteAr: String
    let previewPath: String
    let previewWidth: Double
    let previewHeight: Double
    let altAr: String
    let pdfUrl: String
  }

  struct Flag: Decodable, Sendable {
    let emoji: String
    let heroImage: Picture
    let specs: FlagSpecs
    /// The stripes from the top, then the stars.
    let colors: [FlagColor]
    let downloads: [Download]
    let proportionDownloads: [Download]
    let wallpapers: [Wallpaper]
    let guide: Guide
    let faq: [Question]
  }

  struct Question: Decodable, Identifiable, Sendable {
    let id: String
    let questionAr: String
    let answerAr: String
    let sourceLabelAr: String
    let sourceUrl: String
  }

  /// A weight of the free typeface: its file's name without the extension.
  struct FontWeight: Decodable, Sendable {
    let nameAr: String
    let file: String
  }

  let meta: Meta
  let palettes: [Palette]
  let logo: Logo
  let flag: Flag
  let faq: [Question]
  /// Where the official archive is kept (the web's `MEDIA_BASE`).
  let mediaBase: String
  let fonts: [FontWeight]

  static let shared: SyIdData = Bundled.load("syid")
}

// MARK: - Governorate stamps

/// The governorate stamps as shapes the app draws itself, so it can recolour
/// them as the web's poster themes do (`Resources/syid-stamps.json`, made by
/// scripts/syid-stamps.ts from the page's SVG files).
struct SyIdStamps: Decodable, Sendable {
  /// The two colours a stamp is printed in.
  struct Theme: Decodable, Identifiable, Sendable {
    let id: String
    let name: String
    let primary: String
    let bg: String
  }

  enum Paint: String, Decodable, Sendable {
    /// The theme's `primary`.
    case ink
    /// The theme's `bg`.
    case paper
  }

  /// One or more outlines painted alike. `d` and `clip` are SwiftUI `Path`
  /// descriptions (`x y m x y l … c h`) in the stamps' common box.
  struct Layer: Decodable, Sendable {
    let fill: Paint?
    /// Outlined in ink, 1.6 units wide with round ends.
    let stroke: Bool?
    let clip: String?
    let d: String
  }

  struct Stamp: Decodable, Identifiable, Sendable {
    let id: String
    let nameAr: String
    let landmarkAr: String
    /// The SVG's name under `/syid-assets/icons/governorates/with-frame/`.
    let file: String
    let layers: [Layer]
  }

  let themes: [Theme]
  let width: Double
  let height: Double
  /// What every stamp has, drawn under its own layers: the perforated frame.
  let frame: [Layer]
  let stamps: [Stamp]

  static let shared: SyIdStamps = Bundled.load("syid-stamps")
}

// MARK: - Labels on a swatch

enum SyIdColor {
  /// Whether black is easier to read than white on `#rrggbb`: the one with
  /// the higher WCAG contrast. Black on a luminance L contrasts
  /// (L + 0.05) / 0.05 and white 1.05 / (L + 0.05), which cross at 0.179.
  static func isLight(_ hex: String) -> Bool {
    guard hex.count == 7, hex.hasPrefix("#"), let value = UInt32(hex.dropFirst(), radix: 16) else { return false }
    let linear = [16, 8, 0].map { shift -> Double in
      let channel = Double((value >> shift) & 0xFF) / 255
      return channel <= 0.04045 ? channel / 12.92 : pow((channel + 0.055) / 1.055, 2.4)
    }
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2] > 0.179
  }
}
