import ComposableArchitecture
import SwiftUI

/// الروزنامة, the Syrian day at a glance (the web's /roznama): the Gregorian
/// date in Levantine month names and the Hijri date, prayer times with the
/// next prayer, the weather, Ramadan and the next official holiday, the
/// year's holidays and today's events. Holidays and Ramadan are bundled or
/// computed, so they show offline. The rest is three small requests per
/// governorate. A signed-in person's governorate and method also go to the
/// account, as on the web.
@Reducer
struct RoznamaFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient
  @Dependency(\.date.now) private var now
  @Dependency(\.roznamaClient) private var roznamaClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    @Shared(.roznamaGovernorate) var governorate
    @Shared(.prayerMethod) var prayerMethod
    @Shared(.hidePassedHolidays) var hidePassedHolidays
    @Shared(.account) var account
    var prayer: PrayerTimes?
    /// The Damascus day (`2026-11-30`) the prayer times and events are for.
    var loadedDay: String?
    /// The governorate and the method the times on screen, or on their way,
    /// are for. The prayer page changes the shared ones too.
    var askedGovernorate: SyrianGovernorate?
    var askedMethod: Int?
    var prayerLoading: LoadingState = .idle
    /// Weather is a nicety: when it fails the card just doesn't show.
    var weather: Weather?
    var events: TodayEvents?
    var eventsLoading: LoadingState = .idle
    var allGovernorateEvents = false
    /// Why the last choice did not reach the account.
    var accountSaveError: String?

    /// The events from `now`'s day on, by date and time.
    func upcomingEvents(on now: Date) -> [TodayEvent] {
      let today = SyriaCalendar.isoDay(now)
      return (events?.events ?? [])
        .filter { $0.eventDate >= today }
        .sorted { ($0.eventDate, $0.eventTime ?? "") < ($1.eventDate, $1.eventTime ?? "") }
    }
  }

  // MARK: - Action

  enum Action {
    case task
    /// The screen reappeared, the app came back, or midnight passed: reload
    /// when the Damascus day is no longer the one on screen.
    case dayCheck
    case refresh
    case governorateSelected(SyrianGovernorate)
    case prayerMethodSelected(Int)
    case hidePassedHolidaysToggled
    case allGovernorateEventsToggled
    case retryPrayerTapped
    case retryEventsTapped
    case prayerLoaded(PrayerTimes)
    case prayerFailed
    case weatherLoaded(Weather?)
    case eventsLoaded(TodayEvents)
    case eventsFailed
    case accountSaved
    case accountSaveFailed(AccountError)
  }

  private enum CancelID {
    case prayer, weather, events
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        // A load still open when the screen last went away (the Ramadan
        // link pushes over it) was cancelled with it.
        state.prayerLoading.abandonInFlight()
        state.eventsLoading.abandonInFlight()
        return reloadIfStale(&state)

      case .dayCheck:
        return reloadIfStale(&state)

      case .refresh:
        return .merge(loadPrayer(&state, force: true), loadWeather(state, force: true), loadEvents(&state, force: true))

      case .governorateSelected(let governorate):
        guard governorate != state.governorate else { return .none }
        state.$governorate.withLock { $0 = governorate }
        state.prayer = nil
        state.weather = nil
        state.events = nil
        return .merge(
          loadPrayer(&state),
          loadWeather(state),
          loadEvents(&state),
          saveToAccount(&state)
        )

      case .prayerMethodSelected(let method):
        guard method != state.prayerMethod else { return .none }
        state.$prayerMethod.withLock { $0 = method }
        return .merge(loadPrayer(&state), saveToAccount(&state))

      case .hidePassedHolidaysToggled:
        state.$hidePassedHolidays.withLock { $0.toggle() }
        return .none

      case .allGovernorateEventsToggled:
        state.allGovernorateEvents.toggle()
        state.events = nil
        return loadEvents(&state)

      case .retryPrayerTapped:
        return loadPrayer(&state)

      case .retryEventsTapped:
        return loadEvents(&state)

      case .prayerLoaded(let prayer):
        state.prayerLoading = .idle
        state.prayer = prayer
        state.loadedDay = SyriaCalendar.isoDay(now)
        return .none

      case .prayerFailed:
        state.prayerLoading = .failed
        return .none

      case .weatherLoaded(let weather):
        state.weather = weather
        return .none

      case .eventsLoaded(let events):
        state.eventsLoading = .idle
        state.events = events
        return .none

      case .eventsFailed:
        state.eventsLoading = .failed
        return .none

      case .accountSaved:
        // The newest save carries both choices: an older one's error is over.
        state.accountSaveError = nil
        return .none

      case .accountSaveFailed(let error):
        // The choice stays on the device. A refused session is over.
        if error == .signedOut || error == .banned {
          state.$account.withLock { $0 = nil }
        }
        state.accountSaveError = error.errorDescription
        return .none
      }
    }
  }

  /// Yesterday's timings must not sit on today, nor one governorate's or
  /// method's under the name another screen has since chosen. Else it
  /// asks again for what a cancelled load left out.
  private func reloadIfStale(_ state: inout State) -> Effect<Action> {
    let newDay = state.loadedDay.map { $0 != SyriaCalendar.isoDay(now) } ?? false
    let newPlace = state.askedGovernorate != state.governorate
    if newDay || newPlace || state.askedMethod != state.prayerMethod {
      state.prayer = nil
      state.events = nil
      if newPlace {
        state.weather = nil
      }
      return .merge(loadPrayer(&state), loadWeather(state), loadEvents(&state))
    }
    var gaps: [Effect<Action>] = []
    if state.prayer == nil, state.prayerLoading == .idle {
      gaps.append(loadPrayer(&state))
      if state.weather == nil {
        gaps.append(loadWeather(state))
      }
    }
    if state.events == nil, state.eventsLoading == .idle {
      gaps.append(loadEvents(&state))
    }
    return .merge(gaps)
  }

  /// Today's timings, kept per day: a saved copy never stands in for
  /// another day's, and today's is not asked for twice.
  private func loadPrayer(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.prayerLoading = .loading
    let governorate = state.governorate
    let method = state.prayerMethod
    state.askedGovernorate = governorate
    state.askedMethod = method
    let key = "prayer-times/\(governorate.rawValue)/\(method)/\(SyriaCalendar.isoDay(now))"
    return Effect.cached(key, policy: .weekly, force: force) { [apiClient] in
      try await apiClient.prayerTimes(governorate, method)
    } loaded: {
      .prayerLoaded($0)
    } failed: {
      .prayerFailed
    }
    .cancellable(id: CancelID.prayer, cancelInFlight: true)
  }

  private func loadWeather(_ state: State, force: Bool = false) -> Effect<Action> {
    let governorate = state.governorate
    return Effect.cached("weather/\(governorate.rawValue)", policy: .hourly, force: force) { [apiClient] in
      try await apiClient.weather(governorate)
    } loaded: {
      .weatherLoaded($0)
    } failed: {
      .weatherLoaded(nil)
    }
    .cancellable(id: CancelID.weather, cancelInFlight: true)
  }

  private func loadEvents(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.eventsLoading = .loading
    let scope = state.allGovernorateEvents ? nil : state.governorate
    let key = "events/\(scope?.rawValue ?? "all")/\(SyriaCalendar.isoDay(now))"
    return Effect.cached(key, policy: .hourly, force: force) { [apiClient] in
      try await apiClient.events(scope)
    } loaded: {
      .eventsLoaded($0)
    } failed: {
      .eventsFailed
    }
    .cancellable(id: CancelID.events, cancelInFlight: true)
  }

  /// Sends both choices through `RoznamaClient`, which keeps the saves in
  /// order. A guest's choice stays on the device, as on the web.
  private func saveToAccount(_ state: inout State) -> Effect<Action> {
    state.accountSaveError = nil
    guard state.account != nil else { return .none }
    return .run { [roznamaClient, governorate = state.governorate, method = state.prayerMethod] send in
      try await roznamaClient.saveSettings(governorate, method)
      await send(.accountSaved)
    } catch: { error, send in
      // A newer choice took this save's place before it was sent.
      guard !(error is CancellationError) else { return }
      await send(.accountSaveFailed((error as? AccountError) ?? .failed("تعذّر حفظ إعداداتك في حسابك")))
    }
  }
}

