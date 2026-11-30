import ComposableArchitecture
import SwiftUI

// MARK: - Storage

/// An unfinished quiz, so leaving the app mid-way loses nothing.
struct CompassProgress: Codable, Equatable, Sendable {
  var version: QuizVersion
  var answers: AnswerMap
  var index: Int
}

/// A finished run, kept on this device (the web keeps the latest 50 too).
struct CompassRun: Codable, Equatable, Identifiable, Sendable {
  var id: UUID
  var version: QuizVersion
  var answers: AnswerMap
  var createdAt: Date
  /// Set while the run is shared anonymously; withdraws it from the statistics.
  var statsToken: String?
}

extension SharedKey where Self == FileStorageKey<CompassProgress?>.Default {
  static var compassProgress: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "compass-progress.json")), default: nil]
  }
}

extension SharedKey where Self == FileStorageKey<[CompassRun]>.Default {
  static var compassRuns: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "compass-runs.json")), default: []]
  }
}

extension SharedKey where Self == FileStorageKey<[String]>.Default {
  /// Statistics tokens of deleted runs the server hasn't confirmed removing
  /// yet. A token is the only way to take an anonymous run out of the
  /// statistics, so it stays here until the removal succeeds (offline, a
  /// failed request, a run trimmed from the history, a late submission).
  static var compassPendingWithdrawals: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "compass-pending-withdrawals.json")), default: []]
  }
}

extension CompassEngine {
  /// The engine over the quiz data shipped in the app (`Resources/compass.json`).
  static let shared: CompassEngine = {
    guard
      let url = Bundle.main.url(forResource: "compass", withExtension: "json"),
      let data = try? Data(contentsOf: url),
      let decoded = try? JSONDecoder().decode(CompassData.self, from: data)
    else {
      fatalError("Resources/compass.json is missing or unreadable; run scripts/generate.sh.")
    }
    return CompassEngine(data: decoded)
  }()
}

// MARK: - Feature

