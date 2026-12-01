import ComposableArchitecture
import SwiftUI

/// One promise: the statement, its sources and the timeline of updates.
@Reducer
struct PromiseDetailFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    let number: Int
    /// Shown as the title while the full promise loads.
    var title: String
    var promise: PromiseDetail?
    var loading: LoadingState = .idle

    init(number: Int, title: String = "") {
      self.number = number
      self.title = title
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case retryTapped
    case loaded(PromiseDetail)
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.promise == nil, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let promise):
        state.loading = .idle
        state.promise = promise
        state.title = promise.title
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("promises/\(state.number)", policy: .hourly, force: force) { [apiClient, number = state.number] in
      try await apiClient.promise(number)
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

struct PromiseDetailView: View {
  let store: StoreOf<PromiseDetailFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.promise == nil) {
      store.send(.retryTapped)
    } content: {
      if let promise = store.promise {
        content(promise)
      }
    }
    .navigationTitle("وعد رقم \(store.number)")
    .navigationBarTitleDisplayMode(.inline)
    .freshness("promises/\(store.number)")
    .task { await store.send(.task).finish() }
  }

  private func content(_ promise: PromiseDetail) -> some View {
    List {
      statement(promise)
      record(promise)
    }
    .refreshable { await store.send(.retryTapped).finish() }
  }

  /// What was promised, by whom and by when.
  @ViewBuilder
  private func statement(_ promise: PromiseDetail) -> some View {
    Section {
      PromiseHeader(promise: promise)
      InfoRow("القطاع", promise.sector?.label)
      InfoRow("المحافظة", promise.isNational ? "على مستوى البلاد" : promise.governorateNames.joined(separator: "، "))
      InfoRow("الجهة المسؤولة", promise.institution?.name)
    }

    Section {
      PromiseCounterView(promise: promise)
    }

    if let next = promise.restatedBy, let number = next.number {
      Section("أُعيد إطلاق هذا الوعد بموعد جديد") {
        PromiseLinkRow(number: number, title: next.title)
      }
    }
    if let earlier = promise.restates, let number = earlier.number {
      Section("هذا الوعد إعادة لوعد سابق بموعد مختلف") {
        PromiseLinkRow(number: number, title: earlier.title, state: earlier.state)
      }
    }

    Section(promise.coSpeakers.isEmpty ? "صاحب الوعد" : "أصحاب الوعد") {
      PromiseSpeakers(promise: promise)
    }

    Section("نص الوعد") {
      PromiseQuote(promise: promise)
    }

    Section("الموعد") {
      PromiseDeadline(promise: promise)
    }

    if let target = promise.target {
      Section("الهدف المعلن") {
        PromiseTargetView(target: target)
      }
    }
  }

  /// What has happened since: the votes, the change log and the sources.
  @ViewBuilder
  private func record(_ promise: PromiseDetail) -> some View {
    let votes = PromiseTally(yes: promise.votes.yes, no: promise.votes.no)
    if votes.total > 0 || !promise.votingOpen {
      Section("هل تعتقد أن هذا الوعد سيتحقق؟") {
        PromiseVotesView(votes: votes, open: promise.votingOpen)
      }
    }

    Section("سجل الوعد") {
      PromiseTimeline(promise: promise)
    }

    if !promise.sources.isEmpty {
      Section("المصادر (\(promise.sources.count))") {
        ForEach(promise.sources, id: \.id) { source in
          PromiseSourceRow(source: source)
        }
      }
    }

    if !promise.relatedPromises.isEmpty {
      Section("وعود مرتبطة بهذا الملف (\(promise.relatedPromises.count))") {
        ForEach(promise.relatedPromises, id: \.number) { related in
          if let number = related.number {
            PromiseLinkRow(number: number, title: related.title, state: related.state, note: note(for: related))
          }
        }
      }
    }
  }

  /// Who made the related promise, and its deadline or else when it was made.
  private func note(for related: PromiseDetail.RelatedPromisesPayloadPayload) -> String {
    let date = related.deadlineDate.map { "الموعد \(PromiseText.date($0))" } ?? PromiseText.date(related.statementDate)
    return "\(related.speakerName) · \(date)"
  }
}