extension PrayerTimes {
  /// `21 جُمادى الآخرة 1448 هـ`, the announced date the timings come with.
  var hijriLabel: String? {
    hijri.map { "\($0.day) \($0.month) \($0.year) هـ" }
  }
}

// MARK: - View

struct RoznamaView: View {
  let store: StoreOf<RoznamaFeature>
  @Environment(\.scenePhase) private var scenePhase

  var body: some View {
    // Once a minute is enough for the day, the next prayer and the holiday
    // countdown; the seconds tick inside their own text views.
    TimelineView(.everyMinute) { context in
      let now = context.date
      // The web's order: Ramadan, the day, the next occasion, the prayer
      // times, the holidays, the events and the decree's notes.
      List {
        RoznamaRamadanSection(now: now)
        RoznamaTodaySection(store: store, now: now)
        RoznamaNextSection(store: store, now: now)
        RoznamaPrayerSection(store: store, now: now)
        RoznamaHolidaysSection(store: store, now: now)
        RoznamaEventsSection(store: store, now: now)
        RoznamaDecreeSection()
      }
      .onChange(of: SyriaCalendar.isoDay(now)) { store.send(.dayCheck) }
    }
    .refreshable { await store.send(.refresh).finish() }
    .navigationTitle("الروزنامة")
    .task { await store.send(.task).finish() }
    // The prayer page writes the same two keys.
    .onChange(of: store.governorate) { store.send(.dayCheck) }
    .onChange(of: store.prayerMethod) { store.send(.dayCheck) }
    .onChange(of: scenePhase) { _, phase in
      if phase == .active {
        store.send(.dayCheck)
      }
    }
  }
}
