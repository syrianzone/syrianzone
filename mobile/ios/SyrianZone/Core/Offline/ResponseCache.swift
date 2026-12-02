import ComposableArchitecture
import CryptoKit
import Foundation

// MARK: - Policy

/// How long a screen's last answer is good for before the app asks again.
/// Data that rarely changes (a directory, an atlas) is not refetched on every
/// visit: Syria's connections are slow and paid by the megabyte.
enum CachePolicy: Sendable {
  /// Prices, open/closed states, today's events: worth asking about often.
  case live
  /// Lists that change a few times a day (promises, places).
  case hourly
  /// Directories and reference data.
  case daily
  /// Content that ships with the site and changes with a release.
  case weekly

  var maxAge: TimeInterval {
    switch self {
    case .live: 10 * 60
    case .hourly: 60 * 60
    case .daily: 24 * 60 * 60
    case .weekly: 7 * 24 * 60 * 60
    }
  }
}

// MARK: - Store

/// The last successful answer per screen, on disk (Application Support, so the
/// system doesn't purge it the way it may purge Caches): what a screen shows
/// at once, offline or while the network is slow, before the fresh answer.
///
/// Values are the generated API payloads, stored as JSON with when they
/// arrived. A payload the app can no longer decode (the spec changed) is
/// treated as missing.
struct ResponseCache: Sendable {
  struct Entry: Sendable {
    var data: Data
    var savedAt: Date
  }

  var load: @Sendable (_ key: String) -> Entry?
  var save: @Sendable (_ key: String, _ data: Data, _ savedAt: Date) -> Void
  var removeAll: @Sendable () -> Void
  /// Bytes on disk, for Settings.
  var size: @Sendable () -> Int
}

extension ResponseCache: DependencyKey {
  static let liveValue: ResponseCache = {
    let directory = URL.applicationSupportDirectory.appending(path: "ResponseCache", directoryHint: .isDirectory)
    @Sendable func url(_ key: String) -> URL {
      // Keys carry slashes and Arabic search text: name files by their hash.
      let digest = SHA256.hash(data: Data(key.utf8)).prefix(16).map { String(format: "%02x", $0) }.joined()
      return directory.appending(path: digest + ".json")
    }
    return ResponseCache(
      load: { key in
        let fileManager = FileManager.default
        let file = url(key)
        guard
          let data = try? Data(contentsOf: file),
          let date = (try? fileManager.attributesOfItem(atPath: file.path()))?[.modificationDate] as? Date
        else { return nil }
        return Entry(data: data, savedAt: date)
      },
      save: { key, data, savedAt in
        let fileManager = FileManager.default
        try? fileManager.createDirectory(at: directory, withIntermediateDirectories: true)
        let file = url(key)
        guard (try? data.write(to: file, options: .atomic)) != nil else { return }
        try? fileManager.setAttributes([.modificationDate: savedAt], ofItemAtPath: file.path())
      },
      removeAll: {
        try? FileManager.default.removeItem(at: directory)
      },
      size: {
        let files = (try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: [.fileSizeKey])) ?? []
        return files.reduce(0) { $0 + ((try? $1.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0) }
      }
    )
  }()

  /// Tests and previews start with nothing stored.
  static let testValue = ResponseCache(load: { _ in nil }, save: { _, _, _ in }, removeAll: {}, size: { 0 })
  static let previewValue = testValue
}

extension DependencyValues {
  var responseCache: ResponseCache {
    get { self[ResponseCache.self] }
    set { self[ResponseCache.self] = newValue }
  }
}

// MARK: - Freshness

/// Where the data a screen shows came from, keyed like the cache. Screens read
/// it to say "saved copy from 3 hours ago" when the network couldn't answer.
struct Freshness: Equatable, Sendable {
  /// When the data on screen arrived from the server.
  var savedAt: Date
  /// The last attempt to refresh it failed (offline, timeout, server error).
  var refreshFailed: Bool
}

extension SharedKey where Self == InMemoryKey<[String: Freshness]>.Default {
  static var freshness: Self {
    Self[.inMemory("freshness"), default: [:]]
  }
}

// MARK: - Loading

enum CachedLoad {
  /// The stored answer for `key` at once, then, unless it's younger than the
  /// policy allows (and the person didn't pull to refresh), the server's.
  /// A failed refresh after a stored answer ends quietly: the screen keeps
  /// what it shows and `Freshness` says it's a saved copy. With nothing stored
  /// the failure is thrown, as an uncached request would.
  static func values<Value: Codable & Sendable>(
    _ key: String,
    policy: CachePolicy,
    force: Bool = false,
    fetch: @escaping @Sendable () async throws -> Value
  ) -> AsyncThrowingStream<Value, Error> {
    @Dependency(\.responseCache) var cache
    @Dependency(\.date) var date
    let freshness = Shared(.freshness)
    let decoder = JSONDecoder()
    let encoder = JSONEncoder()

    return AsyncThrowingStream { continuation in
      let task = Task { [cache, date] in
        var shownCached = false
        if let entry = cache.load(key), let value = try? decoder.decode(Value.self, from: entry.data) {
          // Before the copy: a screen that keeps its copy's age reads it
          // when the copy arrives.
          freshness.withLock { $0[key] = Freshness(savedAt: entry.savedAt, refreshFailed: false) }
          continuation.yield(value)
          shownCached = true
          if !force, date.now.timeIntervalSince(entry.savedAt) < policy.maxAge {
            continuation.finish()
            return
          }
        }
        // Offline: what's saved is the answer; with nothing saved, say so
        // at once instead of waiting for the request to time out.
        if !Connectivity.isOnlineNow {
          if shownCached {
            freshness.withLock { $0[key]?.refreshFailed = true }
            continuation.finish()
          } else {
            continuation.finish(throwing: URLError(.notConnectedToInternet))
          }
          return
        }
        do {
          let value = try await fetch()
          let arrived = date.now
          if let data = try? encoder.encode(value) {
            cache.save(key, data, arrived)
          }
          freshness.withLock { $0[key] = Freshness(savedAt: arrived, refreshFailed: false) }
          continuation.yield(value)
          continuation.finish()
        } catch {
          if shownCached, !(error is CancellationError) {
            freshness.withLock { $0[key]?.refreshFailed = true }
            continuation.finish()
          } else {
            continuation.finish(throwing: error)
          }
        }
      }
      continuation.onTermination = { _ in task.cancel() }
    }
  }
}

extension Effect {
  /// Loads through the response cache: `loaded` with the stored copy at once,
  /// then with the server's; `failed` only when there is nothing to show.
  static func cached<Value: Codable & Sendable>(
    _ key: String,
    policy: CachePolicy,
    force: Bool = false,
    fetch: @escaping @Sendable () async throws -> Value,
    loaded: @escaping @Sendable (Value) -> Action,
    failed: @escaping @Sendable () -> Action,
    finished: (@Sendable () -> Action)? = nil
  ) -> Self {
    .run { send in
      for try await value in CachedLoad.values(key, policy: policy, force: force, fetch: fetch) {
        await send(loaded(value))
      }
      // After the last answer (the fresh one, when a saved copy came first).
      if let finished {
        await send(finished())
      }
    } catch: { error, send in
      guard !(error is CancellationError) else { return }
      await send(failed())
    }
  }
}
