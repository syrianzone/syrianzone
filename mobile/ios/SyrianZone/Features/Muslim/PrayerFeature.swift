import ComposableArchitecture
import CoreLocation
import SwiftUI

/// مواقيت الصلاة: today's six times for a governorate, the prayer it is now,
/// a countdown to the next and the day's log of the five prayed (the web's
/// /muslim/prayer). The hub runs on it too, for its next-prayer card. The
/// governorate and the method are the Roznama's own keys, and so is the saved
/// day, so the three screens answer alike. The times can also be asked for
/// where the person stands: only on a tap, and the position isn't kept.
@Reducer
struct PrayerFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient
  @Dependency(\.continuousClock) private var clock
  @Dependency(\.date.now) private var now
  @Dependency(\.location) private var location
  @Dependency(\.prayerClient) private var prayerClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    @Shared(.roznamaGovernorate) var storedGovernorate
    @Shared(.prayerMethod) var method
    @Shared(.prayerLog) var log
    /// The governorate a `/muslim/prayer/{city}` link opened: shown instead
    /// of the stored one, as on the web, until the person picks another.
    var city: SyrianGovernorate?
    /// Where the person stands, once they ask for the times there. Held for
    /// this screen only, never stored.
    var point: Point?
    var locating = false
    var locationError: String?
    var prayer: PrayerTimes?
    /// What `prayer` answers.
    var loaded: Request?
    /// The last request made: on its way, answered or failed.
    var asked: Request?
    var loading = LoadingState.idle
    /// The clock the screen counts down on: nil until it appears, then moved
    /// once a second.
    var now: Date?

    init(city: SyrianGovernorate? = nil) {
      self.city = city
    }

    var governorate: SyrianGovernorate {
      city ?? storedGovernorate
    }

    /// What the screen should show at `now`.
    func request(on now: Date) -> Request {
      Request(
        place: point.map { "\($0.latitude),\($0.longitude)" } ?? governorate.rawValue,
        method: method,
        day: SyriaCalendar.isoDay(now)
      )
    }

    /// The clock the timings are read on: Damascus for a governorate, and for
    /// a point the zone the answer names, else the device's (the web's rule).
    var calendar: Calendar {
      guard point != nil else { return SyriaCalendar.gregorian }
      var calendar = Calendar(identifier: .gregorian)
      calendar.timeZone = prayer?.timezone.flatMap(TimeZone.init(identifier:)) ?? .current
      return calendar
    }

    /// The answer's timeline; empty until the timings are in. The times go on
    /// the date the server answered for, read on the place's clock. For a
    /// point west of Damascus that date is its tomorrow from Damascus's
    /// midnight on.
    var moments: [PrayerMoment] {
      guard let prayer, let day = loaded?.date(on: calendar) else { return [] }
      return PrayerSchedule.moments(prayer.timings.additionalProperties, on: day, calendar: calendar)
    }

    /// What the countdown runs to, sunrise included.
    var next: PrayerMoment? {
      now.flatMap { PrayerSchedule.next(in: moments, after: $0, calendar: calendar) }
    }

    /// The next of the five prayers, for a screen that lists only those.
    var nextPrayer: PrayerMoment? {
      now.flatMap { PrayerSchedule.next(in: moments.filter(\.isPrayer), after: $0, calendar: calendar) }
    }

    var active: PrayerMoment? {
      now.flatMap { PrayerSchedule.active(in: moments, at: $0, calendar: calendar) }
    }

    /// Forgets requests the screen's move to another stack cancelled.
    mutating func abandonInFlight() {
      loading.abandonInFlight()
      locating = false
    }
  }

  struct Point: Equatable, Sendable {
    let latitude: Double
    let longitude: Double
  }

  /// What one answer is for.
  struct Request: Equatable, Sendable {
    /// A governorate's slug, or a point's `latitude,longitude`.
    let place: String
    let method: Int
    /// `2026-12-02`, the date in Damascus when it was asked. The server
    /// takes no date and answers for that one, wherever the point is.
    let day: String

    /// Where a governorate's answer is saved: the Roznama's own key.
    var cacheKey: String {
      "prayer-times/\(place)/\(method)/\(day)"
    }

    /// The start of `day` on a place's calendar.
    func date(on calendar: Calendar) -> Date? {
      let parts = day.split(separator: "-").compactMap { Int($0) }
      guard parts.count == 3 else { return nil }
      return calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2]))
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case tick
    case retryTapped
    case governorateSelected(SyrianGovernorate)
    case locateTapped
    case located(latitude: Double, longitude: Double)
    case locationFailed(String)
    case methodSelected(Int)
    case prayerToggled(String)
    case loaded(PrayerTimes, Request)
    case failed
  }

  private enum CancelID {
    case load, locate, tick
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        state.now = now
        // A request still open when the screen last went away was cancelled with it.
        state.loading.abandonInFlight()
        // The view awaits this effect, so the clock stops when the screen goes away.
        let ticking = Effect<Action>.run { [clock] send in
          while true {
            try await clock.sleep(for: .seconds(1))
            await send(.tick)
          }
        }
        .cancellable(id: CancelID.tick, cancelInFlight: true)
        return .merge(loadIfStale(&state), ticking)

      case .tick:
        state.now = now
        // Midnight passed in Damascus, or the governorate or the method was
        // changed on another screen. A request on its way or failed is not
        // made again every second, but it does not hold up another one.
        return state.asked == state.request(on: now) ? .none : load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .governorateSelected(let governorate):
        state.city = nil
        state.point = nil
        state.locating = false
        state.locationError = nil
        state.$storedGovernorate.withLock { $0 = governorate }
        // A fix still on its way must not replace this choice.
        return .merge(.cancel(id: CancelID.locate), loadIfStale(&state))

      case .locateTapped:
        guard !state.locating else { return .none }
        state.locating = true
        state.locationError = nil
        return .run { [location] send in
          // A coarse fix will do: no more than a tenth of a degree is sent.
          let coordinate = try await location.current(25000)
          await send(.located(latitude: coordinate.latitude, longitude: coordinate.longitude))
        } catch: { error, send in
          await send(.locationFailed((error as? LocalizedError)?.errorDescription ?? LocationError.unavailable.errorDescription ?? ""))
        }
        .cancellable(id: CancelID.locate, cancelInFlight: true)

      case .located(let latitude, let longitude):
        state.locating = false
        // A tenth of a degree (about 11 km) is all the server reads, so no
        // more than that leaves the device.
        state.point = Point(latitude: (latitude * 10).rounded() / 10, longitude: (longitude * 10).rounded() / 10)
        return loadIfStale(&state)

      case .locationFailed(let message):
        state.locating = false
        state.locationError = message
        return .none

      case .methodSelected(let method):
        state.$method.withLock { $0 = method }
        return loadIfStale(&state)

      case .prayerToggled(let key):
        state.$log.withLock { $0.togglePrayer(key, on: SyriaCalendar.isoDay(now)) }
        return .none

      case .loaded(let prayer, let request):
        state.loading = .idle
        state.prayer = prayer
        state.loaded = request
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  /// Asks again when what's on screen answers another place, method or day.
  private func loadIfStale(_ state: inout State) -> Effect<Action> {
    state.loaded == state.request(on: now) ? .none : load(&state)
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    let governorate = state.governorate
    let point = state.point
    let method = state.method
    let request = state.request(on: now)
    state.asked = request
    if state.loaded != request {
      // Another day's or place's timings must not stand under this one's name.
      state.prayer = nil
      state.loaded = nil
    }
    state.loading = .loading
    guard let point else {
      return Effect.cached(request.cacheKey, policy: .weekly, force: force) { [apiClient] in
        try await apiClient.prayerTimes(governorate, method)
      } loaded: {
        .loaded($0, request)
      } failed: {
        .failed
      }
      .cancellable(id: CancelID.load, cancelInFlight: true)
    }
    // Not through the saved answers: the page says the position isn't kept.
    return .run { [prayerClient] send in
      try await send(.loaded(prayerClient.timings(point.latitude, point.longitude, method), request))
    } catch: { _, send in
      await send(.failed)
    }
    .cancellable(id: CancelID.load, cancelInFlight: true)
  }
}

extension SharedKey where Self == FileStorageKey<PrayerLog>.Default {
  /// Kept on the device only.
  static var prayerLog: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "prayer-log.json")), default: [:]]
  }
}
