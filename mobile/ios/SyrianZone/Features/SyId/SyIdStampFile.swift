import Foundation

/// A governorate stamp as the file the website gives for a colour theme
/// (`recolorSvg` and the download's name in `SyidClient.tsx`).
enum SyIdStampFile {
  /// The artwork in a theme's colours: its one ink becomes `primary`, and
  /// its white fills become `background`.
  static func recolored(_ svg: String, primary: String, background: String) -> String {
    // The six-digit white first: the web's pattern tries `fff` first, which
    // would leave `fff` behind a `#ffffff`. The artwork only has `#fff`.
    let white = "#(?:ffffff|fff)"
    return [
      ("#04018c", primary),
      ("fill:\\s*\(white)", "fill: \(background)"),
      ("fill=\"\(white)\"", "fill=\"\(background)\"")
    ].reduce(svg) { text, rule in
      text.replacingOccurrences(
        of: rule.0,
        with: NSRegularExpression.escapedTemplate(for: rule.1),
        options: [.regularExpression, .caseInsensitive]
      )
    }
  }

  static func name(governorate: String, theme: String) -> String {
    "أيقونة_\(governorate)_\(theme).svg"
  }
}
