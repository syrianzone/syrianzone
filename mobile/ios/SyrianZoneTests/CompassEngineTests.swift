@testable import SyrianZone
import Foundation
import Testing

/// The scoring must give the website's numbers for the same answers. The
/// golden cases are the output of the website's engine
/// (`resources/js/Domain/compass/engine.ts`, run with Bun on 2026-12-02) for
/// the answers each `Fill` describes. The other tests port the website's
/// `engine.test.ts`.
struct CompassEngineTests {
  enum Fill: Sendable {
    /// The n-th statement of the version (axes, then alignment) gets ((n * 7) mod 5) - 2.
    case pattern
    /// The first nine statements of the version, each +2.
    case firstNine
    /// The website test's `fillForFigure`, and +2 on `align#0` when asked.
    case figure(Int, firstAlign: Bool)
  }

  struct Golden: Sendable, CustomTestStringConvertible {
    let name: String
    let version: QuizVersion
    let fill: Fill
    let axes: [String: Double?]
    let align: [String: Double]
    let consistency: Double
    let spectrum: String
    let spectrumScore: Double
    let topFigure: String
    let topScore: Double
    let strong: Bool

    var testDescription: String {
      name
    }
  }

  static let golden: [Golden] = [
    Golden(
      name: "pattern-short",
      version: .short,
      fill: .pattern,
      axes: ["auth_lib": 0.07142857142857142, "rel_sec": -0.23529411764705882, "soc_cap": -0.6, "nat_glob": -0.4375, "mil_pac": -0.36666666666666664, "ret_rec": -0.2, "central_federal": 0.03125, "identity_civic": -0.027777777777777776, "ris_communal": -0.4375, "women_rights": 0.0, "sect_memory": 0.0],
      align: ["west": -3.0, "gulf": 1.5, "turkish": 0.0, "east": 0.0, "neutral": 0.0],
      consistency: 0.3333333333333333,
      spectrum: "sovereign_national",
      spectrumScore: 0.15113878699013858,
      topFigure: "عز الدين القسام",
      topScore: 0.19309229926993726,
      strong: false
    ),
    Golden(
      name: "pattern-standard",
      version: .standard,
      fill: .pattern,
      axes: ["auth_lib": 0.2916666666666667, "rel_sec": 0.03333333333333333, "soc_cap": -0.2222222222222222, "nat_glob": -0.19230769230769232, "mil_pac": -0.46, "ret_rec": -0.12, "central_federal": 0.03571428571428571, "identity_civic": 0.07575757575757576, "ris_communal": -0.07142857142857142, "women_rights": -0.17857142857142858, "sect_memory": -0.1724137931034483],
      align: ["west": -3.0, "gulf": 1.5, "turkish": -1.5, "east": 3.0, "neutral": 0.0],
      consistency: 0.28787878787878785,
      spectrum: "sovereign_national",
      spectrumScore: 0.22737103073722523,
      topFigure: "إبراهيم الهفل",
      topScore: 0.3061657652695806,
      strong: false
    ),
    Golden(
      name: "pattern-full",
      version: .full,
      fill: .pattern,
      axes: ["auth_lib": -0.10869565217391304, "rel_sec": -0.08653846153846154, "soc_cap": 0.32222222222222224, "nat_glob": 0.13636363636363635, "mil_pac": -0.12790697674418605, "ret_rec": -0.10465116279069768, "central_federal": -0.13392857142857142, "identity_civic": -0.031746031746031744, "ris_communal": -0.14583333333333334, "women_rights": -0.05, "sect_memory": -0.00980392156862745],
      align: ["west": -2.0, "gulf": 0.5, "turkish": -3.5, "east": 3.5, "neutral": -0.5],
      consistency: 0.1812799979993656,
      spectrum: "tech_reform",
      spectrumScore: 0.38101320627357044,
      topFigure: "إبراهيم الهفل",
      topScore: 0.4542960124942282,
      strong: false
    ),
    Golden(
      name: "partial-standard",
      version: .standard,
      fill: .firstNine,
      axes: ["auth_lib": 0.6190476190476191, "rel_sec": nil, "soc_cap": nil, "nat_glob": nil, "mil_pac": nil, "ret_rec": nil, "central_federal": nil, "identity_civic": nil, "ris_communal": nil, "women_rights": nil, "sect_memory": nil],
      align: ["west": 0.0, "gulf": 0.0, "turkish": 0.0, "east": 0.0, "neutral": 0.0],
      consistency: 0.5555555555555556,
      spectrum: "sovereign_national",
      spectrumScore: 0.4330297301873027,
      topFigure: "هيثم المالح",
      topScore: 0.3878149036514236,
      strong: false
    ),
    Golden(
      name: "figure5-standard-align0",
      version: .standard,
      fill: .figure(5, firstAlign: true),
      axes: ["auth_lib": -0.9583333333333334, "rel_sec": 0.7333333333333333, "soc_cap": 0.35185185185185186, "nat_glob": -0.11538461538461539, "mil_pac": -0.84, "ret_rec": -0.42, "central_federal": -0.8571428571428571, "identity_civic": 0.3787878787878788, "ris_communal": -0.4642857142857143, "women_rights": 0.5357142857142857, "sect_memory": -0.2413793103448276],
      align: ["west": 0.0, "gulf": 0.0, "turkish": 0.0, "east": 0.0, "neutral": 0.0],
      consistency: 0.8795454545454546,
      spectrum: "tech_reform",
      spectrumScore: 0.04882768295719184,
      topFigure: "حسني الزعيم",
      topScore: 0.9497319661430157,
      strong: true
    ),
    Golden(
      name: "figure0-full",
      version: .full,
      fill: .figure(0, firstAlign: false),
      axes: ["auth_lib": 0.6956521739130435, "rel_sec": 0.8461538461538461, "soc_cap": 0.15555555555555556, "nat_glob": -0.1590909090909091, "mil_pac": 0.5465116279069767, "ret_rec": 0.0, "central_federal": -0.19642857142857142, "identity_civic": 0.8571428571428571, "ris_communal": 0.0, "women_rights": 0.25, "sect_memory": 0.6568627450980392],
      align: ["west": 0.0, "gulf": 0.0, "turkish": 0.0, "east": 0.0, "neutral": 0.0],
      consistency: 0.9421768707482993,
      spectrum: "sovereign_national",
      spectrumScore: 0.3390317039694775,
      topFigure: "فارس الخوري",
      topScore: 0.8645781782506865,
      strong: true
    )
  ]

