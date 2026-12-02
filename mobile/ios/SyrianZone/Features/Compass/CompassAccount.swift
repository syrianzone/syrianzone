import ComposableArchitecture
import Foundation

/// The results a signed-in person keeps on the account, as the website's
/// saved results list and the save button under a result handle them. Every
/// call goes through `AccountSession`: a refused token signs the compass out.
extension CompassFeature {
  /// The server lists at most this many saved results (`CompassRuns::HISTORY_LIMIT`).
  static let accountHistoryLimit = 50

  func reduceAccount(_ state: inout State, _ action: Action) -> Effect<Action> {
    @Dependency(\.compassClient) var compassClient
    switch action {
    case .accountRunsLoaded(let runs):
      // A load that answers after a sign-out is dropped.
      guard let account = state.account else {
        state.accountRuns = []
        return .none
      }
      state.accountRuns = runs
      // A device run removed from the account elsewhere is no longer saved
      // there. A full list may leave older saved runs out, so only a shorter
      // one says so.
      if runs.count < Self.accountHistoryLimit {
        let ids = Set(runs.map(\.id))
        for run in state.runs where run.isSaved(on: account) && !ids.contains(run.accountID ?? -1) {
          update(&state, run: run.id) {
            $0.accountID = nil
            $0.accountOwner = nil
          }
        }
      }
      return .none

    case .accountRunSelected(let id):
      guard state.account != nil, let run = state.accountRuns.first(where: { $0.id == id }) else { return .none }
      state.shareURL = nil
      state.phase = .account(run)
      return .none

    case .deleteAccountRunTapped(let id):
      state.alert = AlertState {
        TextState("حذف هذه النتيجة؟")
      } actions: {
        ButtonState(role: .destructive, action: .confirmDeleteAccountRun(id)) { TextState("حذف") }
        ButtonState(role: .cancel) { TextState("إلغاء") }
      } message: {
        TextState("ستُحذف من حسابك، ولا يمكن التراجع عن الحذف.")
      }
      return .none

    case .alert(.presented(.confirmDeleteAccountRun(let id))):
      return deleteAccountRun(id, &state)

    case .removeFromAccountTapped:
      guard case .result(let run) = state.phase, run.isSaved(on: state.account), let id = run.accountID else { return .none }
      return deleteAccountRun(id, &state)

    case .accountRunDeleted(let id):
      state.accountBusy = false
      state.accountRuns.removeAll { $0.id == id }
      for run in state.runs where run.accountID == id {
        update(&state, run: run.id) {
          $0.accountID = nil
          $0.accountOwner = nil
        }
      }
      return .none

    case .saveToAccountTapped:
      guard case .result(let run) = state.phase, let owner = state.account?.id else { return .none }
      state.accountBusy = true
      state.message = nil
      let submission = Self.submission(for: run, spectra: state.spectra, figures: state.figures)
      return .run { [compassClient] send in
        try await send(.savedToAccount(runID: run.id, accountID: compassClient.saveRun(submission, run.statsToken != nil), owner: owner))
      } catch: { error, send in
        await send(.accountFailed(Self.accountError(error, or: "تعذّر الحفظ في الحساب، بقيت نتيجتك على هذا الجهاز.")))
      }

    case .savedToAccount(let runID, let accountID, let owner):
      state.accountBusy = false
      update(&state, run: runID) {
        $0.accountID = accountID
        $0.accountOwner = owner
      }
      return loadAccountRuns(state)

    case .accountFailed(let error):
      state.accountBusy = false
      if error == .signedOut || error == .banned {
        state.$account.withLock { $0 = nil }
        state.accountRuns = []
      }
      state.message = error.errorDescription
      return .none

    default:
      return .none
    }
  }

  /// A plain request, not the response cache: the cache is keyed by path
  /// only, so the next account on the device would see this one's results.
  func loadAccountRuns(_ state: State) -> Effect<Action> {
    @Dependency(\.compassClient) var compassClient
    guard state.account != nil else { return .none }
    return .run { [compassClient] send in
      try await send(.accountRunsLoaded(compassClient.accountRuns()))
    } catch: { error, send in
      await send(.accountFailed(Self.accountError(error, or: "تعذّر جلب نتائجك المحفوظة.")))
    }
  }

  func deleteAccountRuns(_ state: State) -> Effect<Action> {
    @Dependency(\.compassClient) var compassClient
    guard state.account != nil else { return .none }
    return .run { [compassClient] send in
      try await compassClient.deleteAccountRuns()
      await send(.accountRunsLoaded([]))
    } catch: { error, send in
      await send(.accountFailed(Self.accountError(error, or: "تعذّر حذف نتائجك المحفوظة.")))
    }
  }

  private func deleteAccountRun(_ id: CompassAccountRun.ID, _ state: inout State) -> Effect<Action> {
    @Dependency(\.compassClient) var compassClient
    state.accountBusy = true
    state.message = nil
    return .run { [compassClient] send in
      try await compassClient.deleteAccountRun(id)
      await send(.accountRunDeleted(id))
    } catch: { error, send in
      await send(.accountFailed(Self.accountError(error, or: "تعذّر حذف النتيجة من حسابك.")))
    }
  }

  /// A refusal keeps its reason. Anything else, a 422 the generated client
  /// could not decode included, gets the general message.
  private static func accountError(_ error: any Error, or message: String) -> AccountError {
    if let error = error as? AccountError {
      return error
    }
    return .failed((error as? ServerMessageError)?.message ?? message)
  }
}
