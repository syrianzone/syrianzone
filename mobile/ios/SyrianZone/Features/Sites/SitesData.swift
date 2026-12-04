import Foundation

/// The website's rules for the Syrian websites directory (`Pages/Sites/SitesClient.tsx`).
enum SiteRules {
  /// The name a type goes by in the filter and on a card (`getTypeDisplayName`).
  static func typeName(_ type: String) -> String {
    if type.contains("مدونة شخصية") {
      return "المدونات الشخصية"
    }
    if type.contains("شركة") || type.contains("مبادرة") {
      return "المواقع التعريفية"
    }
    if type.contains("مجلة") || type.contains("إخباري") {
      return "المدونات والمواقع الإخبارية"
    }
    return type
  }

  /// Each type once, sorted, as the filter offers them.
  static func types(_ types: [String?]) -> [String] {
    Set(types.compactMap(\.nonEmpty)).sorted()
  }

  /// Each tag once, trimmed and sorted, as the tag filter offers them.
  static func tags(_ tags: [String]) -> [String] {
    Set(tags.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }).sorted()
  }

  /// What the search reads (`siteSearchText`).
  static func searchText(name: String, description: String?, url: String, tags: [String]) -> String {
    "\(name) \(description ?? "") \(url) \(tags.joined(separator: " "))"
  }

  /// The count in Arabic, as the website writes it (`formatSiteTotal`).
  static func total(_ count: Int) -> String {
    switch (count, count % 100) {
    case (1, _): "موقع واحد"
    case (2, _): "موقعين"
    case (_, 3...10): "\(count) مواقع"
    case (_, 0...2): "\(count) موقع"
    default: "\(count) موقعاً"
    }
  }

  /// The list comes from an outside sheet, so only http and https open.
  static func safeURL(_ string: String?) -> URL? {
    guard
      let url = (string?.trimmingCharacters(in: .whitespacesAndNewlines)).nonEmpty.flatMap(URL.init(string:)),
      let scheme = url.scheme?.lowercased(),
      scheme == "http" || scheme == "https",
      url.host() != nil
    else { return nil }
    return url
  }

  /// The site's own icon when it is a web address, else the favicon the
  /// website asks Google for (`getSiteIconUrl`).
  static func iconURL(iconUrl: String?, url: String) -> URL? {
    if let icon = safeURL(iconUrl) {
      return icon
    }
    guard let host = URL(string: url)?.host() else { return nil }
    var favicon = URLComponents(string: "https://www.google.com/s2/favicons")
    favicon?.queryItems = [URLQueryItem(name: "domain", value: host), URLQueryItem(name: "sz", value: "64")]
    return favicon?.url
  }
}

/// The directory's filter (`useDirectory`): the query, folded the Arabic way,
/// must occur in the search text, and a chosen type or tag must be the site's.
struct SiteFilter: Equatable, Sendable {
  var query = ""
  var type: String?
  var tag: String?

  func admits(text: String, type siteType: String?, tags: [String]) -> Bool {
    text.matches(query) && (type == nil || siteType == type) && (tag.map { tags.contains($0) } ?? true)
  }
}