  @Test(arguments: golden)
  func scoresMatchTheWebsite(_ golden: Golden) throws {
    let engine = CompassEngine.shared
    let answers = Self.answers(golden.fill, golden.version)
    let scores = engine.scores(answers, golden.version)
    #expect(Set(scores.axes.keys) == Set(golden.axes.keys))
    for (axis, expected) in golden.axes {
      let actual = try #require(scores.axes[axis])
      if let expected {
        let value = try #require(actual, "\(axis)")
        #expect(abs(value - expected) < 1e-9, "\(axis)")
      } else {
        #expect(actual == nil, "\(axis)")
      }
    }
    for (bloc, expected) in golden.align {
      #expect(abs((scores.align[bloc] ?? .nan) - expected) < 1e-9, "\(bloc)")
    }
    #expect(abs(engine.consistency(answers, golden.version) - golden.consistency) < 1e-9)

    let spectrum = engine.matchSpectrum(scores, spectra: engine.data.spectra)
    #expect(spectrum.spectrum?.id == golden.spectrum)
    #expect(abs(spectrum.score - golden.spectrumScore) < 1e-9)

    let figures = engine.matchFigures(scores, figures: engine.data.figures)
    let top = try #require(figures.matches.first)
    #expect(top.figure.name == golden.topFigure)
    #expect(abs(top.score - golden.topScore) < 1e-9)
    #expect(figures.hasStrongMatch == golden.strong)
  }

  @Test
  func axesAndVersionTotals() {
    let engine = CompassEngine.shared
    #expect(engine.axisIDs.count == 11)
    #expect(engine.total(.short) == 59)
    #expect(engine.total(.standard) == 118)
    #expect(engine.total(.full) == 251)
    #expect(engine.activeAlignQuestions(.standard).count == 8)
  }

  @Test
  func everyAxisIsBalancedWithinFour() {
    for (axis, questions) in CompassEngine.shared.data.questions {
      let agree = questions.count { $0.effect == 1 }
      let disagree = questions.count { $0.effect == -1 }
      #expect(abs(agree - disagree) < 4, "\(axis)")
    }
  }

  @Test
  func everyFigureMatchesItselfFirstWhenFilled() {
    let engine = CompassEngine.shared
    for figure in engine.data.figures {
      let scores = engine.scores(Self.fill(figure, .full), .full)
      #expect(engine.matchFigures(scores, figures: engine.data.figures).matches.first?.figure.name == figure.name)
    }
  }

