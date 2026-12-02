import ComposableArchitecture
import SwiftUI

/// One crossing: its state now, each work window, the WhatsApp line, the way
/// there and the message to share.
@Reducer
struct CrossingDetailFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.crossingsClient) private var client
  @Dependency(\.responseCache) private var responseCache

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    let slug: String
    var crossing: Crossing?
    var source: CrossingsSource?
    var loading = LoadingState.idle
    /// The server has not answered for this page yet. It stays true when a
    /// request is abandoned, so the page asks again.
    var awaitsServer: Bool

    /// From the list, which hands over the record and its source: nothing
    /// to ask. A saved item has the record alone, as it was on the day it
    /// was saved, so its page asks the server.
    init(crossing: Crossing, source: CrossingsSource? = nil) {
      slug = crossing.slug
      self.crossing = crossing
      self.source = source
      awaitsServer = source == nil
    }

    /// From a link, `/crossings/{slug}`.
    init(slug: String) {
      self.slug = slug
      awaitsServer = true
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case retryTapped
    case loaded(CrossingPage)
    case failed
    case refreshFinished
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        // The list's copy is complete. A link or a saved item asks the server.
        guard state.awaitsServer, state.loading != .loading else { return .none }
        if state.crossing == nil {
          let known = stored(state.slug)
          state.crossing = known.0
          state.source = known.1
        }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let page):
        state.loading = .idle
        state.crossing = page.crossing
        state.source = page.source
        return .none

      case .failed:
        state.loading = .failed
        return .none

      case .refreshFinished:
        state.awaitsServer = false
        return .none
      }
    }
  }

  /// What the device already has of a crossing, so its link opens offline:
  /// its row in the saved list with the list's source, or the saved item.
  private func stored(_ slug: String) -> (Crossing?, CrossingsSource?) {
    if
      let entry = responseCache.load(CrossingsFeature.cacheKey),
      let index = try? JSONDecoder().decode(CrossingsIndex.self, from: entry.data),
      let crossing = index.data.first(where: { $0.slug == slug }) {
      return (crossing, index.source)
    }
    for item in Shared(.savedItems).wrappedValue {
      if case .crossing(let crossing) = item.kind, crossing.slug == slug {
        return (crossing, nil)
      }
    }
    return (nil, nil)
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("crossings/\(state.slug)", policy: .live, force: force) { [client, slug = state.slug] in
      try await client.show(slug)
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    } finished: {
      .refreshFinished
    }
  }
}

// MARK: - View

struct CrossingDetailView: View {
  let store: StoreOf<CrossingDetailFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.crossing == nil) {
      store.send(.retryTapped)
    } content: {
      if let crossing = store.crossing {
        // Redrawn on the minute, so the state and the shared message stay true.
        TimelineView(.everyMinute) { context in
          CrossingDetailList(crossing: crossing, source: store.source, minute: SyriaCalendar.minute(context.date))
            .refreshable { await store.send(.retryTapped).finish() }
        }
      }
    }
    .navigationTitle(store.crossing?.nameAr ?? "")
    .navigationBarTitleDisplayMode(.inline)
    .freshness("crossings/\(store.slug)")
    .task { await store.send(.task).finish() }
  }
}

private struct CrossingDetailList: View {
  let crossing: Crossing
  let source: CrossingsSource?
  let minute: Int

  var body: some View {
    let status = crossing.status(atMinute: minute)
    let border = [CrossingDirection(rawValue: crossing.direction ?? "")?.label, crossing.country.nonEmpty.map { "مع \($0)" }]
    List {
      Section {
        VStack(alignment: .leading, spacing: 8) {
          Pill(text: status.label, color: status.color)
          Text(crossing.nameAr).font(.title3.bold())
          Text(border.compactMap(\.self).joined(separator: " · "))
            .font(.subheadline)
            .foregroundStyle(.secondary)
          if let message = crossing.override?.message.nonEmpty {
            Text(message).font(.subheadline).foregroundStyle(.orange)
          }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
      }

      Section("ساعات العمل وحالة التشغيل") {
        if crossing.openingSoon {
          Text("هذا المنفذ حالياً قيد الافتتاح، ولم تُحدَّد ساعات عمل رسمية بعد. يُنصح بمتابعة الإعلانات الرسمية أو التواصل عبر رقم الواتساب المعتمد.")
            .font(.subheadline)
        } else {
          ForEach(crossing.windows.indices, id: \.self) { index in
            // No window is open in a crossing that is closed as a whole.
            CrossingWindowRow(window: crossing.windows[index], isOpen: status == .open && crossing.windows[index].isOpen(atMinute: minute))
          }
          if crossing.windows.isEmpty {
            InfoRow("ساعات العمل", crossing.hoursAr)
          }
          InfoRow("نوع الحركة المعتمدة", crossing.operationType)
        }
      }

      Section("بيانات التواصل والموقع") {
        InfoRow("التصنيف", crossing.typeLabel)
        InfoRow("الدولة المقابلة", crossing.country)
        InfoRow("المحافظة", crossing.governorate)
        if let url = crossing.whatsAppURL, let phone = crossing.phoneLabel {
          Link(destination: url) {
            LabeledContent {
              Text(phone).environment(\.layoutDirection, .leftToRight)
            } label: {
              Label("واتساب", systemImage: "message.fill")
            }
          }
        }
        if let coordinate = crossing.coordinate {
          Button {
            MapsHandoff.open(coordinate, name: crossing.nameAr)
          } label: {
            Label("فتح في الخرائط", systemImage: "map.fill")
          }
        } else if let url = crossing.mapsUrl.flatMap(URL.init(string:)) {
          // A crossing with no coordinates can still have the editors' link.
          Link(destination: url) {
            Label("فتح في الخرائط", systemImage: "map.fill")
          }
        }
        ShareLink(item: crossing.shareMessage(atMinute: minute)) {
          Label("مشاركة تفاصيل المنفذ", systemImage: "square.and.arrow.up")
        }
      }

      // The stored note is often the kind of traffic again.
      if let notes = crossing.notesAr.nonEmpty, notes != crossing.operationType {
        Section("ملاحظات") { Text(notes) }
      }

      CrossingsSourceNote(source: source)
    }
  }
}

/// One work window with whether the clock is inside it.
private struct CrossingWindowRow: View {
  let window: WorkWindow
  let isOpen: Bool

  var body: some View {
    LabeledContent {
      Text(window.hours).lineLimit(1)
    } label: {
      VStack(alignment: .leading, spacing: 4) {
        Text(window.label.nonEmpty.map { "حركة \($0)" } ?? "ساعات العمل اليومية")
        Text(isOpen ? "مفتوح الآن" : "مغلق الآن")
          .font(.caption.weight(.semibold))
          .foregroundStyle(isOpen ? Color.green : .red)
      }
    }
    .accessibilityElement(children: .combine)
  }
}
