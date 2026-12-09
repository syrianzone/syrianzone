import ComposableArchitecture
import SwiftUI

extension SharedKey where Self == FileStorageKey<Set<String>>.Default {
  /// Notices the person closed. Each id carries the date of what it says, so
  /// a notice comes back when its content changes.
  static var dismissedNotices: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "dismissed-notices.json")), default: []]
  }
}

/// A coloured notice with a close button; once closed it stays closed.
struct DismissibleNotice<Content: View>: View {
  /// Stable for the notice's current content (`currency-legal:2026-08-20`).
  let id: String
  var tint: Color = .orange
  @ViewBuilder let content: () -> Content
  @Shared(.dismissedNotices) private var dismissed

  var body: some View {
    if !dismissed.contains(id) {
      content()
        .padding(14)
        .padding(.trailing, 28)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(tint.opacity(0.12), in: RoundedRectangle(cornerRadius: 18))
        .overlay(alignment: .topTrailing) {
          Button {
            withAnimation(.snappy) {
              _ = $dismissed.withLock { $0.insert(id) }
            }
          } label: {
            Image(systemName: "xmark")
              .font(.caption.weight(.bold))
              .foregroundStyle(.secondary)
              .frame(width: 28, height: 28)
              .background(.thinMaterial, in: Circle())
              // Inside the label, so the whole 44 point corner takes the tap.
              .padding(8)
              .contentShape(.rect)
          }
          .accessibilityLabel("إخفاء التنبيه")
        }
        .transition(.opacity.combined(with: .scale(scale: 0.96, anchor: .top)))
    }
  }
}
