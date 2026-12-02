import ComposableArchitecture
import Foundation

/// The account: sign in with Google, see who's signed in, keep Mishwar saves
/// in step with the website, sign out here or everywhere. Signed in, the
/// account page (`/dashboard`) also changes the name and the picture and
/// deletes the account. Signing in is optional; every section works without it.
@Reducer
struct AccountFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.accountClient) private var accountClient
  @Dependency(\.myAccountClient) private var myAccountClient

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
    /// The name field on the account page.
    var name = ""
    /// The account the name field was filled for.
    var nameAccountID: Int?
    var savingName = false
    var uploadingAvatar = false
    var deleting = false
    var notice: AccountNotice?
    @Presents var confirmation: ConfirmationDialogState<Action.Confirmation>?

    /// Forgets requests a moved screen can no longer answer.
    mutating func abandonInFlight() {
      pendingRequest = nil
      busy = false
      syncing = false
      savingName = false
      uploadingAvatar = false
      deleting = false
    }
  }

  struct SyncResult: Equatable, Sendable {
    let total: Int
    let added: Int
    let uploaded: Int
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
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
    case saveNameTapped
    case renamed(AccountUser)
    case avatarPicked(PhotoLoad)
    case avatarUploaded(URL?, accountID: Int)
    case deleteAccountTapped
    case profileFailed(AccountNotice.Field, AccountError)
    case confirmation(PresentationAction<Confirmation>)

    enum Confirmation: Equatable {
      case thisDevice
      case allDevices
      case deleteAccount
    }
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding:
        return .none

      case .task:
        guard let user = state.user else { return .none }
        // Another account signed in, in another window say: refill the field.
        if state.nameAccountID != user.id {
          state.name = user.name
          state.nameAccountID = user.id
        }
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
        state.name = user.name
        state.nameAccountID = user.id
        state.$user.withLock { $0 = user }
        // The first sign-in merges this device's saves with the account's.
        return sync(&state)

      case .userLoaded(let user):
        // Only refreshes an account still signed in.
        guard let current = state.user else { return .none }
        if state.nameAccountID != user.id || state.name == current.name {
          state.name = user.name
          state.nameAccountID = user.id
        }
        state.$user.withLock { $0 = user }
        return .none

      case .saveNameTapped:
        let name = state.name.trimmingCharacters(in: .whitespacesAndNewlines)
        // A field filled for another account never renames this one.
        guard
          let user = state.user,
          state.nameAccountID == user.id,
          !name.isEmpty,
          name != user.name,
          !state.savingName
        else { return .none }
        state.savingName = true
        state.notice = nil
        return .run { [myAccountClient] send in
          try await send(.renamed(myAccountClient.rename(name)))
        } catch: { error, send in
          await send(.profileFailed(.name, error as? AccountError ?? .failed("تعذر تحديث الحساب.")))
        }

      case .renamed(let user):
        state.savingName = false
        // An answer for an account that signed out, or that another account
        // replaced, is dropped.
        guard state.user?.id == user.id else { return .none }
        state.name = user.name
        state.$user.withLock { $0 = user }
        state.notice = AccountNotice(field: .name, text: "تم تحديث معلومات الحساب بنجاح.")
        return .none

      case .avatarPicked(let load):
        guard let user = state.user, !state.uploadingAvatar else { return .none }
        state.uploadingAvatar = true
        state.notice = nil
        return .run { [myAccountClient, id = user.id] send in
          guard let data = try? await load() else {
            throw AccountError.failed("تعذّر تحميل الصورة من مكتبة الصور.")
          }
          guard let jpeg = UploadImage.jpeg(data, minSide: 64) else {
            throw AccountError.failed("أبعاد الصورة يجب أن تكون بين 64x64 و 6000x6000 بكسل")
          }
          try await send(.avatarUploaded(myAccountClient.uploadAvatar(jpeg), accountID: id))
        } catch: { error, send in
          await send(.profileFailed(.avatar, error as? AccountError ?? .failed("تعذر رفع الصورة")))
        }

      case .avatarUploaded(let url, let accountID):
        state.uploadingAvatar = false
        guard state.user?.id == accountID else { return .none }
        state.$user.withLock { $0?.avatarURL = url }
        state.notice = AccountNotice(field: .avatar, text: "تم تحديث الصورة الشخصية")
        return .none

      case .deleteAccountTapped:
        state.confirmation = ConfirmationDialogState {
          TextState("حذف الحساب نهائياً؟")
        } actions: {
          ButtonState(role: .destructive, action: .deleteAccount) { TextState("حذف الحساب") }
          ButtonState(role: .cancel) { TextState("إلغاء") }
        } message: {
          TextState("سيتم تعطيل حسابك وإزالة صورتك الشخصية وتسجيل خروجك فوراً. يمكنك استعادته بتسجيل الدخول خلال 30 يوماً، وبعدها تُمحى بياناتك الشخصية نهائياً.")
        }
        return .none

      case .profileFailed(let field, let error):
        state.savingName = false
        state.uploadingAvatar = false
        state.deleting = false
        guard error != .signedOut, error != .banned else { return .send(.failed(error)) }
        state.notice = AccountNotice(field: field, text: error.errorDescription ?? "", failed: true)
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

      case .confirmation(.presented(.deleteAccount)):
        guard state.user != nil, !state.deleting else { return .none }
        state.deleting = true
        state.notice = nil
        return .run { [myAccountClient, accountClient] send in
          try await myAccountClient.deleteAccount()
          // The server ended every session; this forgets the token here.
          await accountClient.signOut(false)
          await send(.signedOut)
        } catch: { error, send in
          await send(.profileFailed(.account, error as? AccountError ?? .failed("تعذر حذف الحساب حالياً.")))
        }

      case .confirmation(.presented(let choice)):
        state.busy = true
        return .run { [accountClient] send in
          await accountClient.signOut(choice == .allDevices)
          await send(.signedOut)
        }

      case .signedOut:
        state.busy = false
        state.deleting = false
        state.lastSync = nil
        state.error = nil
        state.notice = nil
        state.name = ""
        state.nameAccountID = nil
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
