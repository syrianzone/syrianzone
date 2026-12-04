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
    /// The server itself has sent the roster. Until then, a saved roster
    /// without the member can be older than the member.
    var serverAnswered = false
    /// The member's CV on the website, when a published CV names this member.
    var cvSlug: String?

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
    case loadFinished
    case answered([HouseMember])
    case failed
    case cvFound(String)
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.loading != .loading, state.roster.isEmpty || (state.member == nil && !state.serverAnswered) else { return .none }
        guard let member = state.member else { return load(&state) }
        return .merge(load(&state), findCV(for: member))

      case .retryTapped:
        return state.roster.isEmpty ? load(&state, force: true) : ask(&state)

      case .loaded(let members):
        let effect = show(members, &state)
        // A roster without the member waits for `loadFinished`.
        if state.member != nil {
          state.loading = .idle
        }
        return effect

      case .loadFinished:
        guard state.member == nil, !state.serverAnswered else {
          state.loading = .idle
          return .none
        }
        return ask(&state)

      case .answered(let members):
        state.serverAnswered = true
        state.loading = .idle
        return show(members, &state)

      case .failed:
        state.loading = .failed
        return .none

      case .cvFound(let slug):
        state.cvSlug = slug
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
    } finished: {
      .loadFinished
    }
  }

  /// A saved roster without the member can be a day older than the member,
  /// so only the server's own roster can say that the member does not exist.
  private func ask(_ state: inout State) -> Effect<Action> {
    state.loading = .loading
    return .run { [apiClient] send in
      let members = try await apiClient.houseMembers()
      await send(.answered(members))
    } catch: { error, send in
      guard !(error is CancellationError) else { return }
      await send(.failed)
    }
  }

  /// Shows the roster's copy of the member, and looks for the member's CV
  /// the first time the member is known.
  private func show(_ members: [HouseMember], _ state: inout State) -> Effect<Action> {
    let known = state.member != nil
    state.roster = members
    if let number = state.memberNumber, let member = members.first(where: { $0.memberNumber == number }) {
      state.member = member
    }
    guard !known, let member = state.member else { return .none }
    return findCV(for: member)
  }

  /// The website links a member to the published CV whose `house_member_id`
  /// is theirs. Neither the API's member nor the CV list has that id. So the
  /// page reads the CV list (saved for a day, as the CVs screen saves it) and
  /// asks each CV with the member's name which member it names.
  /// NOTE: A CV linked to the member under another name does not show.
  private func findCV(for member: HouseMember) -> Effect<Action> {
    guard let id = member.id else { return .none }
    return .run { [apiClient] send in
      for try await directory in CachedLoad.values("govtcvs", policy: .daily, fetch: apiClient.officials) {
        for official in directory.officials where HouseRoster.sameName(official.fullName, member.nameAr) || HouseRoster.sameName(official.name, member.nameAr) {
          let detail = CachedLoad.values("govtcvs/\(official.slug)", policy: .daily) { try await apiClient.official(official.slug) }
          if try await detail.contains(where: { $0.links.houseMemberId == id }) {
            await send(.cvFound(official.slug))
            return
          }
        }
      }
    } catch: { _, _ in
      // Without the CV list the page has no CV link, as before.
    }
  }
}

// MARK: - View

struct HouseMemberView: View {
  let store: StoreOf<HouseMemberFeature>

  var body: some View {
    Group {
      if store.member == nil, store.serverAnswered, store.loading == .idle {
        ContentUnavailableView {
          Label("لم يُعثر على هذا العضو", systemImage: "person.crop.circle.badge.questionmark")
        } description: {
          Text("لا يضم سجل مجلس الشعب عضواً بهذا الرقم.")
        } actions: {
          Button("إعادة المحاولة", systemImage: "arrow.clockwise") { store.send(.retryTapped) }
            .buttonStyle(.bordered)
            .labelStyle(.titleAndIcon)
        }
      } else {
        // Until the server answers, a page without its member is a load,
        // not a member that does not exist.
        LoadingContainer(state: store.member == nil && store.loading == .idle ? .loading : store.loading, isEmpty: store.member == nil) {
          store.send(.retryTapped)
        } content: {
          if let member = store.member {
            content(member)
          }
        }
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
      if let slug = store.cvSlug {
        Section {
          NavigationLink(state: Route.State.cv(CVDetailFeature.State(slug: slug, name: member.nameAr))) {
            Label("السيرة الذاتية للمسؤول", systemImage: "doc.text")
          }
        }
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
