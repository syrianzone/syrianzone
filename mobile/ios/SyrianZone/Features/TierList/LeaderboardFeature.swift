import Charts
import ComposableArchitecture
import SwiftUI

/// نتائج تقييم الحكومة — the collective ranking per category (the web's
/// /tierlist/leaderboard): daily score history, the top three, and the full list.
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

    var groups: [Leaderboard.GroupsPayloadPayload] {
      (data?.groups ?? []).sorted { $0.sortOrder < $1.sortOrder }
    }

    var rows: [LeaderboardEntry] {
      guard let key = selectedRankingKey else { return [] }
      return (data?.rankings.additionalProperties[key] ?? []).sorted { $0.rank < $1.rank }
    }

    /// The top five's running score total, day by day: the web chart's
    /// default (تراكمي) view.
    var history: [(name: String, points: [(date: Date, score: Int)])] {
      guard let history = data?.history.additionalProperties else { return [] }
      return rows.prefix(5).map { row in
        var total = 0
        let points = (history[row.candidateId] ?? [])
          .compactMap { point in LeaderboardFeature.day(point.date).map { (date: $0, score: point.score) } }
          .sorted { $0.date < $1.date }
          .map { point -> (date: Date, score: Int) in
            total += point.score
            return (point.date, total)
          }
        return (row.name, points)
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
    case loaded(Leaderboard)
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.data == nil, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .statusChanged(let status):
        guard status != state.status else { return .none }
        state.status = status
        return load(&state)

      case .groupSelected(let key):
        state.selectedRankingKey = key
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

  /// History dates are `YYYY-MM-DD HH:MM:SS`.
  fileprivate static func day(_ string: String) -> Date? {
    try? Date(String(string.prefix(10)), strategy: .iso8601.year().month().day())
  }
}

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
        } footer: {
          Text("نتائج تصويت جماهيري لا تمثل رأياً رسمياً.")
        }

        if store.rows.isEmpty {
          Section {
            Text("لا توجد نتائج لهذا التصنيف بعد.").foregroundStyle(.secondary)
          }
        } else {
          let history = store.state.history
          if history.contains(where: { $0.points.count > 1 }) {
            Section {
              HistoryChart(series: history)
            } header: {
              Text("تقدّم الأوائل")
            } footer: {
              Text("مجموع النقاط التراكمي لأوّل خمسة.")
            }
          }

          Section("الأوائل") {
            Podium(rows: Array(store.rows.prefix(3)))
          }

          Section {
            ForEach(store.rows, id: \.candidateId) { row in
              LeaderboardRow(row: row, successorName: store.state.successorName(of: row))
            }
          } header: {
            Text("الترتيب الكامل")
          } footer: {
            Text("النقاط مجموع تقييمات المشاركين، والمعدّل متوسط التقييم لكل صوت.")
          }
        }
      }
    }
    .navigationTitle("نتائج تقييم الحكومة")
    .navigationBarTitleDisplayMode(.inline)
    .refreshable { await store.send(.retryTapped).finish() }
    .task { await store.send(.task).finish() }
  }
}

private struct HistoryChart: View {
  let series: [(name: String, points: [(date: Date, score: Int)])]

  var body: some View {
    Chart {
      ForEach(series, id: \.name) { item in
        ForEach(item.points, id: \.date) { point in
          LineMark(x: .value("اليوم", point.date, unit: .day), y: .value("النقاط", point.score))
            .foregroundStyle(by: .value("المسؤول", item.name))
            .interpolationMethod(.monotone)
        }
      }
    }
    .chartLegend(position: .bottom, alignment: .leading)
    // Time runs left to right, as on the web chart.
    .environment(\.layoutDirection, .leftToRight)
    .frame(height: 220)
    .padding(.vertical, 8)
    .accessibilityLabel("مجموع النقاط لأوّل خمسة مسؤولين عبر الأيام")
  }
}

private struct Podium: View {
  let rows: [LeaderboardEntry]

  var body: some View {
    HStack(alignment: .bottom, spacing: 12) {
      ForEach(rows, id: \.candidateId) { row in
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
          Text(row.avg, format: .number.precision(.fractionLength(1)))
            .font(.caption2.monospacedDigit())
            .foregroundStyle(.secondary)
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
      Text("\(row.rank)")
        .font(.subheadline.monospacedDigit().bold())
        .foregroundStyle(.secondary)
        .frame(minWidth: 24)
      CandidateAvatar(url: row.imageUrl, size: 40)
      VStack(alignment: .leading, spacing: 2) {
        HStack(spacing: 6) {
          Text(row.name).font(.subheadline.weight(.medium))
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
        Text("\(row.votes.formatted()) صوت · \(row.score.formatted(.number.notation(.compactName))) نقطة")
          .font(.caption2.monospacedDigit())
          .foregroundStyle(.secondary)
      }
    }
    .accessibilityElement(children: .combine)
  }

  private var formerLine: String? {
    var parts: [String] = []
    if let ended = row.termEndedAt.nonEmpty {
      parts.append("حتى \(ended.prefix(10))")
    }
    if let successorName {
      parts.append("خلفه \(successorName)")
    }
    return parts.isEmpty ? nil : parts.joined(separator: " · ")
  }
}
