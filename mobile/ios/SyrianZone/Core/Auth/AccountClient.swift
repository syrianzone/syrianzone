import ComposableArchitecture
import Foundation
import HTTPTypes
import OpenAPIRuntime
import OpenAPIURLSession
import UIKit

// MARK: - Model

/// Who is signed in, as the account screen shows them. Kept on disk so the
/// account shows offline; the token itself lives in the Keychain.
struct AccountUser: Codable, Equatable, Sendable {
  var id: Int
  var name: String
  var email: String
  var avatarURL: URL?
}

extension SharedKey where Self == FileStorageKey<AccountUser?>.Default {
  /// The signed-in account, nil when signed out.
  static var account: Self {
    Self[.fileStorage(.applicationSupportDirectory.appending(path: "account.json")), default: nil]
  }
}

enum AccountError: LocalizedError, Equatable {
  case cancelled
  case signedOut
  case banned
  case failed(String)

  var errorDescription: String? {
    switch self {
    case .cancelled: nil
    case .signedOut: "انتهت جلستك. سجّل الدخول من جديد."
    case .banned: "هذا الحساب موقوف."
    case .failed(let message): message
    }
  }
}

/// A place saved on the account (Mishwar).
struct AccountSavedPlace: Equatable, Sendable {
  let id: Int
  let name: String
}

// MARK: - Client

/// The signed-in side of the API: exchanging Google's ID token for the
/// app's token, refreshing it before it expires, the account, and Mishwar
/// saves. Requests here carry the token; public requests (`APIClient`) never
/// do, so they stay cacheable for everyone.
@DependencyClient
struct AccountClient: Sendable {
  var isSignedIn: @Sendable () -> Bool = { false }
  /// Exchanges Google's ID token; returns the account and stores the token.
  var signIn: @Sendable (_ googleIDToken: String) async throws -> AccountUser
  /// Refreshes the token when it's close to expiring; a refused one signs out.
  var refreshIfNeeded: @Sendable () async throws -> Void
  var currentUser: @Sendable () async throws -> AccountUser
  /// Revokes this device's token (or every device's) and forgets it here
  /// whatever the server answered.
  var signOut: @Sendable (_ allDevices: Bool) async -> Void
  var savedPlaces: @Sendable () async throws -> [AccountSavedPlace]
  /// Saves or unsaves a place on the account.
  var setPlaceSaved: @Sendable (_ id: Int, _ saved: Bool) async throws -> Void
}

extension DependencyValues {
  var accountClient: AccountClient {
    get { self[AccountClient.self] }
    set { self[AccountClient.self] = newValue }
  }
}

// MARK: - Session

/// The signed-in transport: the client whose requests carry the token, and
/// the two rules every signed-in call follows (renew first, forget a token
/// the server refused). `AccountClient` goes through it, and so does a
/// feature with signed-in endpoints of its own.
struct AccountSession: Sendable {
  static let shared = AccountSession()

  let client: Client
  fileprivate let store: TokenStore

  private init() {
    let store = TokenStore()
    self.store = store
    client = Client(
      serverURL: URL(string: "https://syrian.zone/api")!,
      // Compact bodies: the server caps a board by the bytes it receives,
      // and the default pretty-printed form is about twice as large.
      configuration: Configuration(dateTranscoder: LenientDateTranscoder(), jsonEncodingOptions: [.sortedKeys, .withoutEscapingSlashes]),
      transport: URLSessionTransport(configuration: .init(session: URLSession(configuration: .ephemeral))),
      middlewares: [BearerMiddleware(store: store)]
    )
  }

  fileprivate func adopt(token: String, expiresAt: String?) {
    store.save(StoredToken(token: token, expiresAt: expiresAt.flatMap(LenientDateTranscoder.parse)))
  }

  /// Renews the token when it's within a week of expiring. One renewal
  /// at a time; sign-out waits for it, so it always revokes the token the
  /// server considers current. A renewal answer for an ended session is
  /// dropped, so it can't bring a signed-out account back.
  func renewIfNeeded() async throws {
    guard let stored = store.load() else { return }
    // A week's margin: the app may not open for days, on a slow line.
    if let expiresAt = stored.expiresAt, expiresAt.timeIntervalSinceNow > 7 * 24 * 60 * 60 {
      return
    }
    let session = store.generation
    let renewal = store.renewal {
      switch try await client.v1_auth_token_refresh() {
      case .ok(let ok):
        let data = try ok.body.json.data
        guard store.generation == session else { throw AccountError.signedOut }
        adopt(token: data.token, expiresAt: data.expiresAt)
      case .unauthorized, .forbidden:
        if store.generation == session {
          store.clear()
        }
        throw AccountError.signedOut
      case .tooManyRequests, .undocumented:
        break
      }
    }
    try await renewal.value
  }

  /// A signed-in call answered 401: forgets the token and returns the error
  /// to throw.
  ///
  /// NOTE: this does not know which sign-in the refused call belonged to. If
  /// the person signed out and in again while that call was on its way, it
  /// forgets the new token and they sign in once more.
  func refused() -> AccountError {
    store.clear()
    return .signedOut
  }
}

