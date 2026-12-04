import ComposableArchitecture
import SwiftUI

// MARK: - Section

/// One section of Syrian Zone, as the website's navigation lists it
/// (`/api/v1/bootstrap` → `navigation.items`). Its `id` is the website's
/// section id (`phonebook`, `crossings`, …): favorites and recents store it,
/// so they stay valid as sections move between web and native.
struct AppSection: Equatable, Identifiable, Sendable {
  let id: String
  let title: String
  let subtitle: String?
  let groupID: String
  /// The website page (or external site) for this section.
  let webURL: URL?
  /// The website's icon for this section (`SectionIcons/<key>` in the asset
  /// catalogue, copied by `scripts/generate.sh`).
  var iconKey: String?

  /// The native screen, when the app has one; otherwise the section opens
  /// its website page in the in-app browser.
  var route: Route.State? {
    Self.nativeRoutes[id]?()
  }

  var isNative: Bool {
    Self.nativeRoutes[id] != nil
  }

  /// The bundled website icon, when there is one.
  var iconAsset: String? {
    // The site's own icon by key; a section without one (an external
    // project) is bundled under its id (scripts/export-section-icons.sh).
    let name = "SectionIcons/\(iconKey ?? id)"
    return UIImage(named: name) == nil ? nil : name
  }

  var systemImage: String {
    Self.symbols[id] ?? "square.grid.2x2"
  }

  var tint: Color {
    Self.tints[id] ?? .accentColor
  }

  /// Sections with a native screen. Adding a feature = one line here.
  private static let nativeRoutes: [String: @Sendable () -> Route.State] = [
    "phonebook": { .phonebook(PhonebookFeature.State()) },
    "crossings": { .crossings(CrossingsFeature.State()) },
    "govapps": { .govApps(GovAppsFeature.State()) },
    "transit": { .transit(TransitFeature.State()) },
    "governorates": { .governorates(GovernoratesFeature.State()) },
    "wild": { .wildlife(WildlifeFeature.State()) },
    "promises": { .promises(PromisesFeature.State()) },
    "ministries": { .ministries(MinistriesFeature.State()) },
    "house": { .house(HouseFeature.State()) },
    "tierlist": { .tierList(TierListFeature.State()) },
    "compass": { .compass(CompassFeature.State()) },
    "govtcvs": { .cvs(CVsFeature.State()) },
    "syofficial": { .syOfficial(SyOfficialFeature.State()) },
    "roznama": { .roznama(RoznamaFeature.State()) },
    "muslim": { .muslim(PrayerFeature.State()) },
    "mishwar": { .places(PlacesFeature.State()) },
    "abroad": { .abroad(AbroadFeature.State()) },
    "sites": { .sites(SitesFeature.State()) },
    "contributors": { .contributors(ContributorsFeature.State()) },
    "atlas": { .atlas(AtlasFeature.State()) },
    "fakenews": { .fakeNews(FakeNewsFeature.State()) },
    "priorities": { .priorities(PrioritiesFeature.State()) },
    "justice": { .justice(JusticeFeature.State()) },
    "currency": { .currency(CurrencyFeature.State()) },
    "board": { .board(BoardFeature.State()) }
  ]

  /// The fallback for sections the website has no icon for (or whose icon
  /// isn't bundled yet).
  private static let symbols: [String: String] = [
    "roznama": "calendar",
    "muslim": "moon.stars.fill",
    "games": "gamecontroller.fill",
    "transit": "bus.fill",
    "mishwar": "mappin.and.ellipse",
    "board": "rectangle.3.group.fill",
    "compass": "safari.fill",
    "fakenews": "questionmark.bubble.fill",
    "tierlist": "chart.bar.fill",
    "promises": "checklist",
    "govtcvs": "person.text.rectangle.fill",
    "priorities": "list.number",
    "crossings": "road.lanes",
    "recipes": "fork.knife",
    "answers": "bubble.left.and.bubble.right.fill",
    "syofficial": "checkmark.seal.fill",
    "phonebook": "phone.fill",
    "sites": "globe",
    "contributors": "person.3.sequence.fill",
    "govapps": "apps.iphone",
    "house": "person.3.fill",
    "justice": "scale.3d",
    "syid": "paintpalette.fill",
    "atlas": "map.fill",
    "codex": "chevron.left.forwardslash.chevron.right",
    "flag_replacer": "flag.fill",
    "joory": "sparkles",
    "jard": "doc.text.magnifyingglass",
    "news": "newspaper.fill",
    "president": "crown.fill",
    "currency": "banknote.fill",
    "governorates": "map",
    "wild": "pawprint.fill",
    "ministries": "building.columns.fill"
  ]

