import ComposableArchitecture
import SwiftUI

/// أدلّاء مشوار — the people who add places, ranked by their points, with
/// their level and how many of their places were published and saved.
@Reducer
struct GuidesFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var guides: [Guide] = []
    var loading: LoadingState = .idle
  }

  static let cacheKey = "guides"

  // MARK: - Action

  enum Action {
    case task
    case refresh
    case loaded([Guide])
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.guides.isEmpty, state.loading != .loading else { return .none }
        return load(&state, force: false)

      case .refresh:
        return load(&state, force: true)

      case .loaded(let guides):
        state.loading = .idle
        state.guides = guides
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool) -> Effect<Action> {
    state.loading = .loading
    return .cached(Self.cacheKey, policy: .hourly, force: force, fetch: apiClient.guides) { .loaded($0) } failed: { .failed }
  }
}

// MARK: - View

struct GuidesView: View {
  let store: StoreOf<GuidesFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.guides.isEmpty) {
      store.send(.refresh)
    } content: {
      List {
        Section {
          ForEach(store.guides, id: \.userId) { guide in
            HStack(spacing: 12) {
              Text(guide.rank <= 3 ? ["🥇", "🥈", "🥉"][guide.rank - 1] : "\(guide.rank)")
                .font(.callout.monospacedDigit().weight(.semibold))
                .foregroundStyle(.secondary)
                .frame(minWidth: 28)
              RemoteImage(url: guide.avatarUrl.flatMap(URL.init(string:)), size: 40, cornerRadius: 20, systemImage: "person.fill")
              VStack(alignment: .leading, spacing: 2) {
                Text(guide.name).font(.body.weight(.medium))
                Text(guide.savesTotal > 0 ? "\(guide.approvedCount) مكاناً منشوراً · حُفظت \(guide.savesTotal) مرة" : "\(guide.approvedCount) مكاناً منشوراً")
                  .font(.caption)
                  .foregroundStyle(.secondary)
              }
              Spacer()
              VStack(alignment: .trailing, spacing: 2) {
                Text("\(guide.points)").font(.headline.monospacedDigit())
                Text("المستوى \(guide.level)").font(.caption2).foregroundStyle(.secondary)
              }
            }
            .accessibilityElement(children: .combine)
          }
        } footer: {
          Text("تُكسب النقاط من الأماكن المنشورة ومن حفظ الزوّار لها.")
        }
      }
      .refreshable { await store.send(.refresh).finish() }
    }
    .navigationTitle("أدلّاء مشوار")
    .navigationBarTitleDisplayMode(.inline)
    .freshness(GuidesFeature.cacheKey)
    .task { await store.send(.task).finish() }
  }
}
