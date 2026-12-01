import ComposableArchitecture
import Network
import os
import SwiftUI

// MARK: - Connectivity

/// Whether the device has a route to the internet, for the offline bar.
/// Observed once for the whole app; `NWPathMonitor` costs nothing on the wire.
@MainActor
@Observable
final class Connectivity {
  static let shared = Connectivity()

  private(set) var isOnline = true
  private let monitor = NWPathMonitor()

  /// The same, readable from any thread (the response cache asks before a
  /// request, so an offline device doesn't wait a minute for a timeout).
  nonisolated static var isOnlineNow: Bool {
    onlineFlag.withLock { $0 }
  }

  private nonisolated static let onlineFlag = OSAllocatedUnfairLock(initialState: true)

  private init() {
    monitor.pathUpdateHandler = { path in
      let online = path.status == .satisfied
      Connectivity.onlineFlag.withLock { $0 = online }
      Task { @MainActor in
        withAnimation(.snappy) { Connectivity.shared.isOnline = online }
      }
    }
    monitor.start(queue: DispatchQueue(label: "zone.syrian.connectivity"))
  }
}

/// A thin bar under the navigation bar while the device is offline: what the
/// screens show is the copy saved on the device.
struct OfflineBar: View {
  @State private var connectivity = Connectivity.shared

  var body: some View {
    if !connectivity.isOnline {
      Label("لا يوجد اتصال، تعرض آخر نسخة محفوظة", systemImage: "wifi.slash")
        .font(.footnote.weight(.medium))
        .padding(.horizontal, 12)
        .padding(.vertical, 6)
        .frame(maxWidth: .infinity)
        .background(.orange.opacity(0.18))
        .foregroundStyle(.orange)
        .accessibilityAddTraits(.isStaticText)
        .transition(.move(edge: .top).combined(with: .opacity))
    }
  }
}

// MARK: - Freshness

extension View {
  /// Says, at the foot of a screen, that it shows a saved copy and how old it
  /// is, when the last attempt to refresh `key` failed.
  func freshness(_ key: String?) -> some View {
    safeAreaInset(edge: .bottom, spacing: 0) {
      if let key {
        FreshnessNote(key: key)
      }
    }
  }
}

struct FreshnessNote: View {
  let key: String
  @Shared(.freshness) private var freshness

  var body: some View {
    if let entry = freshness[key], entry.refreshFailed {
      HStack(spacing: 6) {
        Image(systemName: "clock.arrow.circlepath")
        Text("نسخة محفوظة، آخر تحديث \(entry.savedAt.formatted(.relative(presentation: .named).locale(Locale(identifier: "ar-u-nu-latn"))))")
      }
      .font(.caption.weight(.medium))
      .foregroundStyle(.secondary)
      .padding(.horizontal, 12)
      .padding(.vertical, 6)
      .background(.regularMaterial, in: Capsule())
      .padding(.bottom, 8)
      .accessibilityElement(children: .combine)
    }
  }
}
