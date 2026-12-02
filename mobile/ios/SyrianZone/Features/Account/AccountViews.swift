import AuthenticationServices
import ComposableArchitecture
import PhotosUI
import SwiftUI

// MARK: - View

/// The account section of Settings; hidden by the caller when the build has
/// no Google client. The account page shows it too while signed out, for
/// its sign-in button.
struct AccountSection: View {
  @Bindable var store: StoreOf<AccountFeature>
  /// Opens the account page; Settings passes it, the page itself does not.
  var openAccount: (() -> Void)?
  @Environment(\.webAuthenticationSession) private var webAuthenticationSession

  var body: some View {
    Section {
      if let user = store.user {
        if let openAccount {
          Button(action: openAccount) {
            HStack {
              AccountHeader(user: user)
              Spacer()
              Image(systemName: "chevron.forward").foregroundStyle(.tertiary)
            }
          }
          .buttonStyle(.plain)
          .accessibilityHint("يفتح صفحة الحساب")
        } else {
          AccountHeader(user: user)
        }
        AccountSessionRows(store: store)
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
        AccountStatus(store: store)
        if store.user == nil, store.lastSync == nil {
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

/// The account page (`/dashboard`): the picture and the name, the person's
/// places and saves, the session, and deleting the account, as the website's
/// account page has them.
struct AccountView: View {
  @Bindable var store: StoreOf<AccountFeature>
  @State private var avatarItem: PhotosPickerItem?
  @FocusState private var nameFocused: Bool

  var body: some View {
    Group {
      if let user = store.user {
        Form {
          Section {
            AccountHeader(user: user, size: 64)
            // The picker's label is not on the main actor, so it reads no store.
            HStack {
              PhotosPicker(selection: $avatarItem, matching: .images) {
                Label("تغيير الصورة", systemImage: "camera")
              }
              .disabled(store.uploadingAvatar)
              Spacer()
              if store.uploadingAvatar {
                ProgressView()
              }
            }
          } footer: {
            NoticeFooter(notice: store.notice, field: .avatar, hint: "تظهر صورتك بجانب اسمك في حسابك ومشاركاتك.")
          }

          Section {
            TextField("الاسم", text: $store.name)
              .textContentType(.name)
              .focused($nameFocused)
              .submitLabel(.done)
              .onSubmit { store.send(.saveNameTapped) }
            Button {
              nameFocused = false
              store.send(.saveNameTapped)
            } label: {
              HStack {
                Text("حفظ التغييرات")
                Spacer()
                if store.savingName {
                  ProgressView()
                }
              }
            }
            .disabled(store.savingName || store.name.trimmingCharacters(in: .whitespacesAndNewlines) == user.name)
          } header: {
            Text("معلومات الحساب")
          } footer: {
            NoticeFooter(notice: store.notice, field: .name, hint: "البريد الإلكتروني مرتبط بحساب Google المستخدم لتسجيل الدخول ولا يمكن تغييره.")
          }

          Section("مساهماتي ومحفوظاتي") {
            RouteLink(state: .myPlaces(MyPlacesFeature.State())) {
              Label("أماكن مشوار المقترحة", systemImage: "mappin.and.ellipse")
            }
            RouteLink(state: .savedPlaces(SavedPlacesFeature.State())) {
              Label("الأماكن المحفوظة", systemImage: "bookmark")
            }
          }

          Section {
            AccountSessionRows(store: store)
          } footer: {
            AccountStatus(store: store)
          }

          Section {
            Button(role: .destructive) {
              store.send(.deleteAccountTapped)
            } label: {
              HStack {
                Label("حذف الحساب نهائياً", systemImage: "trash")
                Spacer()
                if store.deleting {
                  ProgressView()
                }
              }
            }
            .disabled(store.deleting)
          } footer: {
            NoticeFooter(notice: store.notice, field: .account, hint: "يؤدي حذف الحساب إلى تعطيله وإزالة صورتك الشخصية وتسجيل خروجك فوراً.")
          }
        }
        .scrollDismissesKeyboard(.interactively)
        // Runs again when another account signs in, so the page never shows the last one.
        .task(id: user.id) { await store.send(.task).finish() }
        .confirmationDialog($store.scope(state: \.confirmation, action: \.confirmation))
        .onChange(of: avatarItem) { _, item in
          guard let item else { return }
          avatarItem = nil
          Task {
            if let data = try? await item.loadTransferable(type: Data.self) {
              store.send(.avatarPicked(data))
            }
          }
        }
      } else if GoogleOAuth.configured != nil {
        Form {
          AccountSection(store: store)
        }
      } else {
        AccountSignedOut(
          title: "حسابي",
          systemImage: "person.crop.circle",
          unlocks: "حين تسجّل الدخول تعدّل هنا اسمك وصورتك، وتتابع أماكنك المقترحة في مشوار والأماكن التي حفظتها."
        )
      }
    }
    .navigationTitle("حسابي")
    .navigationBarTitleDisplayMode(.inline)
  }
}

// MARK: - Parts

private struct AccountHeader: View {
  let user: AccountUser
  var size: CGFloat = 48

  var body: some View {
    HStack(spacing: 12) {
      RemoteImage(url: user.avatarURL, size: size, cornerRadius: size / 2, systemImage: "person.fill")
      VStack(alignment: .leading, spacing: 2) {
        Text(user.name).font(.headline).lineLimit(2)
        Text(user.email).font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
      }
    }
    .accessibilityElement(children: .combine)
  }
}

/// Syncing Mishwar saves and signing out.
private struct AccountSessionRows: View {
  let store: StoreOf<AccountFeature>

  var body: some View {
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
  }
}

/// The session's last error, or what the last sync did.
private struct AccountStatus: View {
  let store: StoreOf<AccountFeature>

  var body: some View {
    if let error = store.error {
      Text(error).foregroundStyle(.red)
    }
    if let sync = store.lastSync {
      Text("\(sync.total) مكاناً محفوظاً · أُضيف \(sync.added) إلى هذا الجهاز ورُفع \(sync.uploaded) إلى حسابك.")
    }
  }
}
