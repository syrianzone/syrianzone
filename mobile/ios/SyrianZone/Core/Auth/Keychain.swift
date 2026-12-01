import Foundation
import Security

/// The account's token, kept in the Keychain (this device only, readable once
/// the device has been unlocked after a restart, so a background refresh works).
enum Keychain {
  private static let service = "zone.syrian.ios.account"

  static func read(_ account: String) -> Data? {
    var query = base(account)
    query[kSecReturnData as String] = true
    query[kSecMatchLimit as String] = kSecMatchLimitOne
    var item: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess else { return nil }
    return item as? Data
  }

  @discardableResult
  static func write(_ data: Data, for account: String) -> Bool {
    let attributes = [
      kSecValueData as String: data,
      kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
    ] as [String: Any]
    let status = SecItemUpdate(base(account) as CFDictionary, attributes as CFDictionary)
    if status == errSecItemNotFound {
      return SecItemAdd(base(account).merging(attributes) { $1 } as CFDictionary, nil) == errSecSuccess
    }
    return status == errSecSuccess
  }

  static func delete(_ account: String) {
    SecItemDelete(base(account) as CFDictionary)
  }

  private static func base(_ account: String) -> [String: Any] {
    [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: account
    ]
  }
}
