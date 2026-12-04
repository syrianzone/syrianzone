import ComposableArchitecture
import SwiftUI

/// Home, the website's `/`: the campaign notice, the search entry, today's
/// date with the weather and the next prayer, the person's pinned sections,
/// every section in the website's groups, the next event, the person's own
/// links, and the items they saved.
@Reducer
struct HomeFeature: Sendable {
  // MARK: - Destination

  @Reducer
  enum Destination {
    case editFavorites(EditFavoritesFeature)
    case settings(SettingsFeature)
    case linkForm(CustomLinkFormFeature)
  }

  /// What the home settings show or hide.
  enum Widget: Sendable {
    case weather, prayerTimes, events
  }

  // MARK: - Dependencies

  @Dependency(\.announcementClient) private var announcementClient
  @Dependency(\.apiClient) private var apiClient
  @Dependency(\.continuousClock) private var clock
  @Dependency(\.date.now) private var now
  @Dependency(\.homeClient) private var homeClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var path = StackState<Route.State>()
    @Presents var destination: Destination.State?
    var showsHomeSettings = false
    /// The custom links show their edit badges, and a tap edits a link.
    var editsLinks = false
    /// The website's popup as last fetched; nil before the first answer.
    var announcement: SiteAnnouncement?
    var prayer: PrayerTimes?
    /// The Damascus day (`2026-12-04`) that `prayer` is for.
    var prayerDay: String?
    var weather: Weather?
    var event: TodayEvent?
    /// The governorate that `prayer` and `weather` are for.
    var stripGovernorate: SyrianGovernorate?
    /// The account whose Home settings this device took.
    var syncedAccountID: Int?

    @Shared(.dismissedNotices) var dismissedNotices
    @Shared(.siteNavigation) var navigation
    @Shared(.favoriteSectionIDs) var favoriteIDs
    @Shared(.recentSectionIDs) var recents
    @Shared(.savedItems) var savedItems
    @Shared(.customLinks) var customLinks
    @Shared(.homeShowsWeather) var showsWeather
    @Shared(.homeShowsPrayerTimes) var showsPrayerTimes
    @Shared(.homeShowsEvents) var showsEvents
    @Shared(.homeEventsGovernorate) var eventsGovernorate
    /// The Roznama's place and method: Home shows the same times.
    @Shared(.roznamaGovernorate) var governorate
    @Shared(.prayerMethod) var prayerMethod
    @Shared(.account) var account

    var catalog: SectionCatalog {
      SectionCatalog(navigation: navigation)
    }

    var favorites: [AppSection] {
      let catalog = catalog
      return (favoriteIDs ?? catalog.defaultFavoriteIDs).compactMap(catalog.section)
    }

    /// The catalogue as the website's home shows it: without the sections
    /// an admin took off the home page.
    var groups: [SectionCatalog.Group] {
      let hidden = Set(navigation.items.filter { !$0.showOnHome }.map(\.id))
      return catalog.groups.compactMap { group in
        let sections = group.sections.filter { !hidden.contains($0.id) }
        return sections.isEmpty ? nil : .init(id: group.id, title: group.title, sections: sections)
      }
    }

    /// The announcement, while it is on and this version isn't closed.
    var shownAnnouncement: SiteAnnouncement? {
      guard
        let announcement,
        AnnouncementRule.isShown(enabled: announcement.enabled, version: announcement.version, dismissed: dismissedNotices)
      else { return nil }
      return announcement
    }

    /// Today's prayer timeline; empty until the times are in.
    var prayerMoments: [PrayerMoment] {
      guard let prayer, let day = prayerDay.flatMap(SyriaCalendar.parseISODay) else { return [] }
      return PrayerSchedule.moments(prayer.timings.additionalProperties, on: day)
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case path(StackActionOf<Route>)
    case destination(PresentationAction<Destination.Action>)
    case task
    /// The app came back to the front.
    case becameActive
    case refresh
    case announcementLoaded(SiteAnnouncement)
    case prayerLoaded(PrayerTimes?, day: String)
    case weatherLoaded(Weather?)
    case eventLoaded(TodayEvent?)
    case accountSettingsLoaded(HomeAccountSettings, accountID: Int)
    /// The server refused the account's token.
    case signedOut
    /// The root switches to the Search tab.
    case searchTapped
    case editFavoritesTapped
    case settingsTapped
    case removeSavedItems(IndexSet)
    case widgetToggled(Widget, Bool)
    case governorateSelected(SyrianGovernorate)
    case eventsGovernorateSelected(String)
    case addLinkTapped
    case editLinkTapped(CustomLink)
    case deleteLink(String)
  }

