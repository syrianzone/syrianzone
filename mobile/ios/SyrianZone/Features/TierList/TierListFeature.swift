import ComposableArchitecture
import SwiftUI

/// تقييم الحكومة: rank officials of one category into six tiers and submit
/// the day's ballot (the web's /tierlist). One ballot a day per device, scored
/// by the server. Results are in `LeaderboardFeature`.
@Reducer
struct TierListFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient
  @Dependency(\.date.now) private var now
  @Dependency(\.uuid) private var uuid

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var board: PollBoard?
    var loading: LoadingState = .idle
    var voteDay = ""
    var selectedGroupID: String?
    /// Candidate ids per tier, in the order they were placed (their rank).
    var placements: [TierKey: [String]] = [:]
    /// Candidates picked to move together, as on the web.
    var selection: [String] = []
    var isSubmitting = false
    var status: Status?

    @Shared(.deviceID) var deviceID
    @Shared(.tierListVotedDay) var votedDay

    enum Status: Equatable {
      case submitted
      case failed(String)
    }

    /// Categories open to voting, in the poll's order.
    var groups: [PollGroup] {
      (board?.groups ?? []).filter(\.isActive).sorted { $0.sortOrder < $1.sortOrder }
    }

    var selectedGroupName: String? {
      groups.first { $0.id == selectedGroupID }?.name
    }

    /// The selected category's candidates in the day's order. The website
    /// shuffles the whole roster with the day's seed, then keeps the
    /// category, so this does too: a shuffle of the category alone gives
    /// another order.
    var candidates: [PollCandidate] {
      guard let board else { return [] }
      let group = groups.first { $0.id == selectedGroupID }
      return TierList.shuffled(board.candidates, seed: "\(board.poll.id)|\(voteDay)").filter { candidate in
        guard candidate.status == "active" else { return false }
        guard let group else { return true }
        if let groupID = candidate.candidateGroupId {
          return groupID == group.id
        }
        return group.key == candidate.category
      }
    }

    var bank: [PollCandidate] {
      let placed = Set(placements.values.flatMap(\.self))
      return candidates.filter { !placed.contains($0.id) }
    }

    /// The board's candidates in screen order: the tiers, best first, then the list.
    var boardOrder: [String] {
      TierKey.allCases.flatMap { placements[$0] ?? [] } + bank.map(\.id)
    }

    func candidates(in tier: TierKey) -> [PollCandidate] {
      let byID = Dictionary(uniqueKeysWithValues: candidates.map { ($0.id, $0) })
      return (placements[tier] ?? []).compactMap { byID[$0] }
    }

    func tier(of candidateID: String) -> TierKey? {
      TierKey.allCases.first { placements[$0]?.contains(candidateID) == true }
    }

    var placedCount: Int {
      placements.values.reduce(0) { $0 + $1.count }
    }

    var hasVotedToday: Bool {
      !voteDay.isEmpty && votedDay == voteDay
    }

    var canSubmit: Bool {
      placedCount >= TierList.minimumSelections && !hasVotedToday && !isSubmitting
    }
  }

  // MARK: - Action

  enum Action {
    case task
    /// The app came back to the foreground: the voting day may have changed.
    case becameActive
    case retryTapped
    case loaded(PollBoard)
    case failed
    case groupSelected(String)
    case candidateTapped(String)
    case selectionCleared
    /// Moves candidates to a tier, or back to the list for nil.
    case place(candidateIDs: [String], tier: TierKey?)
    case move(candidateID: String, by: Int)
    case clearTapped
    case submitTapped
    case submitted(voteDay: String)
    case submitFailed(String)
  }

  private enum CancelID { case load }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        // The screen can stay in a stack overnight: re-read the day on return.
        if state.board != nil {
          refreshVoteDay(&state)
          return .none
        }
        // The view cancels its load when it goes away. Without a board, ask
        // again, even if the state still says the cancelled load is running.
        return load(&state)

      case .becameActive:
        refreshVoteDay(&state)
        return .none

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let board):
        state.loading = .idle
        state.board = board
        refreshVoteDay(&state)
        if state.selectedGroupID == nil || !state.groups.contains(where: { $0.id == state.selectedGroupID }) {
          state.selectedGroupID = (state.groups.first(where: \.isDefault) ?? state.groups.first)?.id
        }
        // A new board can drop an official or the chosen category. Keep only
        // what the screen shows: the rest was counted and sent, but unseen.
        let shown = Set(state.candidates.map(\.id))
        state.placements = state.placements.mapValues { $0.filter(shown.contains) }.filter { !$0.value.isEmpty }
        state.selection.removeAll { !shown.contains($0) }
        return .none

      case .failed:
        state.loading = .failed
        return .none

      case .groupSelected(let id):
        guard id != state.selectedGroupID else { return .none }
        // A ballot ranks one category: switching starts over, as on the web.
        state.selectedGroupID = id
        state.placements = [:]
        state.selection = []
        state.status = nil
        return .none

      case .candidateTapped(let id):
        if let index = state.selection.firstIndex(of: id) {
          state.selection.remove(at: index)
        } else {
          state.selection.append(id)
        }
        return .none

      case .selectionCleared:
        state.selection = []
        return .none

      case .place(let ids, let tier):
        // A drop can carry any text: only this board's candidates move, in
        // the order the screen shows them.
        let moving = state.boardOrder.filter(ids.contains)
        guard !moving.isEmpty else { return .none }
        state.placements = TierList.moving(moving, to: tier, in: state.placements)
        state.selection.removeAll(where: moving.contains)
        state.status = nil
        return .none

      case .move(let candidateID, let offset):
        guard
          let tier = state.tier(of: candidateID),
          var ids = state.placements[tier],
          let index = ids.firstIndex(of: candidateID)
        else { return .none }
        let target = index + offset
        guard ids.indices.contains(target) else { return .none }
        ids.swapAt(index, target)
        state.placements[tier] = ids
        return .none

      case .clearTapped:
        state.placements = [:]
        state.selection = []
        state.status = nil
        return .none

      case .submitTapped:
        // A ballot counts for the day it is sent on, not the day the screen opened.
        refreshVoteDay(&state)
        guard state.canSubmit else { return .none }
        if state.deviceID.isEmpty {
          let id = uuid().uuidString.lowercased()
          state.$deviceID.withLock { $0 = id }
        }
        state.isSubmitting = true
        state.status = nil
        let ballot = Ballot(tiers: state.placements, deviceID: state.deviceID)
        return .run { [apiClient, voteDay = state.voteDay] send in
          try await apiClient.submitBallot(TierList.pollSlug, ballot)
          await send(.submitted(voteDay: voteDay))
        } catch: { error, send in
          // NOTE: a 422 without `errors` does not decode on this spec, so it
          // arrives here as a client error, not as the server's message.
          await send(.submitFailed((error as? ServerMessageError)?.message ?? "حدث خطأ أو تم التصويت اليوم."))
        }

      case .submitted(let voteDay):
        state.isSubmitting = false
        state.status = .submitted
        state.$votedDay.withLock { $0 = voteDay }
        return .none

      case .submitFailed(let message):
        state.isSubmitting = false
        state.status = .failed(message)
        // The saved board can be a day old, and the server refuses a ballot
        // with an official who left since: bring the board up to date.
        return load(&state, force: true)
      }
    }
  }

  private func refreshVoteDay(_ state: inout State) {
    guard let board = state.board else { return }
    state.voteDay = TierList.voteDay(now: now, timeZone: board.poll.timezone)
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("polls/\(TierList.pollSlug)", policy: .daily, force: force) { [apiClient] in
      try await apiClient.poll(TierList.pollSlug)
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
    .cancellable(id: CancelID.load, cancelInFlight: true)
  }
}

