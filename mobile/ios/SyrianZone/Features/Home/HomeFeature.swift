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
    /// The account whose links this device holds as last read. Nil when
    /// the device must read the account again before it sends its list.
    var syncedAccountID: Int?
    /// Changes that the account has not been sent, merged as the website
    /// does. The links are not in it: they go as the whole list.
    var unsaved = HomeAccountSettings()
    /// Link changes that the account has not been sent.
    var linkEdits: [CustomLinkEdit] = []
    /// A read or a save of the account is on its way. The next one waits.
    var talksToAccount = false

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
    case accountReadFailed
    /// The changes had half a second of quiet, so they can go.
    case saveDue
    case accountSaveEnded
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
    case announcement, announcementNow, prayer, weather, event, saveDelay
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
        return .merge(announcement, loadStrip(&state), syncAccount(&state))

      case .becameActive:
        // Back from the background, the notice on screen can be hours old,
        // and the day can have changed. The cache's age check spares the
        // requests when nothing is old. The account's links can have changed
        // on the website, so they are read again before a change sends them.
        state.syncedAccountID = nil
        let announcement = Effect<Action>.run { [announcementClient] send in
          await Self.loadAnnouncement(announcementClient, send: send)
        }
        .cancellable(id: CancelID.announcementNow, cancelInFlight: true)
        return .merge(announcement, loadStrip(&state), syncAccount(&state))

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
        state.talksToAccount = false
        // Signed out, or another account, while the answer was on its way.
        guard state.account?.id == accountID else { return syncAccount(&state) }
        state.syncedAccountID = accountID
        // A change made while the answer was on its way is newer than it.
        let settings = settings.merging(state.unsaved)
        let links = state.linkEdits.reduce(settings.links(device: state.customLinks)) { $1.applied(to: $0) }
        state.$customLinks.withLock { $0 = links }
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
        return .merge(loadStrip(&state), syncAccount(&state))

      case .accountReadFailed:
        // Offline or refused: the device keeps its settings. The links wait
        // for a read, and the other changes go now.
        state.talksToAccount = false
        return saveChanges(&state)

      case .saveDue:
        return syncAccount(&state)

      case .accountSaveEnded:
        state.talksToAccount = false
        return syncAccount(&state)

      case .signedOut, .destination(.presented(.settings(.account(.signedOut)))):
        state.$account.withLock { $0 = nil }
        state.syncedAccountID = nil
        state.unsaved = HomeAccountSettings()
        state.linkEdits = []
        return .none

      case .destination(.presented(.settings(.account(.signedIn)))):
        // Signed in from the sheet on Home: Home does not appear again when
        // the sheet closes, so it reads the account's links now.
        state.syncedAccountID = nil
        return syncAccount(&state)

      case .path(.push(_, let route)):
        state.$recents.recordSection(of: route)
        return .none

      case .destination(.presented(.settings(.pageTapped(let route)))):
        state.destination = nil
        state.path.append(route)
        return .none

      case .destination(.presented(.linkForm(.delegate(.save(let link))))):
        state.destination = nil
        return editLinks(.save(link), &state)

      case .destination(.presented(.linkForm(.delegate(.delete(let id))))):
        state.destination = nil
        return editLinks(.delete(id), &state)

      case .deleteLink(let id):
        return editLinks(.delete(id), &state)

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
        return .merge(loadStrip(&state), save(patch, &state))

      case .governorateSelected(let governorate):
        state.$governorate.withLock { $0 = governorate }
        return .merge(loadStrip(&state), save(HomeAccountSettings(governorate: governorate.rawValue), &state))

      case .eventsGovernorateSelected(let governorate):
        state.$eventsGovernorate.withLock { $0 = governorate }
        state.event = nil
        return .merge(loadStrip(&state), save(HomeAccountSettings(eventsGovernorate: governorate), &state))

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

  /// Keeps a change for the account. Changes less than half a second apart
  /// go as one request, as on the website.
  private func save(_ patch: HomeAccountSettings, _ state: inout State) -> Effect<Action> {
    guard state.account != nil else { return .none }
    state.unsaved = state.unsaved.merging(patch)
    return .run { [clock] send in
      try await clock.sleep(for: .milliseconds(500))
      await send(.saveDue)
    }
    .cancellable(id: CancelID.saveDelay, cancelInFlight: true)
  }

  private func editLinks(_ edit: CustomLinkEdit, _ state: inout State) -> Effect<Action> {
    state.$customLinks.withLock { $0 = edit.applied(to: $0) }
    if state.customLinks.isEmpty {
      state.editsLinks = false
    }
    if state.account != nil {
      state.linkEdits.append(edit)
    }
    return save(HomeAccountSettings(), &state)
  }

  /// Starts the next request to the account. One runs at a time: the server
  /// merges a save into the settings it read, so two saves at once lose one,
  /// and a read that overlaps a save can answer with the older values. A
  /// read comes first when the device does not hold this account's links.
  private func syncAccount(_ state: inout State) -> Effect<Action> {
    guard let id = state.account?.id, !state.talksToAccount else { return .none }
    guard state.syncedAccountID == id else {
      state.talksToAccount = true
      return .run { [homeClient] send in
        try await send(.accountSettingsLoaded(homeClient.accountSettings(), accountID: id))
      } catch: { error, send in
        if Self.isSignedOut(error) {
          await send(.signedOut)
        }
        await send(.accountReadFailed)
      }
    }
    return saveChanges(&state)
  }

  /// Sends the merged changes in one request. The server replaces the whole
  /// list of links, so the links go only when the device holds the account's
  /// list with the changes on top.
  private func saveChanges(_ state: inout State) -> Effect<Action> {
    guard let id = state.account?.id, !state.talksToAccount else { return .none }
    var patch = state.unsaved
    // NOTE: until a read succeeds, the link changes wait in memory. If the
    // app quits first, the next read brings back the account's list.
    if state.syncedAccountID == id, !state.linkEdits.isEmpty {
      patch.customLinks = state.customLinks
      state.linkEdits = []
    }
    guard patch != HomeAccountSettings() else { return .none }
    state.unsaved = HomeAccountSettings()
    state.talksToAccount = true
    return .run { [homeClient, patch] send in
      try await homeClient.saveAccountSettings(patch)
      await send(.accountSaveEnded)
    } catch: { error, send in
      // NOTE: the device keeps the change, but the account does not get it
      // until the next save of the same key. The website shows a toast here.
      if Self.isSignedOut(error) {
        await send(.signedOut)
      }
      await send(.accountSaveEnded)
    }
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
