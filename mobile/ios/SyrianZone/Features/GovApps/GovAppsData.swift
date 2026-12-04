import Foundation

/// Where a government app can be had, as the website's platform filter names them.
enum GovAppPlatform: String, CaseIterable, Sendable {
  case android
  case apple
  case official

  var label: String {
    switch self {
    case .android: "أندرويد"
    case .apple: "آيفون"
    case .official: "الموقع الرسمي"
    }
  }

  var systemImage: String {
    switch self {
    case .android: "arrow.down.app"
    case .apple: "apple.logo"
    case .official: "globe"
    }
  }

  /// What a screen reader says for the app's link on this platform.
  func linkLabel(_ name: String) -> String {
    switch self {
    case .android: "تحميل \(name) لأندرويد"
    case .apple: "تحميل \(name) لآيفون"
    case .official: "الموقع الرسمي لـ \(name)"
    }
  }

  /// Each platform with a link that is not blank, in the website's order.
  static func links(android: String?, apple: String?, official: String?) -> [GovAppLink] {
    zip(allCases, [android, apple, official]).compactMap { platform, link in
      (link?.trimmingCharacters(in: .whitespacesAndNewlines)).nonEmpty
        .flatMap(URL.init(string:))
        .map { GovAppLink(platform: platform, url: $0) }
    }
  }
}

struct GovAppLink: Equatable, Sendable {
  let platform: GovAppPlatform
  let url: URL
}

/// The website's rules for the government apps pages (`Pages/GovApps`).
enum GovAppRules {
  /// The website shows this icon (`DEFAULT_GOVAPP_ICON`, on the media base of
  /// `resources/data/media.json`) for an app that has none of its own.
  static let defaultIcon = "https://pub-1d51b625c56e4fd085c58a79672e1b15.r2.dev/govapps/mofa/icon.webp"

  static func iconURL(_ icon: String?) -> URL? {
    URL(string: icon.nonEmpty ?? defaultIcon)
  }

  /// What the search reads: the Arabic name and the description (`appSearchText`).
  static func searchText(name: String, description: String?) -> String {
    "\(name) \(description ?? "")"
  }

  /// The directory's filter (`useDirectory`): the query, folded the Arabic
  /// way, must occur in the search text. With platforms chosen, an app stays
  /// when it offers one of them. The order of `apps` is kept.
  static func results<App>(
    _ apps: [App],
    query: String,
    platforms: Set<GovAppPlatform>,
    text: (App) -> String,
    offers: (App) -> [GovAppPlatform]
  ) -> [App] {
    apps.filter { app in
      text(app).matches(query) && (platforms.isEmpty || offers(app).contains { platforms.contains($0) })
    }
  }

  /// The overview card: the guide's own text, else the description, in
  /// paragraphs split at blank lines.
  static func overview(_ overview: String?, description: String?) -> [String] {
    (overview.nonEmpty ?? description.nonEmpty ?? "")
      .components(separatedBy: "\n\n")
      .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
      .filter { !$0.isEmpty }
  }

  static func androidButton(source: String?, isDirectApk: Bool) -> String {
    switch source ?? (isDirectApk ? "direct_apk" : nil) {
    case "google_play": "حمّل من Google Play"
    case "direct_apk": "حمّل ملف APK الرسمي (أندرويد)"
    case "telegram": "حمّل لأندرويد عبر تيليجرام"
    case "huawei_appgallery": "حمّل من AppGallery"
    case "website": "حمّل لأندرويد من الموقع الرسمي"
    default: "حمّل لأندرويد"
    }
  }

  static func appleButton(source: String?) -> String {
    switch source {
    case "app_store": "حمّل من App Store"
    case "testflight": "حمّل عبر TestFlight (آيفون)"
    case "telegram": "حمّل لآيفون عبر تيليجرام"
    case "website": "حمّل لآيفون من الموقع الرسمي"
    default: "حمّل لآيفون"
    }
  }

  static func androidSource(_ source: String?) -> String? {
    switch source {
    case "google_play": "متجر Google Play"
    case "direct_apk": "ملف APK مباشر من الموقع الرسمي"
    case "telegram": "قناة تيليجرام الرسمية"
    case "huawei_appgallery": "متجر Huawei AppGallery"
    case "website": "صفحة التحميل على الموقع الرسمي"
    default: nil
    }
  }

  /// The verification card's "supported systems" row. The website shows a
  /// dash for an app with no links.
  static func supportedSystems(_ platforms: [GovAppPlatform]) -> String {
    let names = platforms.map { platform in
      switch platform {
      case .android: "أندرويد"
      case .apple: "آيفون (iOS)"
      case .official: "ويب"
      }
    }
    return names.isEmpty ? "—" : names.joined(separator: " · ")
  }

  /// The day the app was checked, as `28 تشرين الثاني 2026`. The website
  /// shows it only beside at least one identifier.
  static func verifiedLabel(verifiedAt: String?, updatedAt: String?, hasIdentifiers: Bool) -> String? {
    guard hasIdentifiers, let day = verifiedAt.nonEmpty ?? updatedAt.nonEmpty else { return nil }
    return SyriaCalendar.parseISODay(day).map { SyriaCalendar.label($0) } ?? day
  }

  /// A notice stays up through its `expires_at` day in UTC, the server's
  /// time zone (`GovApp::activeNotice`). The server drops an expired one, and
  /// this check covers a saved copy.
  static func noticeIsActive(expiresAt: String?, now: Date) -> Bool {
    guard let expiresAt = expiresAt.nonEmpty else { return true }
    return String(expiresAt.prefix(10)) >= now.formatted(Date.ISO8601FormatStyle(timeZone: .gmt).year().month().day())
  }
}
