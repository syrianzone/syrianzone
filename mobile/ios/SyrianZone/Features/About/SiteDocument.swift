import Foundation

/// A page the website writes as a React component (About, Privacy, Terms,
/// Stats), kept as data so one view draws them all. One `Section` is one card
/// of the website's page, in the same order, so a change there is the same
/// change here.
///
/// Text is inline Markdown: `**bold**`, `[label](https://…)` and `` `code` ``.
/// Every URL is absolute: a `https://syrian.zone/…` link opens the native
/// screen when the app has one.
struct SiteDocument: Equatable, Sendable {
  let title: String
  let subtitle: String
  let sections: [Section]

  struct Section: Equatable, Sendable {
    /// Nil for the links under the last card.
    var title: String?
    var subtitle: String?
    var blocks: [Block] = []
    /// The card's buttons, drawn as rows under its text.
    var links: [Link] = []
  }

  enum Block: Equatable, Sendable {
    case paragraph(String)
    case bullets([String])
    /// A titled paragraph: a card inside the card, or a credit.
    case entry(String, String)
  }

  struct Link: Equatable, Sendable {
    let title: String
    let url: String
  }
}

/// The website pages drawn from a `SiteDocument`; the raw value is the path.
enum SitePage: String, CaseIterable, Sendable {
  case about
  case privacy
  case terms
  case stats

  var document: SiteDocument {
    switch self {
    case .about: .about
    case .privacy: .privacy
    case .terms: .terms
    case .stats: .stats
    }
  }
}

extension SiteDocument {
  /// A path or handle inside Arabic text, isolated so its slashes and `@`
  /// stay where they were typed: the website's `<span dir="ltr">`.
  static func ltr(_ text: String) -> String {
    "\u{2066}\(text)\u{2069}"
  }
}