/// بوصلة سوريا — a political-orientation quiz across eleven axes (the web's
/// /compass). Scoring runs on the device with the web's engine, so the same
/// answers give the same result in both. Nothing leaves the device unless the
/// person shares the result or opts in to the anonymous statistics.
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
    var message: String?
    @Presents var alert: AlertState<Action.Alert>?

    @Shared(.compassProgress) var progress
    @Shared(.compassRuns) var runs
    @Shared(.compassPendingWithdrawals) var pendingWithdrawals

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
    case deleteRuns(IndexSet)
    case deleteAllTapped
    case backToIntroTapped
    case statsToggled(Bool)
    case statsShared(runID: CompassRun.ID, token: String)
    case statsWithdrawn(runID: CompassRun.ID)
    case withdrawalConfirmed(token: String)
    case statsFailed(String)
    case shareTapped
    case shareCreated(URL)
    case shareFailed
    case shareDismissed
    case alert(PresentationAction<Alert>)

    enum Alert: Equatable {
      case confirmDeleteAll
    }
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        var effects: [Effect<Action>] = [
          .run { [apiClient] send in
            try await send(.configLoaded(apiClient.compassConfig()))
          } catch: { _, _ in
            // Keep the bundled spectra; the quiz works offline.
          },
          retryWithdrawals(state)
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
        guard let item = state.currentItem else { return .none }
        state.answers[item.key] = value
        return advance(&state)

      case .nextTapped:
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

      case .deleteRuns(let offsets):
        let removed = offsets.map { state.runs[$0] }
        state.$runs.withLock { $0.remove(atOffsets: offsets) }
        return withdraw(tokens: removed.compactMap(\.statsToken), from: &state)

      case .deleteAllTapped:
        state.alert = AlertState {
          TextState("حذف تقدّمك ونتائجك؟")
        } actions: {
          ButtonState(role: .destructive, action: .confirmDeleteAll) { TextState("حذف") }
          ButtonState(role: .cancel) { TextState("إلغاء") }
        } message: {
          TextState("ستُحذف نتائجك المحفوظة على هذا الجهاز، ولا يمكن التراجع عن ذلك. ستُسحب أي نتيجة شاركتها في الإحصاءات المجهولة.")
        }
        return .none

      case .alert(.presented(.confirmDeleteAll)):
        let removed = state.runs
        state.$runs.withLock { $0 = [] }
        state.$progress.withLock { $0 = nil }
        state.phase = .intro
        return withdraw(tokens: removed.compactMap(\.statsToken), from: &state)

      case .alert:
        return .none

      case .backToIntroTapped:
        state.phase = .intro
        state.shareURL = nil
        state.message = nil
        return .none

      case .statsToggled(let on):
        guard case .result(let run) = state.phase else { return .none }
        state.statsBusy = true
        state.message = nil
        if on {
          let submission = Self.submission(for: run, spectra: state.spectra, figures: state.figures)
          return .run { [apiClient] send in
            let token = try await apiClient.submitCompassStats(submission)
            await send(.statsShared(runID: run.id, token: token))
          } catch: { _, send in
            await send(.statsFailed("تعذّر إرسال نتيجتك إلى الإحصاءات المجهولة."))
          }
        }
        guard let token = run.statsToken else {
          state.statsBusy = false
          return .none
        }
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
        default: nil
        }
        guard let (version, answers) = run else { return .none }
        state.shareBusy = true
        state.message = nil
        return .run { [apiClient] send in
          let id = try await apiClient.shareCompass(version, answers)
          await send(.shareCreated(Site.url("/compass/s/\(id)")!))
        } catch: { _, send in
          await send(.shareFailed)
        }

      case .shareCreated(let url):
        state.shareBusy = false
        state.shareURL = url
        return .none

      case .shareFailed:
        state.shareBusy = false
        state.message = "تعذّر إنشاء رابط المشاركة."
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
    // A run that falls off the history leaves the statistics with it.
    return withdraw(tokens: trimmed.compactMap(\.statsToken), from: &state)
  }

  private func saveProgress(_ state: State) {
    state.$progress.withLock {
      $0 = CompassProgress(version: state.version, answers: state.answers, index: state.index)
    }
  }

  private func update(_ state: inout State, run id: CompassRun.ID, _ change: (inout CompassRun) -> Void) {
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

  static func spectrum(_ persona: CompassConfig.PersonasPayloadPayload) -> CompassData.Spectrum {
    let ranges = persona.ranges.additionalProperties.mapValues { CompassData.Spectrum.Range(min: $0.min, max: $0.max) }
    return CompassData.Spectrum(
      id: persona.id,
      name: persona.name,
      short: persona.short,
      stances: persona.stances,
      factoid: persona.factoid,
      center: persona.center.additionalProperties,
      icon: persona.icon,
      ranges: ranges.isEmpty ? nil : ranges
    )
  }

  /// What the statistics receive: the same fields the web sends.
  static func submission(for run: CompassRun, spectra: [CompassData.Spectrum], figures: [CompassData.Figure]) -> CompassRunSubmission {
    let outcome = CompassOutcome(version: run.version, answers: run.answers, spectra: spectra, figures: figures)
    return CompassRunSubmission(
      version: run.version,
      answers: run.answers,
      scores: outcome.scores.axes,
      align: outcome.scores.align,
      topFigure: outcome.topFigure?.figure.name,
      topScore: outcome.topFigure?.score,
      spectrum: outcome.spectrum?.id,
      consistency: outcome.consistency,
      answered: run.answers.count
    )
  }
}

/// Everything the result screen shows, computed from a run's answers.
struct CompassOutcome: Equatable {
  let scores: CompassEngine.Scores
  let consistency: Double
  let spectrum: CompassData.Spectrum?
  let topFigure: CompassEngine.FigureMatch?
  let hasStrongMatch: Bool
  let answered: Int
  let total: Int

  init(version: QuizVersion, answers: AnswerMap, spectra: [CompassData.Spectrum], figures: [CompassData.Figure]) {
    let engine = CompassEngine.shared
    scores = engine.scores(answers, version)
    consistency = engine.consistency(answers, version)
    spectrum = engine.matchSpectrum(scores, spectra: spectra).spectrum
    let match = engine.matchFigures(scores, figures: figures)
    topFigure = match.matches.first
    hasStrongMatch = match.hasStrongMatch
    answered = answers.count
    total = engine.total(version)
  }

  /// The axis with the strongest lean, for the summary.
  var strongestAxis: (axis: CompassData.Axis, value: Double)? {
    CompassEngine.shared.data.axes
      .compactMap { axis in (scores.axes[axis.id] ?? nil).map { (axis, $0) } }
      .max { abs($0.1) < abs($1.1) }
  }
}
