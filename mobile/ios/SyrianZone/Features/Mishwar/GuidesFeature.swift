import ComposableArchitecture
import SwiftUI

/// أدلّاء مشوار: the people who add places, ranked four ways as on the
/// website (points, places, saves, recent activity), with their rank. A
/// guide opens the places they added.
@Reducer
struct GuidesFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.mishwarClient) private var mishwarClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var sort: GuidesSort = .points
    var guides: [Guide] = []
    var loading: LoadingState = .idle

    var cacheKey: String {
      "guides?sort=\(sort.rawValue)"
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case refresh
    case sortSelected(GuidesSort)
    case loaded([Guide])
    case failed
  }

  private enum CancelID {
    case load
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

      case .sortSelected(let sort):
        guard sort != state.sort else { return .none }
        state.sort = sort
        // Another ranking's rows never stand under this chip.
        state.guides = []
        return load(&state, force: false)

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
    return .cached(state.cacheKey, policy: .hourly, force: force) { [mishwarClient, sort = state.sort] in
      try await mishwarClient.guides(sort)
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
    // A newer sort or a refresh drops the answer still on its way.
    .cancellable(id: CancelID.load, cancelInFlight: true)
  }
}

// MARK: - View

struct GuidesView: View {
  let store: StoreOf<GuidesFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.guides.isEmpty, emptyTitle: "لا يوجد مساهمون بعد") {
      store.send(.refresh)
    } content: {
      List {
        Section {
          ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
              ForEach(GuidesSort.allCases, id: \.self) { sort in
                CategoryChip(title: sort.labelAr, selected: store.sort == sort) {
                  store.send(.sortSelected(sort))
                }
              }
            }
            .padding(.vertical, 4)
          }
        }
        .chipRowSection()

        Section {
          ForEach(store.guides, id: \.userId) { guide in
            RouteLink(state: .places(PlacesFeature.State(guide: guide.userId, guideName: guide.name))) {
              GuideRow(guide: guide, showsRecent: store.sort == .recent)
            }
          }
        } footer: {
          Text("مكان مقبول: 15 نقطة. كل صورة على مكان مقبول: 5 نقاط. وصف وافٍ (200 حرف أو أكثر): 5 نقاط إضافية. كل حفظ يحصل عليه مكانك: نقطة واحدة.")
        }
      }
      .refreshable { await store.send(.refresh).finish() }
    }
    .navigationTitle("أدلّاء مشوار")
    .navigationBarTitleDisplayMode(.inline)
    .freshness(store.cacheKey)
    .task { await store.send(.task).finish() }
  }
}

private struct GuideRow: View {
  let guide: Guide
  let showsRecent: Bool

  var body: some View {
    HStack(spacing: 12) {
      Text(guide.rank <= 3 ? ["🥇", "🥈", "🥉"][guide.rank - 1] : "\(guide.rank)")
        .font(.callout.monospacedDigit().weight(.semibold))
        .foregroundStyle(.secondary)
        .frame(minWidth: 28)
      RemoteImage(url: guide.avatarUrl.flatMap(URL.init(string:)), size: 40, cornerRadius: 20, systemImage: "person.fill")
      VStack(alignment: .leading, spacing: 2) {
        Text(guide.name).font(.body.weight(.medium)).lineLimit(2)
        Text("\(MishwarRules.rankName(level: guide.level)) · المستوى \(guide.level)")
          .font(.caption)
          .foregroundStyle(.tint)
        Text(
          ["\(guide.points) نقطة", "\(guide.approvedCount) مساهمة", "\(guide.savesTotal) حفظ", showsRecent ? "\(guide.recentCount) خلال 30 يوماً" : nil]
            .compactMap(\.self)
            .joined(separator: " · ")
        )
        .font(.caption)
        .foregroundStyle(.secondary)
      }
    }
    .accessibilityElement(children: .combine)
  }
}
