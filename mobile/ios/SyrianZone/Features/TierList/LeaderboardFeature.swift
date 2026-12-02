import ComposableArchitecture
import SwiftUI

/// نتائج تقييم الحكومة: the collective ranking per category (the web's
/// /tierlist/leaderboard): the score history chart, the top three, and the full list.
@Reducer
struct LeaderboardFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var status: LeaderboardStatus = .active
    var data: Leaderboard?
    var loading: LoadingState = .idle
    var selectedRankingKey: String?
    /// Candidates picked for the chart. Empty draws the top five, as the web's "الكل".
    var chartPicks: [String] = []

    var groups: [Leaderboard.GroupsPayloadPayload] {
      (data?.groups ?? []).sorted { $0.sortOrder < $1.sortOrder }
    }

    var selectedGroupName: String {
      groups.first { $0.rankingKey == selectedRankingKey }?.name ?? ""
    }

    var rows: [LeaderboardEntry] {
      guard let key = selectedRankingKey else { return [] }
      return (data?.rankings.additionalProperties[key] ?? []).sorted { $0.rank < $1.rank }
    }

    /// The chart's candidates: the picks still in the rows, or the top five
    /// when no pick is (a status switch can take every pick away).
    var chartRows: [LeaderboardEntry] {
      let picked = rows.filter { chartPicks.contains($0.candidateId) }
      return picked.isEmpty ? Array(rows.prefix(5)) : picked
    }

    var chartShowsTopFive: Bool {
      !rows.contains { chartPicks.contains($0.candidateId) }
    }

    /// Each candidate's daily history, for the chart.
    var history: [String: [TierChart.Point]] {
      (data?.history.additionalProperties ?? [:]).mapValues { points in
        points.map { TierChart.Point(date: $0.date, votes: $0.votes, score: $0.score) }
      }
    }

    func successorName(of row: LeaderboardEntry) -> String? {
      guard let id = row.successorId else { return nil }
      return data?.rankings.additionalProperties.values.joined().first { $0.candidateId == id }?.name
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case retryTapped
    case statusChanged(LeaderboardStatus)
    case groupSelected(String)
    /// A chart chip: a candidate, or nil for the top five.
    case chartPickTapped(String?)
    case loaded(Leaderboard)
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        // The view cancels its load when it goes away. Without data, ask
        // again, even if the state still says the cancelled load is running.
        guard state.data == nil else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .statusChanged(let status):
        guard status != state.status else { return .none }
        state.status = status
        return load(&state)

      case .groupSelected(let key):
        state.selectedRankingKey = key
        state.chartPicks = []
        return .none

      case .chartPickTapped(nil):
        state.chartPicks = []
        return .none

      case .chartPickTapped(let id?):
        // Picks gone from the rows (after a status switch) no longer count.
        let rows = state.rows
        state.chartPicks.removeAll { pick in !rows.contains { $0.candidateId == pick } }
        if let index = state.chartPicks.firstIndex(of: id) {
          state.chartPicks.remove(at: index)
        } else {
          state.chartPicks.append(id)
        }
        return .none

      case .loaded(let data):
        state.loading = .idle
        state.data = data
        if state.selectedRankingKey == nil || !state.groups.contains(where: { $0.rankingKey == state.selectedRankingKey }) {
          state.selectedRankingKey = (state.groups.first(where: \.isDefault) ?? state.groups.first)?.rankingKey
        }
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("polls/\(TierList.pollSlug)/leaderboard/\(state.status.rawValue)", policy: .live, force: force) { [apiClient, status = state.status] in
      try await apiClient.leaderboard(TierList.pollSlug, status)
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
    .cancellable(id: "leaderboard", cancelInFlight: true)
  }
}

// MARK: - View