  @Test
  func randomAnswersRarelyGiveAStrongMatch() {
    let engine = CompassEngine.shared
    // The website's fixed sample: the same 200 draws every run.
    var state: UInt32 = 20_260_718
    func random() -> Double {
      state = state &* 1_664_525 &+ 1_013_904_223
      return Double(state) / 4_294_967_296
    }
    var strong = 0
    for _ in 0..<200 {
      var answers: AnswerMap = [:]
      for axis in engine.axisIDs {
        for (_, index) in engine.activeQuestions(axis, .standard) {
          answers[CompassEngine.axisKey(axis, index)] = Int((random() * 5).rounded(.down)) - 2
        }
      }
      if engine.matchFigures(engine.scores(answers, .standard), figures: engine.data.figures).hasStrongMatch {
        strong += 1
      }
    }
    #expect(Double(strong) / 200 < 0.2)
  }

  @Test
  func oneSidedAnswersAreMoreConsistentThanContradictoryOnes() throws {
    let engine = CompassEngine.shared
    let figure = try #require(engine.data.figures.first)
    let high = engine.consistency(Self.fill(figure, .standard), .standard)
    var contradictory: AnswerMap = [:]
    for (k, item) in engine.activeQuestions("auth_lib", .standard).enumerated() {
      contradictory[CompassEngine.axisKey("auth_lib", item.index)] = Int(k % 2 == 0 ? 2 * item.question.effect : -2 * item.question.effect)
    }
    #expect(high > engine.consistency(contradictory, .standard))
  }

  // MARK: - Answers

  static func answers(_ fill: Fill, _ version: QuizVersion) -> AnswerMap {
    let engine = CompassEngine.shared
    switch fill {
    case .pattern:
      return Dictionary(uniqueKeysWithValues: keys(version).enumerated().map { ($0.element, ($0.offset * 7) % 5 - 2) })
    case .firstNine:
      return Dictionary(uniqueKeysWithValues: keys(version).prefix(9).map { ($0, 2) })
    case .figure(let index, let firstAlign):
      var answers = Self.fill(engine.data.figures[index], version)
      if firstAlign {
        answers[CompassEngine.alignKey(0)] = 2
      }
      return answers
    }
  }

  /// The version's statements in the quiz's order: every axis, then alignment.
  static func keys(_ version: QuizVersion) -> [String] {
    let engine = CompassEngine.shared
    return engine.axisIDs.flatMap { axis in engine.activeQuestions(axis, version).map { CompassEngine.axisKey(axis, $0.index) } }
      + engine.activeAlignQuestions(version).map { CompassEngine.alignKey($0.index) }
  }

  /// The website test's `fillForFigure`: answers that reproduce a figure's
  /// position on each axis as closely as the answer scale allows.
  static func fill(_ figure: CompassData.Figure, _ version: QuizVersion) -> AnswerMap {
    let engine = CompassEngine.shared
    var answers: AnswerMap = [:]
    for axis in engine.axisIDs {
      let active = engine.activeQuestions(axis, version)
      guard !active.isEmpty else { continue }
      guard let target = figure.positions[axis] ?? nil else {
        for item in active {
          answers[CompassEngine.axisKey(axis, item.index)] = 0
        }
        continue
      }
      let desired = target * 2 * active.reduce(0) { $0 + $1.question.weight }
      // `Math.round` rounds a half up, toward positive infinity.
      var ideal = active.map { max(-2, min(2, Int((signum(target * $0.question.effect) * 2 * abs(target) + 0.5).rounded(.down)))) }
      func achieved() -> Double {
        zip(active, ideal).reduce(0) { $0 + Double($1.1) * $1.0.question.effect * $1.0.question.weight }
      }
      var rounds = 0
      while abs(achieved() - desired) >= 0.5, rounds < 400 {
        rounds += 1
        let up = desired - achieved() > 0
        guard let k = active.indices.first(where: { k in
          let step = Int(up ? signum(active[k].question.effect) : -signum(active[k].question.effect))
          return step != 0 && (-2...2).contains(ideal[k] + step)
        }) else { break }
        ideal[k] += Int(up ? signum(active[k].question.effect) : -signum(active[k].question.effect))
      }
      for (k, item) in active.enumerated() {
        answers[CompassEngine.axisKey(axis, item.index)] = ideal[k]
      }
    }
    return answers
  }

  static func signum(_ value: Double) -> Double {
    value > 0 ? 1 : value < 0 ? -1 : 0
  }
}
