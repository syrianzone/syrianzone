import ComposableArchitecture
import CoreSpotlight
import SwiftUI
import UniformTypeIdentifiers

/// Puts the person's saved items and favourite sections in Spotlight, so
/// searching the phone for «باب الهوى» or «الروزنامة» opens them in the app.
/// Each item's identifier is the link that opens it.
enum SpotlightIndex {
  private static let savedDomain = "zone.syrian.saved"
  private static let sectionsDomain = "zone.syrian.sections"

  static func update(saved: [SavedItem], favorites: [AppSection]) async {
    let savedItems = saved.compactMap { item -> CSSearchableItem? in
      guard let url = item.route?.webURL ?? fallbackURL(item) else { return nil }
      let attributes = CSSearchableItemAttributeSet(contentType: .content)
      attributes.title = item.title
      attributes.contentDescription = item.subtitle
      attributes.keywords = [item.title, item.subtitle].compactMap(\.self)
      return CSSearchableItem(uniqueIdentifier: url.absoluteString, domainIdentifier: savedDomain, attributeSet: attributes)
    }
    let sectionItems = favorites.compactMap { section -> CSSearchableItem? in
      guard let url = section.webURL else { return nil }
      let attributes = CSSearchableItemAttributeSet(contentType: .content)
      attributes.title = section.title
      attributes.contentDescription = section.subtitle
      return CSSearchableItem(uniqueIdentifier: url.absoluteString, domainIdentifier: sectionsDomain, attributeSet: attributes)
    }
    let index = CSSearchableIndex.default()
    try? await index.deleteSearchableItems(withDomainIdentifiers: [savedDomain, sectionsDomain])
    try? await index.indexSearchableItems(savedItems + sectionItems)
  }

  /// A saved phone number has no screen of its own: it opens the phonebook.
  private static func fallbackURL(_ item: SavedItem) -> URL? {
    if case .phone = item.kind {
      return Site.url("/phonebook")
    }
    return nil
  }

  /// The link a Spotlight result carries, when the app is opened from one.
  static func url(from activity: NSUserActivity) -> URL? {
    (activity.userInfo?[CSSearchableItemActivityIdentifier] as? String).flatMap(URL.init(string:))
  }
}

/// Keeps Spotlight in step with what's saved and pinned, and opens what the
/// person picks there (or what a Siri shortcut asks for).
struct SpotlightSync: ViewModifier {
  @Shared(.savedItems) private var savedItems
  @Shared(.favoriteSectionIDs) private var favoriteIDs
  @Shared(.siteNavigation) private var navigation

  let open: (URL) -> Void

  init(open: @escaping (URL) -> Void) {
    self.open = open
  }

  func body(content: Content) -> some View {
    content
      .onContinueUserActivity(CSSearchableItemActionType) { activity in
        if let url = SpotlightIndex.url(from: activity) {
          open(url)
        }
      }
      .onChange(of: IntentLinks.shared.pending, initial: true) { _, url in
        guard let url else { return }
        IntentLinks.shared.pending = nil
        open(url)
      }
      .task(id: Signature(saved: savedItems.map(\.id), favorites: favoriteIDs)) {
        let catalog = SectionCatalog(navigation: navigation)
        let ids = favoriteIDs ?? catalog.defaultFavoriteIDs
        await SpotlightIndex.update(saved: savedItems, favorites: ids.compactMap(catalog.section))
      }
  }

  private struct Signature: Equatable {
    let saved: [String]
    let favorites: [String]?
  }
}