  // MARK: - Logic

  private enum CancelID {
    case announcement, announcementNow, prayer, weather, event, account
  }

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        // Asked again once the saved copy is ten minutes old: an admin who
        // turns the popup off or corrects its link must reach the app about
        // as fast as the website, which takes five. Home can stay on screen
        // for hours, so it asks again every ten minutes while it is there.
        // The saved copy still shows at once, so the notice is there offline.
        let announcement = Effect<Action>.run { [announcementClient, clock] send in
          while true {
            await Self.loadAnnouncement(announcementClient, send: send)
            try await clock.sleep(for: .seconds(CachePolicy.live.maxAge))
          }
        }
        .cancellable(id: CancelID.announcement, cancelInFlight: true)
        return .merge(announcement, loadStrip(&state), loadAccountSettings(state))

      case .becameActive:
        // Back from the background, the notice on screen can be hours old,
        // and the day can have changed. The cache's age check spares the
        // requests when nothing is old.
        let announcement = Effect<Action>.run { [announcementClient] send in
          await Self.loadAnnouncement(announcementClient, send: send)
        }
        .cancellable(id: CancelID.announcementNow, cancelInFlight: true)
        return .merge(announcement, loadStrip(&state))

      case .refresh:
        return loadStrip(&state, force: true)

      case .announcementLoaded(let announcement):
        state.announcement = announcement
        return .none

      case .prayerLoaded(let prayer, let day):
        state.prayer = prayer
        state.prayerDay = day
        return .none

      case .weatherLoaded(let weather):
        state.weather = weather
        return .none

      case .eventLoaded(let event):
        state.event = event
        return .none

      case .accountSettingsLoaded(let settings, let accountID):
        // Signed out, or another account, while the answer was on its way.
        guard state.account?.id == accountID else { return .none }
        state.syncedAccountID = accountID
        state.$customLinks.withLock { $0 = settings.links(device: $0) }
        if let shows = settings.showWeather {
          state.$showsWeather.withLock { $0 = shows }
        }
        if let shows = settings.showPrayerTimes {
          state.$showsPrayerTimes.withLock { $0 = shows }
        }
        if let shows = settings.showEvents {
          state.$showsEvents.withLock { $0 = shows }
        }
        if let governorate = settings.eventsGovernorate, !governorate.isEmpty, governorate != state.eventsGovernorate {
          state.$eventsGovernorate.withLock { $0 = governorate }
          state.event = nil
        }
        return loadStrip(&state)

      case .signedOut:
        state.$account.withLock { $0 = nil }
        state.syncedAccountID = nil
        return .none

      case .path(.push(_, let route)):
        state.$recents.recordSection(of: route)
        return .none

      case .destination(.presented(.settings(.pageTapped(let route)))):
        state.destination = nil
        state.path.append(route)
        return .none

      case .destination(.presented(.linkForm(.delegate(.save(let link))))):
        state.destination = nil
        state.$customLinks.withLock { links in
          if let index = links.firstIndex(where: { $0.id == link.id }) {
            links[index] = link
          } else {
            links.append(link)
          }
        }
        return saveToAccount(state, HomeAccountSettings(customLinks: state.customLinks))

      case .destination(.presented(.linkForm(.delegate(.delete(let id))))):
        state.destination = nil
        return deleteLink(id, &state)

      case .deleteLink(let id):
        return deleteLink(id, &state)

      case .binding, .path, .destination, .searchTapped:
        return .none

      case .editFavoritesTapped:
        state.destination = .editFavorites(EditFavoritesFeature.State())
        return .none

      case .settingsTapped:
        state.destination = .settings(SettingsFeature.State())
        return .none

      case .removeSavedItems(let offsets):
        state.$savedItems.withLock { $0.remove(atOffsets: offsets) }
        return .none

      case .widgetToggled(let widget, let shows):
        var patch = HomeAccountSettings()
        switch widget {
        case .weather:
          state.$showsWeather.withLock { $0 = shows }
          patch.showWeather = shows
        case .prayerTimes:
          state.$showsPrayerTimes.withLock { $0 = shows }
          patch.showPrayerTimes = shows
        case .events:
          state.$showsEvents.withLock { $0 = shows }
          patch.showEvents = shows
        }
        return .merge(loadStrip(&state), saveToAccount(state, patch))

      case .governorateSelected(let governorate):
        state.$governorate.withLock { $0 = governorate }
        return loadStrip(&state)

      case .eventsGovernorateSelected(let governorate):
        state.$eventsGovernorate.withLock { $0 = governorate }
        state.event = nil
        return .merge(loadStrip(&state), saveToAccount(state, HomeAccountSettings(eventsGovernorate: governorate)))

