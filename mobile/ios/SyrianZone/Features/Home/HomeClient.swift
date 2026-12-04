import ComposableArchitecture
import Foundation
import OpenAPIRuntime

/// Home's requests: the next event for its ticker, and Home's keys in the
/// signed-in account's settings.
@DependencyClient
struct HomeClient: Sendable {
  /// The first upcoming event in a governorate (`all` for every one).
  var upcomingEvent: @Sendable (_ governorate: String) async throws -> TodayEvent?
  var accountSettings: @Sendable () async throws -> HomeAccountSettings
  var saveAccountSettings: @Sendable (_ patch: HomeAccountSettings) async throws -> Void
}

extension DependencyValues {
  var homeClient: HomeClient {
    get { self[HomeClient.self] }
    set { self[HomeClient.self] = newValue }
  }
}

extension HomeClient: DependencyKey {
  static let liveValue = HomeClient(
    upcomingEvent: { governorate in
      try await Client.site.v1_events_today(query: .init(
        governorate: .init(rawValue: governorate) ?? .all,
        scope: .upcoming
      )).ok.body.json.data.events.first
    },
    accountSettings: {
      let session = AccountSession.shared
      try await session.renewIfNeeded()
      switch try await session.client.v1_user_show() {
      case .ok(let ok):
        let settings = try ok.body.json.data.settings
        return try settings?.converted(to: HomeAccountSettings.self) ?? HomeAccountSettings()
      case .unauthorized: throw session.refused()
      default: throw AccountError.failed("تعذّر تحميل إعدادات حسابك.")
      }
    },
    saveAccountSettings: { patch in
      let session = AccountSession.shared
      try await session.renewIfNeeded()
      // The server merges these keys into the account's settings and keeps
      // the others (`UserSettingsController`).
      let settings = Operations.V1_user_settings_update.Input.Body.JsonPayload.SettingsPayload(
        governorate: patch.governorate,
        eventsGovernorate: patch.eventsGovernorate,
        showWeather: patch.showWeather,
        showPrayerTimes: patch.showPrayerTimes,
        showEvents: patch.showEvents,
        customLinks: patch.customLinks?.map {
          .init(id: $0.id, label: $0.label, name: $0.name, title: $0.title, url: $0.url)
        }
      )
      switch try await session.client.v1_user_settings_update(body: .json(.init(settings: settings))) {
      case .ok: return
      case .unauthorized: throw session.refused()
      default: throw AccountError.failed("تعذّر حفظ إعداداتك في حسابك")
      }
    }
  )
}

// MARK: - Storage

extension SharedKey where Self == FileStorageKey<[CustomLink]>.Default {
  /// The person's own links on Home, in their order.
  static var customLinks: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "custom-links.json")), default: []]
  }
}

extension SharedKey where Self == AppStorageKey<Bool>.Default {
  static var homeShowsWeather: Self {
    Self[.appStorage("homeShowsWeather"), default: true]
  }

  static var homeShowsPrayerTimes: Self {
    Self[.appStorage("homeShowsPrayerTimes"), default: true]
  }

  static var homeShowsEvents: Self {
    Self[.appStorage("homeShowsEvents"), default: true]
  }
}

extension SharedKey where Self == AppStorageKey<String>.Default {
  /// `all`, or the slug of the governorate whose events Home shows.
  static var homeEventsGovernorate: Self {
    Self[.appStorage("homeEventsGovernorate"), default: "all"]
  }
}
