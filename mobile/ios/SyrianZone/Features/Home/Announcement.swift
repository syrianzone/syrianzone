import ComposableArchitecture
import OpenAPIRuntime
import SwiftUI

/// The website's popup as an admin wrote it (`/v1/bootstrap`, `data.popup`).
typealias SiteAnnouncement = Operations.V1_bootstrap_show.Output.Ok.Body.JsonPayload.DataPayload.PopupPayload

@DependencyClient
struct AnnouncementClient: Sendable {
  var current: @Sendable () async throws -> SiteAnnouncement
}

extension DependencyValues {
  var announcementClient: AnnouncementClient {
    get { self[AnnouncementClient.self] }
    set { self[AnnouncementClient.self] = newValue }
  }
}

extension AnnouncementClient: DependencyKey {
  static let liveValue = AnnouncementClient(
    current: {
      // The navigation's request, asked again: the answer carries an ETag and
      // five minutes of freshness, so this one is the URL cache or a 304.
      try await Client.site.v1_bootstrap_show().ok.body.json.data.popup
    }
  )
}

/// The popup as a notice at the top of Home. Its close button is the
/// website's "later": both record this version as closed.
struct AnnouncementNotice: View {
  let announcement: SiteAnnouncement
  @Environment(\.openURL) private var openURL

  var body: some View {
    DismissibleNotice(id: AnnouncementRule.noticeID(version: announcement.version), tint: .accentColor) {
      VStack(alignment: .leading, spacing: 8) {
        Text(announcement.title).font(.headline)
        Text(announcement.description).font(.subheadline)
        if let url = URL(string: announcement.link) {
          Button(announcement.buttonText) { openURL(url) }
            .buttonStyle(.borderedProminent)
        }
      }
    }
    // In a list row a button of the default style takes every tap on the
    // row: without this, a tap on the text would close the notice.
    .buttonStyle(.borderless)
  }
}
