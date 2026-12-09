@testable import SyrianZone
import Foundation
import Testing

/// The website's rule for its popup (`UnblockSyriaNotification.tsx`): shown
/// while it is on, closed once per version.
struct AnnouncementRuleTests {
  @Test
  func showsWhileOnAndNotClosed() {
    #expect(AnnouncementRule.isShown(enabled: true, version: 4, dismissed: []))
  }

  @Test
  func staysClosedForTheVersionThatWasClosed() {
    let dismissed: Set = [AnnouncementRule.noticeID(version: 4)]
    #expect(!AnnouncementRule.isShown(enabled: true, version: 4, dismissed: dismissed))
  }

  @Test
  func showsAgainWhenAnAdminSavesANewVersion() {
    let dismissed: Set = [AnnouncementRule.noticeID(version: 4)]
    #expect(AnnouncementRule.isShown(enabled: true, version: 5, dismissed: dismissed))
  }

  @Test
  func neverShowsWhenOff() {
    #expect(!AnnouncementRule.isShown(enabled: false, version: 4, dismissed: []))
  }

  @Test
  func anotherNoticeBeingClosedDoesNotHideIt() {
    #expect(AnnouncementRule.isShown(enabled: true, version: 4, dismissed: ["currency-legal:2026-08-20"]))
  }
}
