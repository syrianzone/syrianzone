@testable import SyrianZone
import Foundation
import Testing

/// The three text pages are data typed by hand from the website's pages:
/// these catch a slip that would otherwise only show as a dead link or as
/// stray Markdown in the middle of a paragraph.
struct SiteDocumentTests {
  /// Every string a page draws, headings included.
  static func texts(of page: SitePage) -> [String] {
    let document = page.document
    return [document.title, document.subtitle] + document.sections.flatMap { section -> [String] in
      [section.title, section.subtitle].compactMap(\.self) + section.blocks.flatMap { block -> [String] in
        switch block {
        case .paragraph(let text): [text]
        case .bullets(let items): items
        case .entry(let title, let text): [title, text]
        }
      }
    }
  }

  /// The targets of a string's inline `[label](url)` links.
  static func inlineLinks(in text: String) -> [String] {
    text.components(separatedBy: "](").dropFirst().map { String($0.prefix { $0 != ")" }) }
  }

  @Test(arguments: SitePage.allCases)
  func everyLinkIsAbsoluteAndSecure(page: SitePage) {
    let links = page.document.sections.flatMap(\.links).map(\.url) + Self.texts(of: page).flatMap(Self.inlineLinks)
    for link in links {
      #expect(URL(string: link)?.scheme == "https", "\(link)")
      #expect(URL(string: link)?.host()?.isEmpty == false, "\(link)")
    }
  }

  @Test(arguments: SitePage.allCases)
  func noTextIsBlankOrCarriesALongDash(page: SitePage) {
    for text in Self.texts(of: page) {
      #expect(!text.trimmingCharacters(in: .whitespaces).isEmpty)
      #expect(!text.contains("\u{2013}") && !text.contains("\u{2014}"), "\(text)")
    }
  }

  @Test(arguments: SitePage.allCases)
  func everyCardHasAHeadingOrIsOnlyLinks(page: SitePage) {
    for section in page.document.sections {
      #expect(section.title != nil || section.blocks.isEmpty)
      #expect(!section.blocks.isEmpty || !section.links.isEmpty)
    }
  }

  @Test
  func aPathReadsLeftToRightInsideArabic() {
    #expect(SiteDocument.ltr("/api/v1/*") == "\u{2066}/api/v1/*\u{2069}")
  }

  #if canImport(SwiftUI)
  /// Markdown that failed to parse, or parsed into something else, leaves
  /// its marks in what the person reads.
  @Test(arguments: SitePage.allCases)
  func markdownLeavesNoMarksInTheText(page: SitePage) {
    for text in Self.texts(of: page) {
      let shown = String(SiteDocument.rich(text).characters)
      #expect(!shown.contains("**") && !shown.contains("](") && !shown.contains("`"), "\(shown)")
    }
  }

  @Test
  func anArabicSentenceThatOpensWithALatinNameStaysRightToLeft() {
    #expect(SiteDocument.rich("**Google OAuth:** لإدارة تسجيل الدخول الآمن.").characters.first == "\u{200F}")
    #expect(SiteDocument.rich("Waleed Khamees").characters.first == "W")
  }

  @Test(arguments: SitePage.allCases)
  func everyInlineLinkIsTappable(page: SitePage) {
    for text in Self.texts(of: page) {
      let tappable = SiteDocument.rich(text).runs.compactMap { $0.link?.absoluteString }
      #expect(Set(tappable) == Set(Self.inlineLinks(in: text)), "\(text)")
    }
  }
  #endif
}
