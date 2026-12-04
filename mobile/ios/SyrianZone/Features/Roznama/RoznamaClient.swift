import ComposableArchitecture
import Foundation

/// The Roznama's signed-in call. A signed-in person's governorate and method
/// also go to the account, as the web's `saveAccountSettings` sends them.
@DependencyClient
struct RoznamaClient: Sendable {
  var saveSettings: @Sendable (_ governorate: SyrianGovernorate, _ method: Int) async throws -> Void
}

extension DependencyValues {
  var roznamaClient: RoznamaClient {
    get { self[RoznamaClient.self] }
    set { self[RoznamaClient.self] = newValue }
  }
}

extension RoznamaClient: DependencyKey {
  static let liveValue = oneAtATime { governorate, method in
    let account = AccountSession.shared
    try await account.renewIfNeeded()
    // The web's keys: the Roznama's city is the account's `governorate`,
    // the method is `muslimMethod`.
    let settings = Operations.V1_user_settings_update.Input.Body.JsonPayload.SettingsPayload(
      governorate: governorate.rawValue,
      muslimMethod: method
    )
    switch try await account.client.v1_user_settings_update(body: .json(.init(settings: settings))) {
    case .ok: return
    case .unauthorized: throw account.refused()
    default: throw AccountError.failed("تعذّر حفظ إعداداتك في حسابك")
    }
  }

  /// Sends one save at a time, and of those not yet begun only the newest:
  /// the server writes back the settings it read, so two saves at once can
  /// lose one key. Each save carries both choices, so the last one to land
  /// holds both. A save belongs to no screen, so it goes on when the person
  /// leaves the Roznama. A replaced save throws `CancellationError`.
  static func oneAtATime(_ send: @escaping @Sendable (SyrianGovernorate, Int) async throws -> Void) -> Self {
    let saver = BoardSaver()
    return RoznamaClient(saveSettings: { governorate, method in
      try await saver.run(after: .zero) { try await send(governorate, method) }
    })
  }
}
