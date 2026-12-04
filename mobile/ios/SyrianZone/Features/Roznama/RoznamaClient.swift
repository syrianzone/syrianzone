import ComposableArchitecture
import Foundation

/// The Roznama's signed-in call. A signed-in person's governorate and method
/// also go to the account, as the web's `saveAccountSettings` sends them.
@DependencyClient
struct RoznamaClient: Sendable {
  var saveSettings: @Sendable (_ governorate: SyrianGovernorate?, _ method: Int?) async throws -> Void
}

extension DependencyValues {
  var roznamaClient: RoznamaClient {
    get { self[RoznamaClient.self] }
    set { self[RoznamaClient.self] = newValue }
  }
}

extension RoznamaClient: DependencyKey {
  static let liveValue = RoznamaClient(
    saveSettings: { governorate, method in
      let account = AccountSession.shared
      try await account.renewIfNeeded()
      // The web's keys: the Roznama's city is the account's `governorate`,
      // the method is `muslimMethod`. A key left nil is not sent.
      let settings = Operations.V1_user_settings_update.Input.Body.JsonPayload.SettingsPayload(
        governorate: governorate?.rawValue,
        muslimMethod: method
      )
      switch try await account.client.v1_user_settings_update(body: .json(.init(settings: settings))) {
      case .ok: return
      case .unauthorized: throw account.refused()
      default: throw AccountError.failed("تعذّر حفظ إعداداتك في حسابك")
      }
    }
  )
}
