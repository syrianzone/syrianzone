import AuthenticationServices
import ComposableArchitecture
import SwiftUI

/// The account: sign in with Google, see who's signed in, keep Mishwar saves
/// in step with the website, sign out here or everywhere. Signing in is
/// optional; every section works without it.
@Reducer
struct AccountFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.accountClient) private var accountClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    @Shared(.account) var user
    @Shared(.savedItems) var savedItems
    /// The Google sign-in sheet to show; set while it's open.
    var pendingRequest: GoogleOAuth.Request?
    var busy = false
    var syncing = false
    var lastSync: SyncResult?
    var error: String?
    @Presents var confirmation: ConfirmationDialogState<Action.Confirmation>?
  }

  struct SyncResult: Equatable, Sendable {
    let total: Int
    let added: Int
    let uploaded: Int
  }

  // MARK: - Action

  enum Action {
    case task
    case signInTapped
    case authorized(URL)
    case authorizationFailed(cancelled: Bool)
    case signedIn(AccountUser)
    case userLoaded(AccountUser)
    case signOutTapped
    case signedOut
    case syncTapped
    case synced(SyncResult)
    case failed(AccountError)
    case confirmation(PresentationAction<Confirmation>)

    enum Confirmation: Equatable {
      case thisDevice
      case allDevices
    }
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.user != nil else { return .none }
        // Keep the token fresh and the name and picture current; a refused
        // token signs out quietly.
        return .run { [accountClient] send in
          try await accountClient.refreshIfNeeded()
          try await send(.userLoaded(accountClient.currentUser()))
        } catch: { error, send in
          if let error = error as? AccountError, error == .signedOut || error == .banned {
            await send(.failed(error))
          }
        }

      case .signInTapped:
        guard let google = GoogleOAuth.configured, !state.busy else { return .none }
        state.error = nil
        state.pendingRequest = google.request()
        return .none

      case .authorized(let callback):
        guard let request = state.pendingRequest, let google = GoogleOAuth.configured else { return .none }
        state.pendingRequest = nil
        state.busy = true
        return .run { [accountClient] send in
          let idToken = try await google.idToken(callback: callback, request: request)
          try await send(.signedIn(accountClient.signIn(idToken)))
        } catch: { error, send in
          await send(.failed(error as? AccountError ?? .failed("تعذّر الاتصال. تحقّق من اتصالك وحاول مرة أخرى.")))
        }

      case .authorizationFailed(let cancelled):
        state.pendingRequest = nil
        if !cancelled {
          state.error = "تعذّر فتح صفحة تسجيل الدخول."
        }
        return .none

      case .signedIn(let user):
        state.busy = false
        state.$user.withLock { $0 = user }
        // The first sign-in merges this device's saves with the account's.
        return sync(&state)

      case .userLoaded(let user):
        // Only refreshes an account still signed in.
        guard state.user != nil else { return .none }
        state.$user.withLock { $0 = user }
        return .none

      case .syncTapped:
        return sync(&state)

      case .synced(let result):
        state.syncing = false
        state.lastSync = result
        return .none

      case .signOutTapped:
        state.confirmation = ConfirmationDialogState {
          TextState("تسجيل الخروج")
        } actions: {
          ButtonState(action: .thisDevice) { TextState("من هذا الجهاز") }
          ButtonState(role: .destructive, action: .allDevices) { TextState("من كل الأجهزة") }
          ButtonState(role: .cancel) { TextState("إلغاء") }
        } message: {
          TextState("تبقى محفوظاتك على هذا الجهاز وفي حسابك.")
        }
        return .none

      case .confirmation(.presented(let choice)):
        state.busy = true
        return .run { [accountClient] send in
          await accountClient.signOut(choice == .allDevices)
          await send(.signedOut)
        }

      case .signedOut:
        state.busy = false
        state.lastSync = nil
        state.error = nil
        state.$user.withLock { $0 = nil }
        return .none

      case .confirmation:
        return .none

      case .failed(let error):
        state.busy = false
        state.syncing = false
        if error == .signedOut || error == .banned {
          state.$user.withLock { $0 = nil }
          state.lastSync = nil
        }
        state.error = error.errorDescription
        return .none
      }
    }
    .ifLet(\.$confirmation, action: \.confirmation)
  }

  /// Both ways: places saved on this device are saved on the account, and
  /// the account's saves appear on this device. Nothing is removed on either
  /// side, so a save made offline is never lost.
  private func sync(_ state: inout State) -> Effect<Action> {
    guard state.user != nil, !state.syncing else { return .none }
    state.syncing = true
    let local = state.savedItems.compactMap { item -> Int? in
      if case .place(let id) = item.kind {
        id
      } else {
        nil
      }
    }
    let savedItems = state.$savedItems
    return .run { [accountClient] send in
      let remote = try await accountClient.savedPlaces()
      let remoteIDs = Set(remote.map(\.id))
      let toUpload = local.filter { !remoteIDs.contains($0) }
      for id in toUpload {
        try await accountClient.setPlaceSaved(id, true)
      }
      let missing = remote.filter { !local.contains($0.id) }
      savedItems.withLock { items in
        for place in missing {
          items.append(SavedItem(kind: .place(id: place.id), title: place.name, subtitle: "مشوار"))
        }
      }
      await send(.synced(SyncResult(total: remoteIDs.union(local).count, added: missing.count, uploaded: toUpload.count)))
    } catch: { error, send in
      await send(.failed(error as? AccountError ?? .failed("تعذّرت المزامنة. ستُعاد المحاولة لاحقاً.")))
    }
  }
}

