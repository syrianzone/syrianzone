import ComposableArchitecture
import SwiftUI

/// الروزنامة — the Syrian day at a glance (the web's /roznama): the Gregorian
/// date in Levantine month names and the Hijri date, prayer times with the
/// next prayer, the weather, Ramadan and the next official holiday, the
/// year's holidays and today's events. Holidays and Ramadan are bundled, so
/// they show offline; the rest is three small requests per governorate.
@Reducer
struct RoznamaFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    @Shared(.roznamaGovernorate) var governorate
    @Shared(.prayerMethod) var prayerMethod
    @Shared(.hidePassedHolidays) var hidePassedHolidays
    var prayer: PrayerTimes?
    var prayerLoading: LoadingState = .idle
    /// Weather is a nicety: when it fails the card just doesn't show.
    var weather: Weather?
    var events: TodayEvents?
    var eventsLoading: LoadingState = .idle
    var allGovernorateEvents = false
  }

  // MARK: - Action

  enum Action {
    case task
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
  }

  private enum CancelID {
    case prayer, weather, events
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.prayer == nil, state.prayerLoading != .loading else { return .none }
        return .merge(loadPrayer(&state), loadWeather(state), loadEvents(&state))

      case .refresh:
        return .merge(loadPrayer(&state), loadWeather(state), loadEvents(&state))

      case .governorateSelected(let governorate):
        guard governorate != state.governorate else { return .none }
        state.$governorate.withLock { $0 = governorate }
        state.prayer = nil
        state.weather = nil
        state.events = nil
        return .merge(loadPrayer(&state), loadWeather(state), loadEvents(&state))

      case .prayerMethodSelected(let method):
        guard method != state.prayerMethod else { return .none }
        state.$prayerMethod.withLock { $0 = method }
        return loadPrayer(&state)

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
      }
    }
  }

  private func loadPrayer(_ state: inout State) -> Effect<Action> {
    state.prayerLoading = .loading
    return .run { [apiClient, governorate = state.governorate, method = state.prayerMethod] send in
      try await send(.prayerLoaded(apiClient.prayerTimes(governorate, method)))
    } catch: { error, send in
      guard !(error is CancellationError) else { return }
      await send(.prayerFailed)
    }
    .cancellable(id: CancelID.prayer, cancelInFlight: true)
  }

  private func loadWeather(_ state: State) -> Effect<Action> {
    .run { [apiClient, governorate = state.governorate] send in
      await send(.weatherLoaded(try? apiClient.weather(governorate)))
    }
    .cancellable(id: CancelID.weather, cancelInFlight: true)
  }

  private func loadEvents(_ state: inout State) -> Effect<Action> {
    state.eventsLoading = .loading
    let scope = state.allGovernorateEvents ? nil : state.governorate
    return .run { [apiClient] send in
      try await send(.eventsLoaded(apiClient.events(scope)))
    } catch: { error, send in
      guard !(error is CancellationError) else { return }
      await send(.eventsFailed)
    }
    .cancellable(id: CancelID.events, cancelInFlight: true)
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

  var body: some View {
    // Once a minute is enough for the day, the next prayer and the holiday
    // countdown; the seconds tick inside their own text views.
    TimelineView(.everyMinute) { context in
      let now = context.date
      List {
        RoznamaTodaySection(store: store, now: now)
        RoznamaPrayerSection(store: store, now: now)
        RoznamaSeasonSection(now: now)
        RoznamaHolidaysSection(store: store, now: now)
        RoznamaEventsSection(store: store, now: now)
      }
    }
    .refreshable { await store.send(.refresh).finish() }
    .navigationTitle("الروزنامة")
    .task { await store.send(.task).finish() }
  }
}
