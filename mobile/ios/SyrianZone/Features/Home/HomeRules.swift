import Foundation

// MARK: - Custom links

/// A link the person added to Home, in the shape the website stores on the
/// device (`customLinks`) and on the account (`settings.customLinks`). The
/// website writes `name`. Older writes used `label` or `title`. The account
/// keeps no `icon`, because the server drops it.
struct CustomLink: Codable, Equatable, Identifiable, Sendable {
  var id: String
  var url: String
  var name: String?
  var label: String?
  var title: String?
  var icon: String?

  /// The name the person gave, from whichever key holds one.
  var givenName: String? {
    [name, label, title].compactMap { $0.map(CustomLinkDraft.trim) }.first { !$0.isEmpty }
  }

  var displayName: String {
    givenName ?? url
  }

  /// What the tile opens: only an http or https address, as on the website.
  var safeURL: URL? {
    CustomLinkDraft.isWebAddress(url) ? URL(string: url) : nil
  }

  /// The emoji the person chose. Nil means the site's own icon. `🔗` was
  /// the website's placeholder for no emoji.
  var emoji: String? {
    guard let icon, !icon.isEmpty, icon != "🔗" else { return nil }
    return icon
  }

  /// The site's icon from Google's favicon service, as the website shows it.
  var faviconURL: URL? {
    let address = CustomLinkDraft.isWebAddress(url) ? url : "https://\(url)"
    guard let host = URL(string: address)?.host(), !host.isEmpty else { return nil }
    return URL(string: "https://www.google.com/s2/favicons?domain=\(host)&sz=64")
  }
}

/// The add and edit forms, with the website's checks on save
/// (`AddLinkDialog.tsx`, `EditLinkDialog.tsx`).
struct CustomLinkDraft: Equatable, Sendable {
  static let urlError = "الرابط يجب أن يبدأ بـ http:// أو https://"
  /// The website's field takes four characters.
  static let iconLength = 4

  var name = ""
  var url = ""
  var icon = ""

  static func trim(_ text: String) -> String {
    text.trimmingCharacters(in: .whitespacesAndNewlines)
  }

  static func isWebAddress(_ text: String) -> Bool {
    text.hasPrefix("http://") || text.hasPrefix("https://")
  }

  /// The name and the address are filled in, so the form can save.
  var isComplete: Bool {
    !Self.trim(name).isEmpty && !Self.trim(url).isEmpty
  }

  /// The message under the address, or nil when the address can be saved.
  var urlProblem: String? {
    Self.isWebAddress(Self.trim(url)) ? nil : Self.urlError
  }

  /// `link` with the trimmed fields. Its other keys stay as they are.
  func applied(to link: CustomLink) -> CustomLink {
    var link = link
    link.name = Self.trim(name)
    link.url = Self.trim(url)
    link.icon = Self.trim(icon)
    return link
  }
}

extension CustomLinkDraft {
  init(link: CustomLink) {
    self.init(name: link.givenName ?? "", url: link.url, icon: link.emoji ?? "")
  }
}

// MARK: - Account settings

/// Home's keys in the account's settings (`GET /v1/user`, then
/// `PATCH /v1/user/settings`). A key that the account does not hold is nil.
/// As a patch, only the keys that are not nil go to the server.
struct HomeAccountSettings: Decodable, Equatable, Sendable {
  var customLinks: [CustomLink]?
  var showWeather: Bool?
  var showPrayerTimes: Bool?
  var showEvents: Bool?
  var eventsGovernorate: String?
  /// The place for the prayer times and the weather. Home sends it, as the
  /// website's Home does, and does not read it.
  var governorate: String?

  /// This patch with `newer` on top: the last change of a key wins, as in
  /// the website's `accountSettings.ts`.
  func merging(_ newer: Self) -> Self {
    Self(
      customLinks: newer.customLinks ?? customLinks,
      showWeather: newer.showWeather ?? showWeather,
      showPrayerTimes: newer.showPrayerTimes ?? showPrayerTimes,
      showEvents: newer.showEvents ?? showEvents,
      eventsGovernorate: newer.eventsGovernorate ?? eventsGovernorate,
      governorate: newer.governorate ?? governorate
    )
  }

  /// The website's rule (`readCustomLinks`): the account's links when it
  /// holds the key, an empty list too, and else the device's. A link keeps
  /// the emoji that this device gave it, because the account cannot store one.
  func links(device: [CustomLink]) -> [CustomLink] {
    guard let customLinks else { return device }
    let icons = Dictionary(device.map { ($0.id, $0.icon) }) { first, _ in first }
    return customLinks.map { link in
      var link = link
      if link.icon == nil, let icon = icons[link.id] {
        link.icon = icon
      }
      return link
    }
  }
}

/// A change to the person's links. The device applies it at once. The
/// account takes the whole list, so a change that the account has not been
/// sent is applied again on the list that a read of the account brings.
enum CustomLinkEdit: Equatable, Sendable {
  case save(CustomLink)
  case delete(String)

  func applied(to links: [CustomLink]) -> [CustomLink] {
    var links = links
    switch self {
    case .save(let link):
      if let index = links.firstIndex(where: { $0.id == link.id }) {
        links[index] = link
      } else {
        links.append(link)
      }
    case .delete(let id):
      links.removeAll { $0.id == id }
    }
    return links
  }
}

// MARK: - Upcoming event

enum UpcomingEvent {
  /// Where "كل الفعاليات" goes, and where an event goes when its own link
  /// is not a web address (`safeEventUrl` in `F3aliaEvents.tsx`).
  static let platform = URL(string: "https://app.f3alia.com")!

  static func url(_ raw: String?) -> URL {
    let text = CustomLinkDraft.trim(raw ?? "")
    guard
      text.range(of: "^https?://", options: [.regularExpression, .caseInsensitive]) != nil,
      let url = URL(string: text)
    else { return platform }
    return url
  }
}