// MARK: - View

/// The account section of Settings; hidden by the caller when the build has
/// no Google client.
struct AccountSection: View {
  @Bindable var store: StoreOf<AccountFeature>
  @Environment(\.webAuthenticationSession) private var webAuthenticationSession

  var body: some View {
    Section {
      if let user = store.user {
        HStack(spacing: 12) {
          RemoteImage(url: user.avatarURL, size: 48, cornerRadius: 24, systemImage: "person.fill")
          VStack(alignment: .leading, spacing: 2) {
            Text(user.name).font(.headline)
            Text(user.email).font(.subheadline).foregroundStyle(.secondary)
          }
        }
        .accessibilityElement(children: .combine)

        Button {
          store.send(.syncTapped)
        } label: {
          HStack {
            Label("مزامنة محفوظات مشوار", systemImage: "arrow.triangle.2.circlepath")
            Spacer()
            if store.syncing {
              ProgressView()
            }
          }
        }
        .disabled(store.syncing)

        Button("تسجيل الخروج", systemImage: "rectangle.portrait.and.arrow.right", role: .destructive) {
          store.send(.signOutTapped)
        }
        .disabled(store.busy)
      } else {
        Button {
          store.send(.signInTapped)
        } label: {
          HStack {
            Label("تسجيل الدخول بحساب Google", systemImage: "person.crop.circle.badge.plus")
            Spacer()
            if store.busy || store.pendingRequest != nil {
              ProgressView()
            }
          }
        }
        .disabled(store.busy || store.pendingRequest != nil)
      }
    } header: {
      Text("الحساب")
    } footer: {
      VStack(alignment: .leading, spacing: 4) {
        if let error = store.error {
          Text(error).foregroundStyle(.red)
        }
        if let sync = store.lastSync {
          Text("\(sync.total) مكاناً محفوظاً · أُضيف \(sync.added) إلى هذا الجهاز ورُفع \(sync.uploaded) إلى حسابك.")
        } else if store.user == nil {
          Text("اختياري: يحفظ أماكن مشوار في حسابك لتجدها على الموقع وعلى أجهزتك الأخرى.")
        }
      }
    }
    .task { await store.send(.task).finish() }
    .task(id: store.pendingRequest) {
      guard let request = store.pendingRequest, let google = GoogleOAuth.configured else { return }
      do {
        let callback = try await webAuthenticationSession.authenticate(
          using: request.url,
          callback: .customScheme(google.callbackScheme),
          preferredBrowserSession: .ephemeral,
          additionalHeaderFields: [:]
        )
        store.send(.authorized(callback))
      } catch {
        let cancelled = (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin
        store.send(.authorizationFailed(cancelled: cancelled || error is CancellationError))
      }
    }
    .confirmationDialog($store.scope(state: \.confirmation, action: \.confirmation))
  }
}