// MARK: - View

struct TierListView: View {
  let store: StoreOf<TierListFeature>
  @Environment(\.scenePhase) private var scenePhase
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @State private var confirmingClear = false

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.board == nil) {
      store.send(.retryTapped)
    } content: {
      List {
        Section {
          Text("منصة تصويت جماهيرية ذات طابع مجتمعي. النتائج تعكس أصوات المشاركين ولا تمثل رأياً رسمياً، ولا ترتبط بأي جهة حكومية.")
            .font(.footnote)
            .foregroundStyle(.secondary)
          NavigationLink(state: Route.State.tierLeaderboard(LeaderboardFeature.State())) {
            Label("عرض النتائج الجماعية", systemImage: "chart.bar.xaxis")
          }
        }

        if store.groups.count > 1 {
          Section {
            Picker("التصنيف", selection: Binding(
              get: { store.selectedGroupID ?? "" },
              set: { store.send(.groupSelected($0)) }
            )) {
              ForEach(store.groups, id: \.id) { group in
                Text(group.name).tag(group.id)
              }
            }
            .pickerStyle(.segmented)
          } footer: {
            Text("تقييم واحد في اليوم لتصنيف واحد. تغيير التصنيف يبدأ التقييم من جديد.")
          }
        }

        if store.candidates.isEmpty {
          Section {
            ContentUnavailableView("لا يوجد مرشحون في هذا التصنيف بعد.", systemImage: "person.3")
          }
        } else {
          Section {
            ForEach(TierKey.allCases) { tier in
              TierRow(tier: tier, candidates: store.state.candidates(in: tier), selection: store.selection, actions: actions)
            }
          } header: {
            HStack {
              Text("تقييمك")
              Spacer()
              if store.placedCount > 0 {
                Button("مسح الاختيارات", role: .destructive) { confirmingClear = true }
                  .font(.caption)
              }
            }
          }

          Section {
            BankGrid(candidates: store.bank, selection: store.selection, actions: actions)
          } header: {
            Text("المرشحون")
          } footer: {
            Text("انقر على المسؤولين لتحديدهم ثم اختر المستوى، أو اسحب البطاقة إلى المستوى. اضغط مطولاً على البطاقة لنقلها أو لتغيير ترتيبها.")
          }

          Section {
            submitArea
          }
        }
      }
      .refreshable { await store.send(.retryTapped).finish() }
      .safeAreaInset(edge: .bottom, spacing: 0) {
        if !store.selection.isEmpty {
          SelectionBar(
            count: store.selection.count,
            canReturn: store.selection.contains { store.state.tier(of: $0) != nil },
            place: { place(store.selection, $0) },
            clear: { store.send(.selectionCleared) }
          )
        }
      }
    }
    .navigationTitle("تقييم الحكومة")
    .freshness("polls/\(TierList.pollSlug)")
    .confirmationDialog("مسح كل الاختيارات؟", isPresented: $confirmingClear, titleVisibility: .visible) {
      Button("مسح", role: .destructive) { store.send(.clearTapped, animation: motion) }
    } message: {
      Text("ستعود كل البطاقات إلى قائمة المرشحين.")
    }
    .sensoryFeedback(.selection, trigger: store.selection)
    .task { await store.send(.task).finish() }
    .onChange(of: scenePhase) { _, phase in
      if phase == .active {
        store.send(.becameActive)
      }
    }
  }

  private var motion: Animation? {
    reduceMotion ? nil : .snappy(duration: 0.2)
  }

  private var actions: TierBoardActions {
    TierBoardActions(
      tap: { store.send(.candidateTapped($0)) },
      place: { place($0, $1) },
      move: { store.send(.move(candidateID: $0, by: $1), animation: motion) }
    )
  }

  /// Moves candidates and tells VoiceOver where they went, as the web's
  /// status region does.
  private func place(_ ids: [String], _ tier: TierKey?) {
    let names = store.candidates.filter { ids.contains($0.id) }.map(\.name)
    store.send(.place(candidateIDs: ids, tier: tier), animation: motion)
    if let announcement = TierList.moveAnnouncement(names: names, to: tier) {
      UIAccessibility.post(notification: .announcement, argument: announcement)
    }
  }

  @ViewBuilder
  private var submitArea: some View {
    if store.hasVotedToday {
      Label("سجّلنا تقييمك اليوم. يمكنك التقييم مجدداً غداً.", systemImage: "checkmark.seal.fill")
        .foregroundStyle(.green)
      NavigationLink(state: Route.State.tierLeaderboard(LeaderboardFeature.State())) {
        Label("عرض النتائج", systemImage: "chart.bar.xaxis")
      }
    } else {
      Button {
        store.send(.submitTapped)
      } label: {
        HStack {
          Spacer()
          if store.isSubmitting {
            ProgressView()
          } else {
            Text("أرسل تقييمك (\(store.placedCount))").bold()
          }
          Spacer()
        }
      }
      .disabled(!store.canSubmit)
      if store.placedCount < TierList.minimumSelections {
        Text("قيّم \(TierList.minimumSelections) مسؤولين على الأقل لإرسال التقييم.")
          .font(.footnote)
          .foregroundStyle(.secondary)
      }
    }
    if store.placedCount > 0 {
      TierShareLink(
        group: store.selectedGroupName,
        names: Dictionary(uniqueKeysWithValues: TierKey.allCases.map { ($0, store.state.candidates(in: $0).map(\.name)) })
      )
    }
    if case .failed(let message) = store.status {
      Label(message, systemImage: "exclamationmark.triangle.fill")
        .foregroundStyle(.red)
    }
  }
}
