import ComposableArchitecture
import SwiftUI

/// تقييم الحكومة — rank officials of one category into six tiers and submit
/// the day's ballot (the web's /tierlist). One ballot a day per device, scored
/// by the server; results are in `LeaderboardFeature`.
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

    /// The selected category's candidates in the day's shuffled order, as on the web.
    var candidates: [PollCandidate] {
      guard let board else { return [] }
      let group = groups.first { $0.id == selectedGroupID }
      let inGroup = board.candidates.filter { candidate in
        guard candidate.status == "active" else { return false }
        guard let group else { return true }
        if let groupID = candidate.candidateGroupId {
          return groupID == group.id
        }
        return group.key == candidate.category
      }
      return TierList.shuffled(inGroup, seed: "\(board.poll.id)|\(voteDay)")
    }

    var bank: [PollCandidate] {
      let placed = Set(placements.values.flatMap(\.self))
      return candidates.filter { !placed.contains($0.id) }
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
    case place(candidateID: String, tier: TierKey?)
    case move(candidateID: String, by: Int)
    case clearTapped
    case submitTapped
    case submitted(voteDay: String)
    case submitFailed(String)
  }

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
        guard state.loading != .loading else { return .none }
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
        return .none

      case .failed:
        state.loading = .failed
        return .none

      case .groupSelected(let id):
        guard id != state.selectedGroupID else { return .none }
        // A ballot ranks one category; switching starts over, as on the web.
        state.selectedGroupID = id
        state.placements = [:]
        state.status = nil
        return .none

      case .place(let candidateID, let tier):
        for key in TierKey.allCases {
          state.placements[key]?.removeAll { $0 == candidateID }
        }
        if let tier {
          state.placements[tier, default: []].append(candidateID)
        }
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
        state.status = nil
        return .none

      case .submitTapped:
        // A ballot counts for the day it's sent on, not the day the screen opened.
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
          await send(.submitFailed((error as? ServerMessageError)?.message ?? "تعذّر إرسال التقييم. تحقّق من اتصالك ثم أعد المحاولة."))
        }

      case .submitted(let voteDay):
        state.isSubmitting = false
        state.status = .submitted
        state.$votedDay.withLock { $0 = voteDay }
        return .none

      case .submitFailed(let message):
        state.isSubmitting = false
        state.status = .failed(message)
        return .none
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
  }
}

struct TierListView: View {
  let store: StoreOf<TierListFeature>
  @Environment(\.scenePhase) private var scenePhase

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

        Section {
          ForEach(TierKey.allCases) { tier in
            TierRow(tier: tier, candidates: store.state.candidates(in: tier)) { action in
              store.send(action)
            }
          }
        } header: {
          HStack {
            Text("تقييمك")
            Spacer()
            if store.placedCount > 0 {
              Button("مسح", role: .destructive) { store.send(.clearTapped) }
                .font(.caption)
            }
          }
        }

        if !store.bank.isEmpty {
          Section {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 96), spacing: 12)], spacing: 16) {
              ForEach(store.bank, id: \.id) { candidate in
                Menu {
                  TierMenu(candidateID: candidate.id, current: nil) { store.send($0) }
                } label: {
                  BankCard(candidate: candidate)
                }
                .tint(.primary)
                .accessibilityHint("اختر المستوى")
              }
            }
            .padding(.vertical, 8)
          } header: {
            Text("اختر مسؤولاً ثم المستوى المناسب")
          }
        }

        Section {
          submitArea
        }
      }
    }
    .navigationTitle("تقييم الحكومة")
    .task { await store.send(.task).finish() }
    .onChange(of: scenePhase) { _, phase in
      if phase == .active {
        store.send(.becameActive)
      }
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
    if case .failed(let message) = store.status {
      Label(message, systemImage: "exclamationmark.triangle.fill")
        .foregroundStyle(.red)
    }
  }
}

/// One tier: its coloured label and the candidates placed in it, in rank order.
private struct TierRow: View {
  let tier: TierKey
  let candidates: [PollCandidate]
  let send: (TierListFeature.Action) -> Void

  var body: some View {
    HStack(alignment: .center, spacing: 10) {
      VStack(spacing: 2) {
        Text(tier.rawValue).font(.title2.bold())
        Text(tier.arabic).font(.caption2.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.7)
      }
      .foregroundStyle(.white)
      .frame(width: 70, height: 62)
      .background(tier.color, in: RoundedRectangle(cornerRadius: 10))
      .accessibilityElement(children: .combine)

      if candidates.isEmpty {
        Text("لا أحد بعد")
          .font(.caption)
          .foregroundStyle(.tertiary)
      } else {
        ScrollView(.horizontal, showsIndicators: false) {
          HStack(spacing: 10) {
            ForEach(Array(candidates.enumerated()), id: \.element.id) { index, candidate in
              Menu {
                TierMenu(candidateID: candidate.id, current: tier, send: send)
                if candidates.count > 1 {
                  Divider()
                  if index > 0 {
                    Button("قدّمه في الترتيب", systemImage: "arrow.right") { send(.move(candidateID: candidate.id, by: -1)) }
                  }
                  if index < candidates.count - 1 {
                    Button("أخّره في الترتيب", systemImage: "arrow.left") { send(.move(candidateID: candidate.id, by: 1)) }
                  }
                }
              } label: {
                VStack(spacing: 4) {
                  CandidateAvatar(url: candidate.imageUrl, size: 48)
                  Text(candidate.name)
                    .font(.caption2)
                    .lineLimit(1)
                    .frame(width: 64)
                }
                .foregroundStyle(.primary)
              }
              .tint(.primary)
              .accessibilityLabel("\(candidate.name)، المستوى \(tier.arabic)")
            }
          }
        }
      }
    }
    .padding(.vertical, 4)
  }
}

/// Moves a candidate to a tier, or back to the list.
private struct TierMenu: View {
  let candidateID: String
  let current: TierKey?
  let send: (TierListFeature.Action) -> Void

  var body: some View {
    ForEach(TierKey.allCases) { tier in
      Button {
        send(.place(candidateID: candidateID, tier: tier))
      } label: {
        if tier == current {
          Label("\(tier.rawValue) · \(tier.arabic)", systemImage: "checkmark")
        } else {
          Text("\(tier.rawValue) · \(tier.arabic)")
        }
      }
    }
    if current != nil {
      Divider()
      Button("أعده إلى القائمة", systemImage: "arrow.uturn.backward", role: .destructive) {
        send(.place(candidateID: candidateID, tier: nil))
      }
    }
  }
}

private struct BankCard: View {
  let candidate: PollCandidate

  var body: some View {
    VStack(spacing: 6) {
      CandidateAvatar(url: candidate.imageUrl, size: 60)
      Text(candidate.name)
        .font(.caption.weight(.medium))
        .multilineTextAlignment(.center)
        .lineLimit(2, reservesSpace: true)
      if let title = candidate.title.nonEmpty {
        Text(title)
          .font(.caption2)
          .foregroundStyle(.secondary)
          .multilineTextAlignment(.center)
          .lineLimit(2, reservesSpace: true)
      }
    }
    .foregroundStyle(.primary)
    .frame(maxWidth: .infinity)
    .contentShape(Rectangle())
  }
}