extension AccountClient: DependencyKey {
  static let liveValue: AccountClient = {
    let account = AccountSession.shared
    let store = account.store
    let client = account.client

    return AccountClient(
      isSignedIn: { store.load() != nil },
      signIn: { idToken in
        let output = try await client.v1_auth_google_token(body: .json(.init(idToken: idToken, deviceName: UIDevice.current.name)))
        switch output {
        case .ok(let ok):
          let data = try ok.body.json.data
          account.adopt(token: data.token, expiresAt: data.expiresAt)
          return AccountUser(
            id: data.user.id,
            name: data.user.name,
            email: data.user.email,
            avatarURL: data.user.avatarUrl.flatMap(URL.init(string:))
          )
        case .forbidden:
          throw AccountError.banned
        case .unauthorized:
          // The API checks the token's audience against the client IDs it accepts.
          throw AccountError.failed("لم يقبل الخادم تسجيل الدخول من هذا التطبيق بعد.")
        case .tooManyRequests:
          throw AccountError.failed("محاولات كثيرة. حاول بعد دقيقة.")
        case .serviceUnavailable:
          throw AccountError.failed("تسجيل الدخول غير متاح الآن.")
        case .unprocessableContent, .undocumented:
          throw AccountError.failed("تعذّر تسجيل الدخول. حاول مرة أخرى.")
        }
      },
      refreshIfNeeded: { try await account.renewIfNeeded() },
      currentUser: {
        let session = store.generation
        let output = try await client.v1_user_show()
        // Signed out while this was on its way: not an account to show.
        guard store.generation == session else { throw AccountError.signedOut }
        switch output {
        case .ok(let ok):
          let user = try ok.body.json.data
          return AccountUser(id: user.id, name: user.name, email: user.email, avatarURL: user.avatarUrl.flatMap(URL.init(string:)))
        case .unauthorized:
          store.clear()
          throw AccountError.signedOut
        case .forbidden:
          throw AccountError.banned
        case .tooManyRequests, .undocumented:
          throw AccountError.failed("تعذّر تحميل الحساب.")
        }
      },
      signOut: { allDevices in
        // Let a renewal in flight finish first, so the logout carries the
        // token the server holds, then end the session: an account answer
        // still on its way sees a new generation and is dropped.
        _ = try? await store.pendingRenewal?.value
        if allDevices {
          _ = try? await client.v1_auth_logoutDevices()
        } else {
          _ = try? await client.v1_auth_logout()
        }
        store.clear()
      },
      savedPlaces: {
        try await account.renewIfNeeded()
        var places: [AccountSavedPlace] = []
        var page = 1
        var lastPage = 1
        repeat {
          let output = try await client.v1_my_saves_index(query: .init(page: page))
          guard case .ok(let ok) = output else {
            if case .unauthorized = output {
              store.clear()
              throw AccountError.signedOut
            }
            throw AccountError.failed("تعذّر تحميل المحفوظات.")
          }
          let body = try ok.body.json
          places += body.data.map { AccountSavedPlace(id: $0.id, name: $0.name) }
          lastPage = body.meta.pagination.lastPage
          page += 1
        } while page <= lastPage && page <= 20
        return places
      },
      setPlaceSaved: { id, saved in
        try await account.renewIfNeeded()
        if saved {
          _ = try await client.v1_places_save_store(path: .init(id: id)).ok
        } else {
          _ = try await client.v1_places_save_destroy(path: .init(id: id)).ok
        }
      }
    )
  }()
}

// MARK: - Token

private struct StoredToken: Codable, Sendable {
  var token: String
  var expiresAt: Date?
}

/// The app's token for the API, in the Keychain, and which signed-in
/// session it belongs to: clearing it starts a new generation, so a request
/// begun before a sign-out can tell its answer is stale.
private final class TokenStore: @unchecked Sendable {
  private let key = "api-token"
  private let lock = NSLock()
  private var currentGeneration = 0
  private var renewalTask: Task<Void, Error>?

  var generation: Int {
    lock.withLock { currentGeneration }
  }

  var pendingRenewal: Task<Void, Error>? {
    lock.withLock { renewalTask }
  }

  /// The renewal in flight, or a new one running `operation`.
  func renewal(_ operation: @escaping @Sendable () async throws -> Void) -> Task<Void, Error> {
    lock.withLock {
      if let renewalTask {
        return renewalTask
      }
      let task = Task {
        defer { self.lock.withLock { self.renewalTask = nil } }
        try await operation()
      }
      renewalTask = task
      return task
    }
  }

  func load() -> StoredToken? {
    Keychain.read(key).flatMap { try? JSONDecoder().decode(StoredToken.self, from: $0) }
  }

  func save(_ token: StoredToken) {
    if let data = try? JSONEncoder().encode(token) {
      lock.withLock { _ = Keychain.write(data, for: key) }
    }
  }

  func clear() {
    lock.withLock {
      currentGeneration += 1
      Keychain.delete(key)
    }
  }
}

/// Adds `Authorization: Bearer …` to the account client's requests.
private struct BearerMiddleware: ClientMiddleware {
  let store: TokenStore

  func intercept(
    _ request: HTTPRequest,
    body: HTTPBody?,
    baseURL: URL,
    operationID _: String,
    next: @Sendable (HTTPRequest, HTTPBody?, URL) async throws -> (HTTPResponse, HTTPBody?)
  )
    async throws -> (HTTPResponse, HTTPBody?) {
    var request = request
    if let token = store.load()?.token {
      request.headerFields[.authorization] = "Bearer \(token)"
    }
    return try await next(request, body, baseURL)
  }
}
