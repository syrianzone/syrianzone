import ComposableArchitecture
import SwiftUI

/// One contributor: avatar, profile link, and their contributions grouped by
/// project, newest first.
@Reducer
struct ContributorDetailFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    let id: Int
    var name: String
    var detail: ContributorDetail?
    var loading: LoadingState = .idle

    init(id: Int, name: String = "") {
      self.id = id
      self.name = name
    }

    var cacheKey: String {
      "contributors/\(id)"
    }

    /// Contributions by repository, the busiest first.
    var projects: [(repository: String, contributions: [ContributorDetail.ContributionsPayloadPayload])] {
      Dictionary(grouping: detail?.contributions ?? [], by: \.repository)
        .map { (repository: $0.key, contributions: $0.value.sorted { $0.date > $1.date }) }
        .sorted { ($0.contributions.count, $1.repository) > ($1.contributions.count, $0.repository) }
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case refresh
    case loaded(ContributorDetail)
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.detail == nil, state.loading != .loading else { return .none }
        return load(&state, force: false)

      case .refresh:
        return load(&state, force: true)

      case .loaded(let detail):
        state.loading = .idle
        state.detail = detail
        state.name = detail.name
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool) -> Effect<Action> {
    state.loading = .loading
    return .cached(state.cacheKey, policy: .daily, force: force) { [apiClient, id = state.id] in
      try await apiClient.contributor(id)
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

// MARK: - View

struct ContributorDetailView: View {
  let store: StoreOf<ContributorDetailFeature>
  @Environment(\.openURL) private var openURL

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.detail == nil) {
      store.send(.refresh)
    } content: {
      if let detail = store.detail {
        List {
          Section {
            VStack(spacing: 10) {
              RemoteImage(url: detail.avatarUrl.flatMap(URL.init(string:)), size: 96, cornerRadius: 48, systemImage: "person.fill")
              Text(detail.name).font(.title2.bold()).environment(\.layoutDirection, .leftToRight)
              Text("\(detail.totalContributions.formatted(.number.locale(Locale(identifier: "ar-u-nu-latn")))) مساهمة")
                .foregroundStyle(.secondary)
              if let url = detail.profileURL {
                Button {
                  openURL(url)
                } label: {
                  Label("الملف الشخصي", systemImage: "person.crop.circle")
                }
                .buttonStyle(.bordered)
                .labelStyle(.titleAndIcon)
              }
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 8)
          }

          if store.projects.isEmpty {
            Section {
              Text("لا تفاصيل للمساهمات بعد، والمجموع أعلاه من GitHub.")
                .foregroundStyle(.secondary)
            }
          }
          ForEach(store.projects, id: \.repository) { project in
            Section {
              ForEach(project.contributions, id: \.id) { contribution in
                ContributionRow(contribution: contribution)
              }
            } header: {
              Text(project.repository).environment(\.layoutDirection, .leftToRight)
            }
          }
        }
        .refreshable { await store.send(.refresh).finish() }
      }
    }
    .navigationTitle(store.name)
    .navigationBarTitleDisplayMode(.inline)
    .freshness(store.cacheKey)
    .task { await store.send(.task).finish() }
  }
}

extension ContributorDetail {
  /// The profile the board links to; for a GitHub avatar without one, the
  /// GitHub profile of the same login (how the board was imported).
  var profileURL: URL? {
    if let url = profileUrl.flatMap(URL.init(string:)) {
      return url
    }
    guard avatarUrl?.contains("githubusercontent.com") == true else { return nil }
    return URL(string: "https://github.com/\(name)")
  }
}

private struct ContributionRow: View {
  let contribution: ContributorDetail.ContributionsPayloadPayload
  @Environment(\.openURL) private var openURL

  var body: some View {
    Button {
      if let url = contribution.url.flatMap(URL.init(string:)) {
        openURL(url)
      }
    } label: {
      VStack(alignment: .leading, spacing: 4) {
        Text(contribution.description.nonEmpty ?? contribution._type)
          .foregroundStyle(.primary)
          .multilineTextAlignment(.leading)
        HStack {
          Pill(text: contribution._type)
          if let date = SyriaCalendar.parseISODay(contribution.date) {
            Text(SyriaCalendar.label(date)).font(.caption).foregroundStyle(.secondary)
          }
        }
      }
    }
    .disabled(contribution.url == nil)
  }
}
