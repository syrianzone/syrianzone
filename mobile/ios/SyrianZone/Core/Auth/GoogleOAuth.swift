import CryptoKit
import Foundation

/// Signing in with Google without Google's SDK: the OAuth flow for installed
/// apps (authorization code with PKCE) in the system's web authentication
/// sheet, then the code exchanged for an ID token, which the Syrian Zone API
/// turns into its own token.
///
/// The client ID and its reversed form (the redirect scheme) come from
/// `Config/Local.xcconfig` through Info.plist (`GoogleClientID`,
/// `GoogleReversedClientID`). Without them sign-in is hidden.
struct GoogleOAuth: Equatable, Sendable {
  let clientID: String
  let reversedClientID: String

  /// The configured client, or nil when the build has none.
  static let configured: GoogleOAuth? = {
    func value(_ key: String) -> String? {
      guard let value = Bundle.main.object(forInfoDictionaryKey: key) as? String else { return nil }
      let trimmed = value.trimmingCharacters(in: .whitespaces)
      // An unset build setting stays empty, or as its `$(…)` reference.
      return trimmed.isEmpty || trimmed.contains("$(") ? nil : trimmed
    }
    guard let clientID = value("GoogleClientID"), let reversed = value("GoogleReversedClientID") else { return nil }
    return GoogleOAuth(clientID: clientID, reversedClientID: reversed)
  }()

  var callbackScheme: String {
    reversedClientID
  }

  var redirectURI: String {
    "\(reversedClientID):/oauth2redirect"
  }

  /// One sign-in attempt: the page to open and what proves the answer is ours.
  struct Request: Equatable, Sendable {
    let url: URL
    let verifier: String
    let state: String
  }

  func request() -> Request {
    let verifier = Self.randomString(48)
    let state = Self.randomString(24)
    let challenge = Data(SHA256.hash(data: Data(verifier.utf8))).base64URLEncoded
    var components = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
    components.queryItems = [
      URLQueryItem(name: "client_id", value: clientID),
      URLQueryItem(name: "redirect_uri", value: redirectURI),
      URLQueryItem(name: "response_type", value: "code"),
      URLQueryItem(name: "scope", value: "openid email profile"),
      URLQueryItem(name: "code_challenge", value: challenge),
      URLQueryItem(name: "code_challenge_method", value: "S256"),
      URLQueryItem(name: "state", value: state),
      URLQueryItem(name: "prompt", value: "select_account")
    ]
    return Request(url: components.url!, verifier: verifier, state: state)
  }

  /// The ID token for the code Google sent back to `callback`.
  func idToken(callback: URL, request: Request, session: URLSession = .shared) async throws -> String {
    let items = URLComponents(url: callback, resolvingAgainstBaseURL: false)?.queryItems ?? []
    func item(_ name: String) -> String? {
      items.first { $0.name == name }?.value
    }
    if item("error") != nil {
      throw AccountError.cancelled
    }
    guard item("state") == request.state, let code = item("code") else {
      throw AccountError.failed("لم يكتمل تسجيل الدخول مع Google. حاول مرة أخرى.")
    }

    var token = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!)
    token.httpMethod = "POST"
    token.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
    let form: [(String, String)] = [
      ("code", code),
      ("client_id", clientID),
      ("redirect_uri", redirectURI),
      ("grant_type", "authorization_code"),
      ("code_verifier", request.verifier)
    ]
    token.httpBody = form
      .map { "\($0.0)=\($0.1.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? "")" }
      .joined(separator: "&")
      .data(using: .utf8)

    let (data, response) = try await session.data(for: token)
    struct Answer: Decodable {
      let id_token: String?
    }
    guard
      (response as? HTTPURLResponse)?.statusCode == 200,
      let idToken = try? JSONDecoder().decode(Answer.self, from: data).id_token
    else {
      throw AccountError.failed("رفضت Google تسجيل الدخول. حاول مرة أخرى.")
    }
    return idToken
  }

  private static func randomString(_ bytes: Int) -> String {
    var data = Data(count: bytes)
    _ = data.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, bytes, $0.baseAddress!) }
    return data.base64URLEncoded
  }
}

extension Data {
  fileprivate var base64URLEncoded: String {
    base64EncodedString()
      .replacingOccurrences(of: "+", with: "-")
      .replacingOccurrences(of: "/", with: "_")
      .replacingOccurrences(of: "=", with: "")
  }
}