struct LeaderboardView: View {
  let store: StoreOf<LeaderboardFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.data == nil) {
      store.send(.retryTapped)
    } content: {
      List {
        Section {
          Picker("المسؤولون", selection: Binding(get: { store.status }, set: { store.send(.statusChanged($0)) })) {
            Text("الحاليون").tag(LeaderboardStatus.active)
            Text("السابقون").tag(LeaderboardStatus.former)
            Text("الكل").tag(LeaderboardStatus.all)
          }
          .pickerStyle(.segmented)
          if store.groups.count > 1 {
            Picker("التصنيف", selection: Binding(
              get: { store.selectedRankingKey ?? "" },
              set: { store.send(.groupSelected($0)) }
            )) {
              ForEach(store.groups, id: \.rankingKey) { group in
                Text(group.name).tag(group.rankingKey)
              }
            }
            .pickerStyle(.segmented)
          }
          NavigationLink(state: Route.State.tierList(TierListFeature.State())) {
            Label("صوّت الآن", systemImage: "checkmark.square")
          }
        } header: {
          if let ago = store.data.flatMap({ TierList.timeAgo($0.generatedAt, now: .now) }) {
            Text("\(ago) · اسحب للأسفل لأحدث النتائج")
          }
        } footer: {
          Text("منصة تصويت جماهيرية ذات طابع مجتمعي. النتائج تعكس أصوات المشاركين ولا تمثل رأياً رسمياً، ولا ترتبط بأي جهة حكومية.")
        }

        // A failed refresh keeps the last answer on screen, so it says so.
        if store.loading == .failed {
          Section {
            Label("تعذّر تحميل الترتيب", systemImage: "exclamationmark.triangle.fill")
              .foregroundStyle(.red)
          }
        }

        if store.groups.isEmpty {
          Section {
            Text("لا توجد تصنيفات منشورة حالياً.").foregroundStyle(.secondary)
          }
        } else if store.rows.isEmpty {
          Section {
            Text("لا توجد نتائج لهذا التصنيف بعد.").foregroundStyle(.secondary)
          }
        } else {
          let name = store.selectedGroupName
          if !store.state.history.isEmpty {
            LeaderboardChartSection(
              title: "تقدم \(name)",
              rows: store.rows,
              shown: store.state.chartRows,
              showsTopFive: store.chartShowsTopFive,
              history: store.state.history
            ) { store.send(.chartPickTapped($0)) }
              .id(store.selectedRankingKey)
          }

          if store.rows.count >= 3 {
            Section("أفضل 3 - \(name)") {
              Podium(rows: Array(store.rows.prefix(3)))
            }
          }

          Section {
            ForEach(store.rows, id: \.candidateId) { row in
              LeaderboardRow(row: row, successorName: store.state.successorName(of: row))
            }
          } header: {
            Text("قائمة \(name)")
          } footer: {
            Text("النقاط مجموع تقييمات المشاركين، والمعدّل متوسط التقييم لكل صوت.")
          }
        }
      }
    }
    .navigationTitle("نتائج تقييم الحكومة")
    .navigationBarTitleDisplayMode(.inline)
    .freshness("polls/\(TierList.pollSlug)/leaderboard/\(store.status.rawValue)")
    .refreshable { await store.send(.retryTapped).finish() }
    .task { await store.send(.task).finish() }
  }
}

/// The top three, the first in the middle, as on the web.
private struct Podium: View {
  let rows: [LeaderboardEntry]

  var body: some View {
    HStack(alignment: .bottom, spacing: 12) {
      ForEach([rows[1], rows[0], rows[2]], id: \.candidateId) { row in
        VStack(spacing: 6) {
          ZStack(alignment: .bottomTrailing) {
            CandidateAvatar(url: row.imageUrl, size: row.rank == 1 ? 72 : 58)
            Text("\(row.rank)")
              .font(.caption.bold())
              .foregroundStyle(.white)
              .frame(width: 22, height: 22)
              .background(medal(row.rank), in: Circle())
          }
          Text(row.name).font(.caption.weight(.semibold)).multilineTextAlignment(.center).lineLimit(2)
          if let title = row.title.nonEmpty {
            Text(title).font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center).lineLimit(2)
          }
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
      }
    }
    .padding(.vertical, 8)
  }

  private func medal(_ rank: Int) -> Color {
    switch rank {
    case 1: .yellow
    case 2: .gray
    default: .brown
    }
  }
}

private struct LeaderboardRow: View {
  let row: LeaderboardEntry
  let successorName: String?

  var body: some View {
    HStack(spacing: 12) {
      Text("#\(row.rank)")
        .font(.subheadline.monospacedDigit().bold())
        .foregroundStyle(.secondary)
        .frame(minWidth: 32)
      CandidateAvatar(url: row.imageUrl, size: 40)
      VStack(alignment: .leading, spacing: 2) {
        HStack(spacing: 6) {
          Text(row.name).font(.subheadline.weight(.medium)).lineLimit(2)
          if row.status == "archived" {
            Pill(text: "سابق", color: .gray)
          }
        }
        if let title = row.title.nonEmpty {
          Text(title).font(.caption).foregroundStyle(.secondary).lineLimit(1)
        }
        if row.status == "archived", let line = formerLine {
          Text(line).font(.caption2).foregroundStyle(.secondary)
        }
      }
      Spacer(minLength: 8)
      VStack(alignment: .trailing, spacing: 2) {
        Text(row.avg, format: .number.precision(.fractionLength(2)))
          .font(.subheadline.monospacedDigit().bold())
        Text("\(TierList.compactCount(row.votes)) صوت · \(TierList.compactCount(row.score)) نقطة")
          .font(.caption2.monospacedDigit())
          .foregroundStyle(.secondary)
          .lineLimit(1)
      }
    }
    // A former official's row is quieter, as on the web.
    .opacity(row.status == "archived" ? 0.7 : 1)
    .accessibilityElement(children: .combine)
  }

  private var formerLine: String? {
    var parts: [String] = []
    if let ended = row.termEndedAt.nonEmpty {
      parts.append("حتى \(ended.prefix(10))")
    }
    if let reason = row.archiveReason.nonEmpty {
      parts.append(reason)
    }
    if let successorName {
      parts.append("خلفه \(successorName)")
    }
    return parts.isEmpty ? nil : parts.joined(separator: " · ")
  }
}
