import ComposableArchitecture
import Foundation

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
  /// The run's id on the account once it is saved there.
  var accountID: Int?
  /// The account that holds `accountID`. Another account on this device has
  /// not saved the run.
  var accountOwner: Int?

  func isSaved(on account: AccountUser?) -> Bool {
    accountID != nil && account != nil && accountOwner == account?.id
  }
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

extension CompassFeature {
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
  let answered: Int
  let total: Int

  init(version: QuizVersion, answers: AnswerMap, spectra: [CompassData.Spectrum], figures: [CompassData.Figure]) {
    let engine = CompassEngine.shared
    scores = engine.scores(answers, version)
    consistency = engine.consistency(answers, version)
    spectrum = engine.matchSpectrum(scores, spectra: spectra).spectrum
    topFigure = engine.matchFigures(scores, figures: figures).matches.first
    answered = answers.count
    total = engine.total(version)
  }

  /// The axis with the strongest lean, for the summary.
  var strongestAxis: (axis: CompassData.Axis, value: Double)? {
    let engine = CompassEngine.shared
    guard
      let first = CompassMath.leaningAxes(scores.axes, order: engine.axisIDs).first,
      let axis = engine.data.axes.first(where: { $0.id == first.id }) else { return nil }
    return (axis, first.value)
  }
}
