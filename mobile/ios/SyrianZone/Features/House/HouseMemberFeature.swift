import ComposableArchitecture
import SwiftUI

/// A People's Assembly member (`Pages/House/Show.tsx`), with the other
/// members for the same governorate.
@Reducer
struct HouseMemberFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    /// Nil only for a record without one, which the list can still open.
    let memberNumber: String?
    var member: HouseMember?
    /// Every member, for the peers. The list's own request and saved copy.
    var roster: [HouseMember] = []
    var loading: LoadingState = .idle

    /// From the list, or a member saved by an earlier build: the record shows at once.
    init(member: HouseMember) {
      memberNumber = member.memberNumber
      self.member = member
    }

    /// From a link, `/house/members/{memberNumber}`.
    init(memberNumber: String) {
      self.memberNumber = memberNumber
    }

    var peers: [HouseMember] {
      member.map { HouseRoster.peers(of: $0, in: roster) } ?? []
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case retryTapped
    case loaded([HouseMember])
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.roster.isEmpty, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let members):
        state.loading = .idle
        state.roster = members
        if let number = state.memberNumber, let member = members.first(where: { $0.memberNumber == number }) {
          state.member = member
        }
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  /// The whole list, not `v1.house.members.show`: the peers need it, and the
  /// list screen has usually saved it already, so the page asks for nothing.
  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("house/members", policy: .daily, force: force) { [apiClient] in
      try await apiClient.houseMembers()
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

// MARK: - View

struct HouseMemberView: View {
  let store: StoreOf<HouseMemberFeature>

  var body: some View {
    // A link's page has nothing to show until its first answer: that is a
    // load, not a member that does not exist.
    let waiting = store.member == nil && store.roster.isEmpty && store.loading == .idle
    LoadingContainer(state: waiting ? .loading : store.loading, isEmpty: store.member == nil, emptyTitle: "لم يُعثر على هذا العضو") {
      store.send(.retryTapped)
    } content: {
      if let member = store.member {
        content(member)
      }
    }
    .navigationTitle(store.member?.nameAr ?? "عضو مجلس الشعب")
    .navigationBarTitleDisplayMode(.inline)
    .task { await store.send(.task).finish() }
  }

  private func content(_ member: HouseMember) -> some View {
    let peers = store.peers
    return List {
      Section {
        VStack(alignment: .leading, spacing: 8) {
          FlowLayout(spacing: 6) {
            Pill(text: "مجلس الشعب السوري 2026", color: .secondary)
            Pill(text: member.governorateName, color: .teal)
            if let method = member.selectionMethod.nonEmpty {
              Pill(text: method, color: member.selectionColor)
            }
            if let position = member.managementPosition.nonEmpty {
              Pill(text: position, color: .orange)
            }
          }
          Text(member.nameAr).font(.title2.bold())
          Text(member.role).font(.subheadline).foregroundStyle(.secondary)
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
      }
      if member.facebookLink != nil || member.twitterLink != nil {
        Section("حسابات التواصل") {
          if let url = member.facebookLink {
            Link(destination: url) { Label("فيسبوك", systemImage: "person.2.fill") }
          }
          if let url = member.twitterLink {
            Link(destination: url) { Label("إكس (تويتر)", systemImage: "at") }
          }
        }
      }
      Section {
        if let id = member.governorateId.nonEmpty {
          NavigationLink(state: Route.State.governorate(GovernorateDetailFeature.State(id: id, name: member.governorateName))) {
            LabeledContent("المحافظة", value: member.governorateName)
          }
        } else {
          InfoRow("المحافظة", member.governorateName)
        }
        InfoRow("المنطقة / الدائرة", member.district)
        InfoRow("البلدة / القرية", member.town)
        InfoRow("طريقة الاختيار", member.selectionMethod)
        InfoRow("الفئة", member.category)
        InfoRow("المنصب الإداري", member.managementPosition)
        InfoRow("رقم العضوية", member.memberNumber)
        InfoRow("الحالة", member.statusLabel)
        InfoRow("الجنس", member.genderLabel)
        InfoRow("سنة الميلاد (بحسب المصدر)", member.birthYear.map(String.init))
        InfoRow("العمر عند النشر", member.age.map { "\($0) عاماً" })
      } footer: {
        Link("المصدر: مركز عمران للدراسات الاستراتيجية، المخطط التفاعلي لمجلس الشعب السوري 2026", destination: houseSourceURL)
          .font(.footnote)
      }
      if !peers.isEmpty {
        Section("أعضاء آخرون عن محافظة \(member.governorateName) (\(peers.count))") {
          ForEach(peers, id: \.stableID) { peer in
            NavigationLink(state: Route.State.houseMember(HouseMemberFeature.State(member: peer))) {
              LabeledContent {
                Text(peer.managementPosition.nonEmpty ?? peer.district ?? "").lineLimit(1)
              } label: {
                Text(peer.nameAr).lineLimit(2)
              }
            }
          }
        }
      }
    }
  }
}

extension HouseMember {
  /// "عضو مجلس الشعب السوري عن محافظة حلب (منبج)", as the page's subtitle.
  fileprivate var role: String {
    let title = gender == "F" ? "عضوة مجلس الشعب السوري" : "عضو مجلس الشعب السوري"
    return "\(title) عن محافظة \(governorateName)" + (district.nonEmpty.map { " (\($0))" } ?? "")
  }

  fileprivate var facebookLink: URL? {
    Self.webLink(facebookUrl)
  }

  fileprivate var twitterLink: URL? {
    Self.webLink(twitterUrl)
  }

  /// `safeExternalUrl`: an http or https link only.
  private static func webLink(_ raw: String?) -> URL? {
    guard
      let text = raw?.trimmingCharacters(in: .whitespacesAndNewlines),
      let url = URL(string: text),
      url.scheme.map({ ["http", "https"].contains($0.lowercased()) }) == true
    else { return nil }
    return url
  }
}
