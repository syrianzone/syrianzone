import ComposableArchitecture
import CoreLocation

/// One position fix, when the person asks for something near them. The app
/// never tracks location in the background and never sends it anywhere but
/// the request that needs it.
@DependencyClient
struct LocationClient: Sendable {
  /// Asks for permission the first time, then returns the current position:
  /// the first fix good to within `accuracy` metres. Approximate location
  /// never gives one within a kilometre.
  var current: @Sendable (_ accuracy: CLLocationAccuracy) async throws -> CLLocationCoordinate2D
}

enum LocationError: LocalizedError, Equatable {
  case denied
  /// Only the approximate location is allowed, and it is coarser than asked.
  case approximate
  case unavailable

  var errorDescription: String? {
    switch self {
    case .denied: "لم تسمح للتطبيق بمعرفة موقعك. يمكنك السماح بذلك من الإعدادات."
    case .approximate: "يحتاج هذا البحث إلى موقعك الدقيق، والتطبيق يعرف موقعك التقريبي فقط. فعّل «الموقع الدقيق» للتطبيق من الإعدادات."
    case .unavailable: "تعذّر تحديد موقعك الآن. حاول مرة أخرى في مكان مفتوح."
    }
  }
}

extension LocationClient: DependencyKey {
  static let liveValue = LocationClient(
    current: { accuracy in
      // The session asks for when-in-use permission and keeps it while it lives.
      let session = CLServiceSession(authorization: .whenInUse)
      defer { session.invalidate() }
      return try await withThrowingTaskGroup(of: CLLocationCoordinate2D.self) { group in
        group.addTask {
          for try await update in CLLocationUpdate.liveUpdates() {
            if update.authorizationDenied || update.authorizationDeniedGlobally || update.authorizationRestricted {
              throw LocationError.denied
            }
            if let location = update.location, location.horizontalAccuracy >= 0, location.horizontalAccuracy < accuracy {
              return location.coordinate
            }
            // An approximate fix never gets closer: say so now, not after
            // the wait, whose advice would not help.
            if update.accuracyLimited, update.location != nil {
              throw LocationError.approximate
            }
          }
          throw LocationError.unavailable
        }
        group.addTask {
          try await Task.sleep(for: .seconds(20))
          throw LocationError.unavailable
        }
        defer { group.cancelAll() }
        guard let first = try await group.next() else { throw LocationError.unavailable }
        return first
      }
    }
  )
}

extension DependencyValues {
  var location: LocationClient {
    get { self[LocationClient.self] }
    set { self[LocationClient.self] = newValue }
  }
}
