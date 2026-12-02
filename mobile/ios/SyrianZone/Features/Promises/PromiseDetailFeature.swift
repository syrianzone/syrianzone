import ComposableArchitecture
import SwiftUI

/// One promise: the statement, its sources, the timeline of updates, the
/// public's answer to "will it be kept?", and a way to tell the editors more.
@Reducer
struct PromiseDetailFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient
  @Dependency(\.promisesClient) private var promisesClient
  @Dependency(\.date.now) private var now
  @Dependency(\.uuid) private var uuid

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    let number: Int
    /// Shown as the title while the full promise loads.
    var title: String
    var promise: PromiseDetail?
    /// When the copy in `promise` was saved. Kept with it, not read from the
    /// shared freshness, which another screen of the same promise moves.
    var promiseSavedAt: Date?
    var loading: LoadingState = .idle
    var isVoting = false
    var voteError: String?
    @Presents var report: PromiseReportFeature.State?
    /// The server's thanks for a report, shown where it was sent from.
    var reportThanks: String?

    @Shared(.deviceID) var deviceID
    @Shared(.promiseBallots) var ballots
    @Shared(.freshness) var freshness
    @Shared(.account) var account

    init(number: Int, title: String = "") {
      self.number = number
      self.title = title
    }

    /// The saved copy of this page, and how old the copy on screen is.
    var cacheKey: String {
      "promises/\(number)"
    }

    /// This voter's answer on this promise, if they gave one.
    var mine: PromiseBallot? {
      PromiseBallot.mine(ballots[number], voter: PromiseBallot.voter(account))
    }

    /// The page's tally, or this voter's own when the page predates the vote.
    var votes: PromiseTally? {
      promise.map { promise in
        let server = PromiseTally(yes: promise.votes.yes, no: promise.votes.no)
        return PromiseBallot.newest(mine, server: server, savedAt: promiseSavedAt)
      }
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case retryTapped
    case loaded(PromiseDetail)
    case failed
    case voteTapped(Bool)
    /// `tally` is nil from a debug build, which the server never counted.
    case voted(believes: Bool, tally: PromiseTally?)
    case voteFailed(String)
    /// The server refused the account's token while the vote was on its way.
    case voteSessionEnded(String)
    case reportTapped(PromiseReportKind)
    case report(PresentationAction<PromiseReportFeature.Action>)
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
        // The cache sets the freshness before it hands over a copy.
        state.promiseSavedAt = state.freshness[state.cacheKey]?.savedAt
        state.title = promise.title
        return .none

      case .failed:
        state.loading = .failed
        return .none

      case .voteTapped(let believes):
        // One answer per voter. Tapping the other one changes it.
        guard state.promise?.votingOpen == true, !state.isVoting, state.mine?.believes != believes else { return .none }
        if state.deviceID.isEmpty {
          let id = uuid().uuidString.lowercased()
          state.$deviceID.withLock { $0 = id }
        }
        state.isVoting = true
        state.voteError = nil
        return .run { [promisesClient, number = state.number, deviceID = state.deviceID] send in
          let tally = try await promisesClient.vote(number, believes, deviceID)
          await send(.voted(believes: believes, tally: tally))
        } catch: { error, send in
          if let ended = error as? AccountError, ended == .signedOut || ended == .banned {
            await send(.voteSessionEnded(ended.errorDescription ?? "انتهت جلستك. سجّل الدخول من جديد."))
          } else {
            await send(.voteFailed((error as? ServerMessageError)?.message ?? "تعذّر تسجيل رأيك. تحقّق من اتصالك ثم أعد المحاولة."))
          }
        }

      case .voted(let believes, let tally):
        state.isVoting = false
        guard let shown = state.votes else { return .none }
        let votes = PromiseBallot.after(voting: believes, server: tally, shown: shown, mine: state.mine)
        let ballot = PromiseBallot(believes: believes, votes: votes, votedAt: now, voter: PromiseBallot.voter(state.account))
        let number = state.number
        state.$ballots.withLock { $0[number] = ballot }
        return .none

      case .voteFailed(let message):
        state.isVoting = false
        state.voteError = message
        return .none

      case .voteSessionEnded(let message):
        // Signed out everywhere, as the report form does. The person signs
        // in again and votes as the account, never as a guest by mistake.
        state.isVoting = false
        state.voteError = message
        state.$account.withLock { $0 = nil }
        return .none

      case .reportTapped(let kind):
        guard state.account != nil else { return .none }
        state.reportThanks = nil
        state.report = PromiseReportFeature.State(number: state.number, kind: kind)
        return .none

      case .report(.presented(.sent(let thanks))):
        state.reportThanks = thanks
        return .none

      case .report:
        return .none
      }
    }
    .ifLet(\.$report, action: \.report) { PromiseReportFeature() }
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached(state.cacheKey, policy: .hourly, force: force) { [apiClient, number = state.number] in
      try await apiClient.promise(number)
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

struct PromiseDetailView: View {
  @Bindable var store: StoreOf<PromiseDetailFeature>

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
    .freshness(store.cacheKey)
    .task { await store.send(.task).finish() }
    .sheet(item: $store.scope(state: \.report, action: \.report)) { store in
      PromiseReportSheet(store: store)
    }
  }

  private func content(_ promise: PromiseDetail) -> some View {
    List {
      statement(promise)
      record(promise)
      reports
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
    if let votes = store.votes {
      Section("هل تعتقد أن هذا الوعد سيتحقق؟") {
        PromiseVotesView(
          votes: votes,
          open: promise.votingOpen,
          mine: store.mine?.believes,
          isVoting: store.isVoting,
          error: store.voteError
        ) { believes in
          store.send(.voteTapped(believes))
        }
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

  /// Sending an update or a correction needs an account. Signed out, each
  /// entry says so instead of being a button that leads nowhere.
  private var reports: some View {
    Section {
      ForEach(PromiseReportKind.allCases, id: \.self) { kind in
        if store.account != nil {
          Button(kind.title, systemImage: kind.symbol) { store.send(.reportTapped(kind)) }
        } else {
          LabeledContent {
            Text("يتطلب تسجيل الدخول")
          } label: {
            Label(kind.title, systemImage: kind.symbol)
          }
          .foregroundStyle(.secondary)
        }
      }
    } footer: {
      if let thanks = store.reportThanks {
        Text(thanks).foregroundStyle(.green)
      } else if store.account == nil {
        Text("سجّل الدخول لإرسال تحديث أو بلاغ عن هذا الوعد حتى يراجعه المحررون.")
      }
    }
    .sensoryFeedback(.success, trigger: store.reportThanks)
  }

  /// Who made the related promise, and its deadline or else when it was made.
  private func note(for related: PromiseDetail.RelatedPromisesPayloadPayload) -> String {
    let date = related.deadlineDate.map { "الموعد \(PromiseText.date($0))" } ?? PromiseText.date(related.statementDate)
    return "\(related.speakerName) · \(date)"
  }
}

extension SharedKey where Self == FileStorageKey<[Int: PromiseBallot]>.Default {
  /// This device's answers to "will it be kept?", by promise number. The
  /// server keeps a hash of the device id and returns only totals, so the
  /// answer itself is remembered here.
  static var promiseBallots: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "promise-ballots.json")), default: [:]]
  }
}