  private static let tints: [String: Color] = [
    "phonebook": .red,
    "crossings": .orange,
    "govapps": .blue,
    "transit": .indigo,
    "governorates": .teal,
    "wild": .brown,
    "promises": .green,
    "ministries": .purple,
    "house": .pink,
    "muslim": .mint,
    "roznama": .cyan,
    "games": .yellow,
    "mishwar": .orange,
    "currency": .green,
    "news": .gray
  ]
}

// MARK: - Catalogue

/// Every section, grouped as the website groups them.
struct SectionCatalog: Equatable, Sendable {
  struct Group: Equatable, Identifiable, Sendable {
    let id: String
    let title: String
    let sections: [AppSection]
  }

  let groups: [Group]
  /// The website's navbar order; first-launch favorites come from it.
  let navbarOrder: [String]

  init(navigation: SiteNavigation) {
    let known = Set(navigation.groups.map(\.id))
    let sections = navigation.items
      .filter(\.enabled)
      .sorted { ($0.groupOrder ?? .max, $0.sortOrder) < ($1.groupOrder ?? .max, $1.sortOrder) }
      .map { item in
        AppSection(
          id: item.id,
          title: item.title,
          subtitle: item.subtitle,
          groupID: SiteGrouping.groupID(group: item.group, isInternal: item.isInternal, known: known),
          webURL: Site.url(item.href),
          iconKey: item.iconKey
        )
      }
    let byGroup = Dictionary(grouping: sections, by: \AppSection.groupID)
    let titles = navigation.groups.map { ($0.id, $0.title) } + [(SiteGrouping.otherID, SiteGrouping.otherTitle)]
    groups = titles.compactMap { id, title in
      byGroup[id].map { Group(id: id, title: title, sections: $0) }
    }
    navbarOrder = navigation.navbarOrder
  }

  var sections: [AppSection] {
    groups.flatMap(\.sections)
  }

  func section(_ id: String) -> AppSection? {
    sections.first { $0.id == id }
  }

  /// First-launch favorites: the website's navbar order, keeping sections the
  /// app shows natively so the first taps never land on a web page.
  var defaultFavoriteIDs: [String] {
    let native = sections.filter(\.isNative).map(\.id)
    let ordered = navbarOrder.filter(native.contains) + native.filter { !navbarOrder.contains($0) }
    return Array(ordered.prefix(4))
  }

  /// The navigation shipped in the app (`Resources/navigation.json`), used
  /// until the first refresh and whenever the network is unavailable.
  static let bundledNavigation: SiteNavigation = {
    guard
      let url = Bundle.main.url(forResource: "navigation", withExtension: "json"),
      let data = try? Data(contentsOf: url),
      let navigation = try? JSONDecoder().decode(SiteNavigation.self, from: data)
    else {
      fatalError("Resources/navigation.json is missing or no longer matches the API spec.")
    }
    return navigation
  }()
}

extension SharedKey where Self == FileStorageKey<SiteNavigation>.Default {
  /// The latest site navigation, refreshed at most once a day.
  static var siteNavigation: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "navigation.json")), default: SectionCatalog.bundledNavigation]
  }
}

extension SharedKey where Self == AppStorageKey<Double>.Default {
  /// When `siteNavigation` was last fetched (seconds since 1970).
  static var siteNavigationFetchedAt: Self {
    Self[.appStorage("siteNavigationFetchedAt"), default: 0]
  }
}

// MARK: - Website URLs

enum Site {
  static let baseURL = URL(string: "https://syrian.zone")!

  /// Resolves a site-relative path (`/promises`) or an absolute URL.
  static func url(_ string: String?) -> URL? {
    guard let string, !string.isEmpty else { return nil }
    if string.hasPrefix("/") {
      return URL(string: string, relativeTo: baseURL)?.absoluteURL
    }
    return URL(string: string)
  }

  /// `syrianzone://mishwar/hama?x=1` → `https://syrian.zone/mishwar/hama?x=1`.
  static func url(appLink: URL) -> URL? {
    guard var components = URLComponents(url: appLink, resolvingAgainstBaseURL: false) else { return nil }
    let host = components.host ?? ""
    components.scheme = baseURL.scheme
    components.host = baseURL.host()
    components.path = "/" + host + components.path
    return components.url
  }

  static func isSite(_ url: URL) -> Bool {
    guard let host = url.host()?.lowercased() else { return false }
    return host == "syrian.zone" || host == "www.syrian.zone"
  }
}
