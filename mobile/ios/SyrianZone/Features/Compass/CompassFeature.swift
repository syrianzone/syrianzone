import ComposableArchitecture
import SwiftUI

// MARK: - Feature

/// بوصلة سوريا, a political-orientation quiz across eleven axes (the web's
/// /compass). Scoring runs on the device with the web's engine, so the same
/// answers give the same result in both. As on the website, a finished run
/// joins the anonymous statistics unless the person withdraws it, and leaves
/// the device otherwise only when they share it.
@Reducer
struct CompassFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient
  @Dependency(\.date.now) private var now
  @Dependency(\.uuid) private var uuid

  static let maxStoredRuns = 50

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    enum Phase: Equatable {
      case intro
      case quiz
      case result(CompassRun)
      /// A run someone shared (`/compass/s/<id>`): shown, never stored.
      case shared(SharedCompassRun)
      /// A run kept on the account and not on this device: shown only.
      case account(CompassAccountRun)
    }

    var phase: Phase = .intro
    var version: QuizVersion = .standard
    var answers: AnswerMap = [:]
    var index = 0
    /// Spectra and figures from the server; the bundled spectra until then.
    var spectra: [CompassData.Spectrum] = CompassEngine.shared.data.spectra
    var figures: [CompassData.Figure] = []
    var sharedID: String?
    var loadingShared = false
    var statsBusy = false
    var shareBusy = false
    var shareURL: URL?
    /// The results kept on the signed-in account, newest first.
    var accountRuns: [CompassAccountRun] = []
    var accountBusy = false
    var message: String?
    @Presents var alert: AlertState<Action.Alert>?

    @Shared(.compassProgress) var progress
    @Shared(.compassRuns) var runs
    @Shared(.compassPendingWithdrawals) var pendingWithdrawals
    @Shared(.account) var account

    init(sharedID: String? = nil) {
      self.sharedID = sharedID
    }

    struct Item: Equatable {
      let key: String
      let text: String
      let label: String
    }

    /// The version's statements in the web's order: every axis, then alignment.
    var items: [Item] {
      let engine = CompassEngine.shared
      var list: [Item] = []
      for axis in engine.data.axes {
        for (question, index) in engine.activeQuestions(axis.id, version) {
          list.append(Item(key: CompassEngine.axisKey(axis.id, index), text: question.text, label: axis.name))
        }
      }
      for (question, index) in engine.activeAlignQuestions(version) {
        list.append(Item(key: CompassEngine.alignKey(index), text: question.text, label: "التحالف الخارجي"))
      }
      return list
    }

    var currentItem: Item? {
      items.indices.contains(index) ? items[index] : nil
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case configLoaded(CompassConfig)
    case sharedLoaded(SharedCompassRun)
    case sharedFailed
    case versionSelected(QuizVersion)
    case startTapped
    case resumeTapped
    case answered(Int)
    case previousTapped
    case nextTapped
    case runSelected(CompassRun.ID)
    case deleteRunTapped(CompassRun.ID)
    case deleteAllTapped
    case accountRunsLoaded([CompassAccountRun])
    case accountRunSelected(CompassAccountRun.ID)
    case deleteAccountRunTapped(CompassAccountRun.ID)
    case accountRunDeleted(CompassAccountRun.ID)
    case saveToAccountTapped
    case savedToAccount(runID: CompassRun.ID, accountID: Int, owner: Int)
    case removeFromAccountTapped
    case accountFailed(AccountError)
    case backToIntroTapped
    case statsToggled(Bool)
    case statsShared(runID: CompassRun.ID, token: String)
    case statsWithdrawn(runID: CompassRun.ID)
    case withdrawalConfirmed(token: String)
    case statsFailed(String)
    case shareTapped
    case shareCreated(URL)
    case shareFailed(String)
    case shareDismissed
    case alert(PresentationAction<Alert>)

    enum Alert: Equatable {
      case confirmDeleteAll
      case confirmDeleteRun(CompassRun.ID)
      case confirmDeleteAccountRun(CompassAccountRun.ID)
    }
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        // Another account's results never outlive its sign-out.
        if state.account == nil {
          state.accountRuns = []
        }
        var effects: [Effect<Action>] = [
          .run { [apiClient] send in
            try await send(.configLoaded(apiClient.compassConfig()))
          } catch: { _, _ in
            // Keep the bundled spectra; the quiz works offline.
          },
          retryWithdrawals(state),
          loadAccountRuns(state)
        ]
        if let id = state.sharedID, case .intro = state.phase {
          state.loadingShared = true
          effects.append(.run { [apiClient] send in
            try await send(.sharedLoaded(apiClient.compassShare(id)))
          } catch: { _, send in
            await send(.sharedFailed)
          })
        }
        return .merge(effects)

      case .configLoaded(let config):
        let spectra = config.personas.map(Self.spectrum)
        if !spectra.isEmpty {
          state.spectra = spectra
        }
        state.figures = config.figures.map {
          CompassData.Figure(name: $0.name, category: $0.category, align: $0.align, positions: $0.positions.additionalProperties)
        }
        return .none

      case .sharedLoaded(let run):
        state.loadingShared = false
        state.phase = .shared(run)
        return .none

      case .sharedFailed:
        state.loadingShared = false
        // Tried once: the screen does not ask again each time it reappears.
        state.sharedID = nil
        state.message = "تعذّر فتح النتيجة المشتركة."
        return .none

      case .versionSelected(let version):
        state.version = version
        return .none

      case .startTapped:
        state.answers = [:]
        state.index = 0
        state.phase = .quiz
        state.$progress.withLock { $0 = CompassProgress(version: state.version, answers: [:], index: 0) }
        return .none

      case .resumeTapped:
        guard let progress = state.progress else { return .none }
        state.version = progress.version
        state.answers = progress.answers
        state.index = min(progress.index, max(0, state.items.count - 1))
        state.phase = .quiz
        return .none

      case .answered(let value):
        // As on the website, an answer only records it: "التالي" moves on, so
        // a double tap cannot answer the next statement unseen, and a slip on
        // the last one can still change.
        guard case .quiz = state.phase, let item = state.currentItem else { return .none }
        state.answers[item.key] = value
        saveProgress(state)
        return .none

      case .nextTapped:
        // No skipping a statement without an answer, and no second run from a
        // late tap once the result shows.
        guard case .quiz = state.phase, let item = state.currentItem, state.answers[item.key] != nil else { return .none }
        return advance(&state)

      case .previousTapped:
        state.index = max(0, state.index - 1)
        saveProgress(state)
        return .none

      case .runSelected(let id):
        guard let run = state.runs.first(where: { $0.id == id }) else { return .none }
        state.shareURL = nil
        state.phase = .result(run)
        return .none

      case .deleteRunTapped(let id):
        state.alert = AlertState {
          TextState("حذف هذه النتيجة؟")
        } actions: {
          ButtonState(role: .destructive, action: .confirmDeleteRun(id)) { TextState("حذف") }
          ButtonState(role: .cancel) { TextState("إلغاء") }
        } message: {
          TextState("لا يمكن التراجع عن الحذف.")
        }
        return .none

      case .alert(.presented(.confirmDeleteRun(let id))):
        let removed = state.runs.filter { $0.id == id }
        state.$runs.withLock { $0.removeAll { $0.id == id } }
        return withdraw(tokens: removed.compactMap(\.statsToken), from: &state)

      case .deleteAllTapped:
        let message = state.account == nil
          ? "ستُحذف نتائجك المحفوظة على هذا الجهاز، ولا يمكن التراجع عن ذلك. ستُسحب أي نتيجة شاركتها في الإحصاءات المجهولة."
          : "ستُحذف نتائجك المحلية والمحفوظة في حسابك، ولا يمكن التراجع عن ذلك. ستُسحب أي نتيجة شاركتها في الإحصاءات المجهولة."
        state.alert = AlertState {
          TextState("حذف تقدّمك ونتائجك؟")
        } actions: {
          ButtonState(role: .destructive, action: .confirmDeleteAll) { TextState("حذف") }
          ButtonState(role: .cancel) { TextState("إلغاء") }
        } message: {
          TextState(message)
        }
        return .none

      case .alert(.presented(.confirmDeleteAll)):
        let removed = state.runs
        state.$runs.withLock { $0 = [] }
        state.$progress.withLock { $0 = nil }
        state.phase = .intro
        return .merge(withdraw(tokens: removed.compactMap(\.statsToken), from: &state), deleteAccountRuns(state))

      case .accountRunsLoaded, .accountRunSelected, .deleteAccountRunTapped, .accountRunDeleted,
           .saveToAccountTapped, .savedToAccount, .removeFromAccountTapped, .accountFailed,
           .alert(.presented(.confirmDeleteAccountRun)):
        return reduceAccount(&state, action)

      case .alert:
        return .none

      case .backToIntroTapped:
        // The shared result was shown: coming back to the screen keeps the
        // intro, and the page's link is /compass again.
        state.sharedID = nil
        state.phase = .intro
        state.shareURL = nil
        state.message = nil
        return .none

      case .statsToggled(let on):
        guard case .result(let run) = state.phase else { return .none }
        if on {
          return shareStats(run, &state)
        }
        guard let token = run.statsToken else { return .none }
        state.statsBusy = true
        state.message = nil
        return .run { [apiClient] send in
          try await apiClient.removeCompassStats(token)
          await send(.statsWithdrawn(runID: run.id))
        } catch: { _, send in
          await send(.statsFailed("تعذّر سحب مشاركتك من الإحصاءات."))
        }

      case .statsShared(let id, let token):
        state.statsBusy = false
        // The run was deleted while the submission was in flight: withdraw it.
        guard state.runs.contains(where: { $0.id == id }) else {
          return withdraw(tokens: [token], from: &state)
        }
        update(&state, run: id) { $0.statsToken = token }
        return .none

      case .withdrawalConfirmed(let token):
        state.$pendingWithdrawals.withLock { $0.removeAll { $0 == token } }
        return .none

      case .statsWithdrawn(let id):
        state.statsBusy = false
        update(&state, run: id) { $0.statsToken = nil }
        return .none

      case .statsFailed(let message):
        state.statsBusy = false
        state.message = message
        return .none

      case .shareTapped:
        let run: (QuizVersion, AnswerMap)? = switch state.phase {
        case .result(let run): (run.version, run.answers)
        case .shared(let run): (run.version, run.answers)
        case .account(let run): (run.version, run.answers)
        default: nil
        }
        guard let (version, answers) = run else { return .none }
        state.shareBusy = true
        state.message = nil
        return .run { [apiClient] send in
          let id = try await apiClient.shareCompass(version, answers)
          await send(.shareCreated(Site.url("/compass/s/\(id)")!))
        } catch: { error, send in
          await send(.shareFailed((error as? ServerMessageError)?.message ?? "تعذّر إنشاء رابط المشاركة."))
        }

      case .shareCreated(let url):
        state.shareBusy = false
        state.shareURL = url
        return .none

      case .shareFailed(let message):
        state.shareBusy = false
        state.message = message
        return .none

      case .shareDismissed:
        state.shareURL = nil
        return .none
      }
    }
    .ifLet(\.$alert, action: \.alert)
  }

  // MARK: - Helpers

  /// Next statement, or the result after the last one.
  private func advance(_ state: inout State) -> Effect<Action> {
    if state.index < state.items.count - 1 {
      state.index += 1
      saveProgress(state)
      return .none
    }
    let run = CompassRun(id: uuid(), version: state.version, answers: state.answers, createdAt: now)
    var trimmed: [CompassRun] = []
    state.$runs.withLock { runs in
      runs.insert(run, at: 0)
      trimmed = Array(runs.dropFirst(Self.maxStoredRuns))
      runs = Array(runs.prefix(Self.maxStoredRuns))
    }
    state.$progress.withLock { $0 = nil }
    state.shareURL = nil
    state.phase = .result(run)
    // A run that falls off the history leaves the statistics with it. The new
    // one joins them by default, as on the website: its result screen can
    // withdraw it.
    return .merge(withdraw(tokens: trimmed.compactMap(\.statsToken), from: &state), shareStats(run, &state))
  }

  /// Sends a run to the anonymous statistics. The answer is the token that
  /// withdraws it. Leaving the screen cancels this effect, but the server
  /// keeps the run all the same, so the request runs in a task of its own
  /// and the token goes straight into the shared runs. A run deleted
  /// meanwhile leaves its token to be withdrawn on the next visit.
  private func shareStats(_ run: CompassRun, _ state: inout State) -> Effect<Action> {
    state.statsBusy = true
    state.message = nil
    let submission = Self.submission(for: run, spectra: state.spectra, figures: state.figures)
    return .run { [apiClient, runs = state.$runs, pending = state.$pendingWithdrawals] send in
      let token = try await Task { try await apiClient.submitCompassStats(submission) }.value
      let kept = runs.withLock { runs in
        guard let index = runs.firstIndex(where: { $0.id == run.id }) else { return false }
        runs[index].statsToken = token
        return true
      }
      if !kept {
        pending.withLock { pending in
          if !pending.contains(token) {
            pending.append(token)
          }
        }
      }
      await send(.statsShared(runID: run.id, token: token))
    } catch: { error, send in
      await send(.statsFailed((error as? ServerMessageError)?.message ?? "تعذّر إرسال نتيجتك إلى الإحصاءات المجهولة."))
    }
  }

  private func saveProgress(_ state: State) {
    state.$progress.withLock {
      $0 = CompassProgress(version: state.version, answers: state.answers, index: state.index)
    }
  }

  func update(_ state: inout State, run id: CompassRun.ID, _ change: (inout CompassRun) -> Void) {
    state.$runs.withLock { runs in
      if let index = runs.firstIndex(where: { $0.id == id }) {
        change(&runs[index])
      }
    }
    if case .result(let run) = state.phase, run.id == id, let updated = state.runs.first(where: { $0.id == id }) {
      state.phase = .result(updated)
    }
  }

  /// Deleting a run also takes it out of the anonymous statistics. Its token
  /// is kept until the server confirms, and retried on the next visit.
  private func withdraw(tokens: [String], from state: inout State) -> Effect<Action> {
    guard !tokens.isEmpty else { return .none }
    state.$pendingWithdrawals.withLock { pending in
      pending += tokens.filter { !pending.contains($0) }
    }
    return remove(tokens)
  }

  private func retryWithdrawals(_ state: State) -> Effect<Action> {
    remove(state.pendingWithdrawals)
  }

  /// Removal is idempotent on the server, so retrying a token is safe.
  private func remove(_ tokens: [String]) -> Effect<Action> {
    guard !tokens.isEmpty else { return .none }
    return .run { [apiClient] send in
      for token in tokens {
        guard await (try? apiClient.removeCompassStats(token)) != nil else { continue }
        await send(.withdrawalConfirmed(token: token))
      }
    }
  }
}
