import ComposableArchitecture
import SwiftUI

/// The person's own route drafts, as the website's dashboard lists them: each
/// opens in the studio, and one still in review can be withdrawn.
@Reducer
struct TransitSubmissionsFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.transitStudioClient) private var studioClient
  @Dependency(\.dismiss) private var dismiss

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    /// The studio's cities, for the drafts' city names.
    let cities: [TransitCity]
    /// The draft open in the studio: one with work is replaced only after
    /// the person agrees.
    let studioDraft: TransitStudioDraft
    var drafts: [StudioRouteDraft] = []
    var loading = LoadingState.idle
    var withdrawing: Int?
    var error: String?
    @Presents var confirmation: ConfirmationDialogState<Action.Confirmation>?

    func cityName(_ id: String) -> String {
      cities.first { $0.id == id }?.nameAr ?? id
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case retryTapped
    case loaded([StudioRouteDraft])
    case failed(StudioFailure)
    case openTapped(StudioRouteDraft)
    case withdrawTapped(Int)
    case withdrawn(Int)
    case withdrawFailed(StudioFailure)
    case doneTapped
    case confirmation(PresentationAction<Confirmation>)
    case delegate(Delegate)

    enum Confirmation: Equatable {
      case withdraw(Int)
      case open(StudioRouteDraft)
    }

    enum Delegate: Equatable {
      case open(StudioRouteDraft)
      case withdrawn(Int)
      case signedOut
    }
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.drafts.isEmpty, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state)

      case .loaded(let drafts):
        state.loading = .idle
        state.drafts = drafts
        return .none

      case .failed(let failure):
        state.loading = .failed
        return failure.signedOut ? .send(.delegate(.signedOut)) : .none

      case .openTapped(let draft):
        let studio = state.studioDraft
        guard studio.hasWork, studio != TransitStudioDraft(StudioPayload(draft)) else { return .send(.delegate(.open(draft))) }
        state.confirmation = .replacing(.open(draft))
        return .none

      case .confirmation(.presented(.open(let draft))):
        return .send(.delegate(.open(draft)))

      case .withdrawTapped(let id):
        state.confirmation = ConfirmationDialogState {
          TextState("سحب هذا الاقتراح؟")
        } actions: {
          ButtonState(role: .destructive, action: .withdraw(id)) { TextState("سحب") }
          ButtonState(role: .cancel) { TextState("إلغاء") }
        } message: {
          TextState("سيتم إلغاء الاقتراح ولا يمكن التراجع.")
        }
        return .none

      case .confirmation(.presented(.withdraw(let id))):
        state.withdrawing = id
        state.error = nil
        return .run { [studioClient] send in
          try await studioClient.withdraw(id)
          await send(.withdrawn(id))
        } catch: { error, send in
          await send(.withdrawFailed(StudioFailure(error, fallback: "تعذر سحب الاقتراح")))
        }

      case .withdrawn(let id):
        state.withdrawing = nil
        state.drafts.removeAll { $0.id == id }
        return .send(.delegate(.withdrawn(id)))

      case .withdrawFailed(let failure):
        state.withdrawing = nil
        state.error = failure.message
        return failure.signedOut ? .send(.delegate(.signedOut)) : .none

      case .doneTapped:
        return .run { [dismiss] _ in await dismiss() }

      case .confirmation, .delegate:
        return .none
      }
    }
    .ifLet(\.$confirmation, action: \.confirmation)
  }

  private func load(_ state: inout State) -> Effect<Action> {
    state.loading = .loading
    // Signed-in answers stay out of the response cache.
    return .run { [studioClient] send in
      try await send(.loaded(studioClient.drafts()))
    } catch: { error, send in
      await send(.failed(StudioFailure(error, fallback: "تعذّر تحميل مساهماتك.")))
    }
  }
}

// MARK: - View

struct TransitSubmissionsView: View {
  @Bindable var store: StoreOf<TransitSubmissionsFeature>

  var body: some View {
    NavigationStack {
      LoadingContainer(state: store.loading, isEmpty: store.drafts.isEmpty, emptyTitle: "لم تقدّم أي مسودات لخطوط النقل بعد.") {
        store.send(.retryTapped)
      } content: {
        List {
          if let error = store.error {
            Label(error, systemImage: "exclamationmark.triangle").foregroundStyle(.red)
          }
          Section {
            ForEach(store.drafts, id: \.id) { draft in
              Button {
                store.send(.openTapped(draft))
              } label: {
                SubmissionRow(draft: draft, city: store.state.cityName(draft.cityId), withdrawing: store.withdrawing == draft.id)
              }
              .swipeActions {
                if draft.status == "pending" {
                  Button("سحب") { store.send(.withdrawTapped(draft.id)) }
                    .tint(.red)
                }
              }
            }
          } footer: {
            Text("اضغط على مسودة لفتحها في الاستوديو. اسحب المسودة التي ما زالت قيد المراجعة إلى الجانب لسحب الاقتراح.")
          }
        }
        .refreshable { await store.send(.retryTapped).finish() }
      }
      .navigationTitle("مساهماتي")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .confirmationAction) {
          Button("تم") { store.send(.doneTapped) }
        }
      }
    }
    .presentationDetents([.medium, .large])
    .presentationDragIndicator(.visible)
    .task { await store.send(.task).finish() }
    .confirmationDialog($store.scope(state: \.confirmation, action: \.confirmation))
  }
}

private struct SubmissionRow: View {
  let draft: StudioRouteDraft
  let city: String
  let withdrawing: Bool

  var body: some View {
    HStack(spacing: 12) {
      VStack(alignment: .leading, spacing: 4) {
        Text(draft.nameAr).font(.body.weight(.medium)).foregroundStyle(.primary).lineLimit(2)
        HStack(spacing: 8) {
          status
          if draft.routeId != nil {
            Pill(text: "تعديل لخط منشور", color: .blue)
          }
        }
        Text([city, draft.createdAt?.formatted(.dateTime.day().month().year().locale(Locale(identifier: "ar-u-nu-latn")))]
          .compactMap(\.self)
          .joined(separator: " · "))
          .font(.caption)
          .foregroundStyle(.secondary)
        if draft.status == "rejected", let reason = draft.rejectionReason.nonEmpty {
          Text("سبب الرفض: \(reason)").font(.caption).foregroundStyle(.red)
        }
      }
      Spacer(minLength: 0)
      if withdrawing {
        ProgressView()
      }
    }
    .padding(.vertical, 2)
    .accessibilityElement(children: .combine)
  }

  /// The website's status badges.
  @ViewBuilder
  private var status: some View {
    switch draft.status {
    case "approved": Pill(text: "مقبول", color: .green)
    case "rejected": Pill(text: "مرفوض", color: .red)
    default: Pill(text: "قيد المراجعة", color: .orange)
    }
  }
}
