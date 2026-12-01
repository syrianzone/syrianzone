import ComposableArchitecture
import SwiftUI

/// One of the website's text pages (About, Privacy, Terms) or its hub of
/// statistics links. The text ships with the app, so there's nothing to load.
@Reducer
struct DocumentFeature: Sendable {
  @ObservableState
  struct State: Equatable {
    let page: SitePage
  }

  enum Action {}

  var body: some ReducerOf<Self> {
    EmptyReducer()
  }
}

// MARK: - View

struct DocumentView: View {
  let store: StoreOf<DocumentFeature>

  var body: some View {
    let document = store.page.document
    List {
      Section {
        Text(document.subtitle)
          .font(.subheadline)
          .foregroundStyle(.secondary)
          .listRowBackground(Color.clear)
      }
      ForEach(Array(document.sections.enumerated()), id: \.offset) { _, section in
        Section {
          if let title = section.title {
            SectionText(title: title, section: section)
          }
          ForEach(section.links, id: \.url) { link in
            if let url = URL(string: link.url) {
              Link(destination: url) { Label(link.title, systemImage: "link") }
            }
          }
        }
      }
    }
    .navigationTitle(document.title)
    .navigationBarTitleDisplayMode(.inline)
  }
}

/// A card's heading and text, as one row so nothing divides its paragraphs.
private struct SectionText: View {
  let title: String
  let section: SiteDocument.Section

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      VStack(alignment: .leading, spacing: 4) {
        Text(title)
          .font(.headline)
          .accessibilityAddTraits(.isHeader)
        if let subtitle = section.subtitle {
          Text(SiteDocument.rich(subtitle)).foregroundStyle(.secondary)
        }
      }
      ForEach(Array(section.blocks.enumerated()), id: \.offset) { _, block in
        switch block {
        case .paragraph(let text):
          Text(SiteDocument.rich(text))
        case .bullets(let items):
          VStack(alignment: .leading, spacing: 8) {
            ForEach(items, id: \.self) { item in
              HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text("•").foregroundStyle(.secondary).accessibilityHidden(true)
                Text(SiteDocument.rich(item))
              }
            }
          }
        case .entry(let title, let text):
          VStack(alignment: .leading, spacing: 4) {
            Text(SiteDocument.rich(title)).fontWeight(.semibold)
            Text(SiteDocument.rich(text)).foregroundStyle(.secondary)
          }
        }
      }
    }
    .font(.subheadline)
    // A stack shares its height out equally before it asks who needs more,
    // which cuts a two-line subtitle beside a short paragraph to one line.
    .fixedSize(horizontal: false, vertical: true)
    .padding(.vertical, 4)
  }
}

extension SiteDocument {
  /// The text's inline Markdown as SwiftUI draws it: bold, code, and links
  /// that go through the app's `openURL`. Text the parser refuses is shown
  /// as written.
  static func rich(_ markdown: String) -> AttributedString {
    let text = (try? AttributedString(markdown: markdown, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace)))
      ?? AttributedString(markdown)
    // A line takes its direction from its first letter, so an Arabic sentence
    // that opens with a Latin name ("Google OAuth: ...") would run left to
    // right. The mark is a right-to-left letter nobody sees.
    let isArabic = markdown.unicodeScalars.contains { (0x0600...0x06FF).contains($0.value) }
    return isArabic ? AttributedString("\u{200F}") + text : text
  }
}
