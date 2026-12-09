import Foundation

/// When Home shows the website's popup. The website records a closed popup
/// as `site_popup_dismissed_v<version>`, and every save by an admin is a new
/// version (`SiteSettingsService::savePopup`), so an edited one shows again.
enum AnnouncementRule {
  /// What `DismissibleNotice` records when this version is closed.
  static func noticeID(version: Int) -> String {
    "announcement:\(version)"
  }

  static func isShown(enabled: Bool, version: Int, dismissed: Set<String>) -> Bool {
    enabled && !dismissed.contains(noticeID(version: version))
  }
}