      case .addLinkTapped:
        state.destination = .linkForm(CustomLinkFormFeature.State())
        return .none

      case .editLinkTapped(let link):
        state.destination = .linkForm(CustomLinkFormFeature.State(link: link))
        return .none
      }
    }
    .forEach(\.path, action: \.path)
    .ifLet(\.$destination, action: \.destination)
  }

  /// The times, the weather and the event, each only while Home shows it.
  /// The saved copy comes first, and the cache asks the server only when
  /// that copy is old. The keys are the Roznama's, so both screens share
  /// one copy.
  private func loadStrip(_ state: inout State, force: Bool = false) -> Effect<Action> {
    let governorate = state.governorate
    if state.stripGovernorate != governorate {
      state.stripGovernorate = governorate
      state.prayer = nil
      state.weather = nil
    }
    let day = SyriaCalendar.isoDay(now)
    var effects: [Effect<Action>] = []
    if state.showsPrayerTimes {
      let method = state.prayerMethod
      effects.append(
        Effect<Action>.cached("prayer-times/\(governorate.rawValue)/\(method)/\(day)", policy: .weekly, force: force) { [apiClient] in
          try await apiClient.prayerTimes(governorate, method)
        } loaded: {
          .prayerLoaded($0, day: day)
        } failed: {
          .prayerLoaded(nil, day: day)
        }
        .cancellable(id: CancelID.prayer, cancelInFlight: true)
      )
    }
    if state.showsWeather {
      effects.append(
        Effect<Action>.cached("weather/\(governorate.rawValue)", policy: .hourly, force: force) { [apiClient] in
          try await apiClient.weather(governorate)
        } loaded: {
          .weatherLoaded($0)
        } failed: {
          .weatherLoaded(nil)
        }
        .cancellable(id: CancelID.weather, cancelInFlight: true)
      )
    }
    if state.showsEvents {
      let scope = state.eventsGovernorate
      effects.append(
        Effect<Action>.cached("events/upcoming/\(scope)/\(day)", policy: .hourly, force: force) { [homeClient] in
          try await homeClient.upcomingEvent(scope)
        } loaded: {
          .eventLoaded($0)
        } failed: {
          .eventLoaded(nil)
        }
        .cancellable(id: CancelID.event, cancelInFlight: true)
      )
    }
    return .merge(effects)
  }

  /// The account's Home settings, once for each account that signs in.
  private func loadAccountSettings(_ state: State) -> Effect<Action> {
    guard let id = state.account?.id, state.syncedAccountID != id else { return .none }
    return .run { [homeClient] send in
      let settings = try await homeClient.accountSettings()
      await send(.accountSettingsLoaded(settings, accountID: id))
    } catch: { error, send in
      // Offline or refused: the device's settings stay, and the next visit asks again.
      if Self.isSignedOut(error) {
        await send(.signedOut)
      }
    }
    .cancellable(id: CancelID.account, cancelInFlight: true)
  }

  /// Sends a change to the account, as the website does, when one is signed in.
  private func saveToAccount(_ state: State, _ patch: HomeAccountSettings) -> Effect<Action> {
    guard state.account != nil else { return .none }
    return .run { [homeClient] _ in
      try await homeClient.saveAccountSettings(patch)
    } catch: { error, send in
      // NOTE: the device keeps the change, but the account does not get it
      // until the next save of the same key. The website shows a toast here.
      if Self.isSignedOut(error) {
        await send(.signedOut)
      }
    }
  }

  private func deleteLink(_ id: String, _ state: inout State) -> Effect<Action> {
    state.$customLinks.withLock { $0.removeAll { $0.id == id } }
    if state.customLinks.isEmpty {
      state.editsLinks = false
    }
    return saveToAccount(state, HomeAccountSettings(customLinks: state.customLinks))
  }
}

extension HomeFeature {
  /// The saved announcement, then the server's when the saved one is due.
  fileprivate static func loadAnnouncement(_ client: AnnouncementClient, send: Send<Action>) async {
    do {
      for try await announcement in CachedLoad.values("announcement", policy: .live, fetch: client.current) {
        await send(.announcementLoaded(announcement))
      }
    } catch {
      // Without an answer Home shows no announcement: nothing to report.
    }
  }

  /// A refusal that ends the session: retrying would only meet it again.
  fileprivate static func isSignedOut(_ error: any Error) -> Bool {
    guard let error = error as? AccountError else { return false }
    return error == .signedOut || error == .banned
  }
}

extension HomeFeature.Destination.State: Equatable {}
