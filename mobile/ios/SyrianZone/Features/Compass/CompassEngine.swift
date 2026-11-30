import Foundation

// A port of the web's compass engine (resources/js/Domain/compass/engine.ts).
// Scores must match the website for the same answers, so this file follows it
// line for line; change both together. It only needs Foundation, so it can be
// compiled on its own and checked against the TypeScript engine.

// MARK: - Data

/// The quiz data the web bundles, exported to `Resources/compass.json` by
/// `scripts/generate.sh` (see `scripts/export-compass-data.ts`).
struct CompassData: Decodable, Sendable {
  struct Axis: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let name: String
    let left: String
    let right: String
    let desc: String
    /// Draw the `right` pole on the physical left (the web's `AXIS_MIRRORED`).
    let mirrored: Bool
  }

  struct Question: Decodable, Equatable, Sendable {
    let text: String
    /// +1: agreeing pushes toward the axis's `right` pole; −1 toward `left`.
    let effect: Double
    /// 1 short · 2 standard · 3 full.
    let tier: Int
    let weight: Double
  }

  struct AlignQuestion: Decodable, Equatable, Sendable {
    let text: String
    let target: String
    let tier: Int
    let weight: Double
  }

  struct Figure: Decodable, Equatable, Sendable {
    let name: String
    let category: String
    let align: String
    let positions: [String: Double?]
  }

  struct Spectrum: Decodable, Equatable, Identifiable, Sendable {
    struct Range: Decodable, Equatable, Sendable {
      let min: Double
      let max: Double
    }

    let id: String
    let name: String
    let short: String
    let stances: [String]
    let factoid: String
    let center: [String: Double?]
    let icon: String
    let ranges: [String: Range]?
  }

  let axes: [Axis]
  let questions: [String: [Question]]
  let align: [AlignQuestion]
  /// The reference roster the matching space is built from (never shown).
  let figures: [Figure]
  /// Fallback spectra when the server's personas can't be loaded.
  let spectra: [Spectrum]
}

enum QuizVersion: String, Codable, CaseIterable, Identifiable, Sendable {
  case short, standard, full

  var id: String {
    rawValue
  }

  var tierMax: Int {
    switch self {
    case .short: 1
    case .standard: 2
    case .full: 3
    }
  }
}

/// Answers keyed `axis#index` or `align#index`, each −2…2.
typealias AnswerMap = [String: Int]

// MARK: - Engine

struct CompassEngine: Sendable {
  static let blocs = ["west", "gulf", "turkish", "east", "neutral"]
  static let matchThreshold = 0.5

  let data: CompassData
  var axisIDs: [String] {
    data.axes.map(\.id)
  }

  private let whitener: Whitener

  init(data: CompassData) {
    self.data = data
    whitener = Whitener(axes: data.axes.map(\.id), figures: data.figures)
  }

  static func axisKey(_ axis: String, _ index: Int) -> String {
    "\(axis)#\(index)"
  }

  static func alignKey(_ index: Int) -> String {
    "align#\(index)"
  }

  /// Questions visible in a version for one axis, with their original index (stable keys).
  func activeQuestions(_ axis: String, _ version: QuizVersion) -> [(question: CompassData.Question, index: Int)] {
    (data.questions[axis] ?? []).enumerated()
      .filter { $0.element.tier <= version.tierMax }
      .map { ($0.element, $0.offset) }
  }

  func activeAlignQuestions(_ version: QuizVersion) -> [(question: CompassData.AlignQuestion, index: Int)] {
    data.align.enumerated()
      .filter { $0.element.tier <= version.tierMax }
      .map { ($0.element, $0.offset) }
  }

  func total(_ version: QuizVersion) -> Int {
    axisIDs.reduce(0) { $0 + activeQuestions($1, version).count } + activeAlignQuestions(version).count
  }

  struct Scores: Equatable, Sendable {
    /// Per axis −1…1, or nil when no question of that axis was answered.
    var axes: [String: Double?]
    var align: [String: Double]
  }

  /// score = Σ(answer·effect·weight) / (2·Σweight), over the answered questions.
  func scores(_ answers: AnswerMap, _ version: QuizVersion) -> Scores {
    var axes: [String: Double?] = [:]
    for id in axisIDs {
      var num = 0.0
      var den = 0.0
      for (question, index) in activeQuestions(id, version) {
        guard let value = answers[Self.axisKey(id, index)] else { continue }
        num += Double(value) * question.effect * question.weight
        den += 2 * question.weight
      }
      axes[id] = den != 0 ? num / den : nil
    }
    var align = Dictionary(uniqueKeysWithValues: Self.blocs.map { ($0, 0.0) })
    for (question, index) in activeAlignQuestions(version) {
      guard let value = answers[Self.alignKey(index)] else { continue }
      align[question.target, default: 0] += Double(value) * question.weight
    }
    return Scores(axes: axes, align: align)
  }

  /// 0…1; 1 when every axis was answered toward one pole, lower when split.
  func consistency(_ answers: AnswerMap, _ version: QuizVersion) -> Double {
    var consistent = 0.0
    var total = 0.0
    for id in axisIDs {
      var pos = 0.0
      var neg = 0.0
      for (question, index) in activeQuestions(id, version) {
        guard let value = answers[Self.axisKey(id, index)] else { continue }
        let contribution = Double(value) * question.effect
        if contribution > 0 {
          pos += contribution
        } else {
          neg += -contribution
        }
      }
      let sum = pos + neg
      if sum == 0 {
        continue
      }
      consistent += abs(pos - neg) / sum
      total += 1
    }
    return total != 0 ? consistent / total : 1
  }

  struct FigureMatch: Equatable, Sendable {
    let figure: CompassData.Figure
    let score: Double
  }

  /// Figures by similarity (0…1), best first. The space stays the reference
  /// roster's whatever figures are passed, as on the web.
  func matchFigures(_ scores: Scores, figures: [CompassData.Figure]) -> (matches: [FigureMatch], hasStrongMatch: Bool) {
    let w = whitener
    guard w.axes.contains(where: { (scores.axes[$0] ?? nil) != nil }), !figures.isEmpty else { return ([], false) }
    let u = w.standardize(scores.axes)

    let blocKeys = ["west", "gulf", "turkish", "east"]
    var userBloc: String?
    var best = -Double.infinity
    for key in blocKeys where (scores.align[key] ?? 0) > best {
      best = scores.align[key] ?? 0
      userBloc = key
    }
    let alignAnswered = blocKeys.reduce(0) { $0 + max(0, scores.align[$1] ?? 0) } > 0
    let blocDistance: [String: [String: Double]] = [
      "west": ["west": 0, "gulf": 0.5, "turkish": 0.8, "east": 1],
      "gulf": ["west": 0.5, "gulf": 0, "turkish": 0.4, "east": 0.8],
      "turkish": ["west": 0.8, "gulf": 0.4, "turkish": 0, "east": 0.7],
      "east": ["west": 1, "gulf": 0.8, "turkish": 0.7, "east": 0]
    ]

    var results: [FigureMatch] = figures.map { figure in
      let x = w.standardize(figure.positions)
      var q = w.quadratic(zip(x, u).map { $0 - $1 })
      var maha = sqrt(max(0, q))
      if alignAnswered, let userBloc {
        let figureBlocs = figure.align.split(separator: "/").map { $0.trimmingCharacters(in: .whitespaces) }
        var minD = 1.0
        for key in blocKeys where figureBlocs.contains(key) {
          minD = min(minD, blocDistance[userBloc]?[key] ?? 1)
        }
        let dA = minD * 1.4
        q += 1.2 * dA * dA
        maha = sqrt(q)
      }
      let sim = pow(max(0, 1 - maha / w.scale), 1.05)
      return FigureMatch(figure: figure, score: sim)
    }
    results.sort { $0.score > $1.score }
    return (results, (results.first?.score ?? 0) >= Self.matchThreshold)
  }

  /// The closest spectrum. A spectrum with per-axis `ranges` only qualifies
  /// when every answered axis falls inside them; if none qualifies, all compete.
  func matchSpectrum(_ scores: Scores, spectra: [CompassData.Spectrum]) -> (spectrum: CompassData.Spectrum?, score: Double) {
    let w = whitener
    guard w.axes.contains(where: { (scores.axes[$0] ?? nil) != nil }), !spectra.isEmpty else { return (nil, 0) }
    let u = w.standardize(scores.axes)

    func qualifies(_ spectrum: CompassData.Spectrum) -> Bool {
      guard let ranges = spectrum.ranges else { return true }
      for id in w.axes {
        guard let range = ranges[id], let value = scores.axes[id] ?? nil else { continue }
        if value < range.min || value > range.max {
          return false
        }
      }
      return true
    }

    let pool = spectra.filter(qualifies)
    let candidates = pool.isEmpty ? spectra : pool
    var best: (spectrum: CompassData.Spectrum?, score: Double) = (candidates.first, -1)
    for spectrum in candidates {
      let x = w.standardize(spectrum.center)
      let q = w.quadratic(zip(x, u).map { $0 - $1 })
      let sim = max(0, pow(max(0, 1 - sqrt(max(0, q)) / w.scale), 1.05))
      if sim > best.score {
        best = (spectrum, sim)
      }
    }
    return best
  }
}

// MARK: - Whitening

/// Mahalanobis space built from the reference figures, so correlated axes
/// don't count the same belief several times.
private struct Whitener: Sendable {
  let axes: [String]
  let mean: [String: Double]
  let sd: [String: Double]
  let inverse: [[Double]]
  let scale: Double

  init(axes: [String], figures: [CompassData.Figure]) {
    self.axes = axes
    var mean: [String: Double] = [:]
    var sd: [String: Double] = [:]
    for axis in axes {
      let values = figures.compactMap { $0.positions[axis] ?? nil }
      let m = values.isEmpty ? 0 : values.reduce(0, +) / Double(values.count)
      mean[axis] = m
      let variance = values.isEmpty ? .nan : values.reduce(0) { $0 + ($1 - m) * ($1 - m) } / Double(values.count)
      let deviation = variance.squareRoot()
      sd[axis] = (deviation.isNaN || deviation == 0) ? 1 : deviation
    }
    self.mean = mean
    self.sd = sd

    let d = axes.count
    let n = figures.count
    let m = figures.map { figure in
      axes.map { axis in
        guard let value = figure.positions[axis] ?? nil else { return 0.0 }
        return (value - mean[axis]!) / sd[axis]!
      }
    }
    var covariance = Array(repeating: Array(repeating: 0.0, count: d), count: d)
    for i in 0..<d {
      for j in 0..<d {
        var s = 0.0
        for k in 0..<n {
          s += m[k][i] * m[k][j]
        }
        covariance[i][j] = s / Double(n)
      }
    }
    let inverse = Self.invert(covariance, ridge: 0.15)
    self.inverse = inverse

    func quadratic(_ diff: [Double]) -> Double {
      var q = 0.0
      for a in 0..<d {
        var r = 0.0
        for b in 0..<d {
          r += inverse[a][b] * diff[b]
        }
        q += diff[a] * r
      }
      return q
    }
    var sum = 0.0
    var pairs = 0.0
    for i in 0..<n {
      for j in (i + 1)..<max(i + 1, n) {
        sum += sqrt(max(0, quadratic(zip(m[i], m[j]).map { $0 - $1 })))
        pairs += 1
      }
    }
    let averagePair = pairs != 0 ? sum / pairs : 3.7
    // Calibrated on the web so a coherent match reads ~65–75% and a random
    // answer set stays under the 50% threshold.
    scale = averagePair / 1.05
  }

  /// Standardised position on each axis; a missing value counts as 0.
  func standardize(_ values: [String: Double?]) -> [Double] {
    axes.map { axis in
      guard let value = values[axis] ?? nil else { return 0 }
      return (value - mean[axis]!) / sd[axis]!
    }
  }

  func quadratic(_ diff: [Double]) -> Double {
    var q = 0.0
    for a in 0..<axes.count {
      var r = 0.0
      for b in 0..<axes.count {
        r += inverse[a][b] * diff[b]
      }
      q += diff[a] * r
    }
    return q
  }

  /// Gauss–Jordan inverse with partial pivoting and a ridge on the diagonal.
  static func invert(_ c: [[Double]], ridge: Double) -> [[Double]] {
    let n = c.count
    var a = c.enumerated().map { i, row in row.enumerated().map { j, v in v + (i == j ? ridge : 0) } }
    var inv = (0..<n).map { i in (0..<n).map { j in i == j ? 1.0 : 0.0 } }
    for col in 0..<n {
      var pivotValue = abs(a[col][col])
      var pivot = col
      for row in (col + 1)..<max(col + 1, n) where abs(a[row][col]) > pivotValue {
        pivotValue = abs(a[row][col])
        pivot = row
      }
      if pivot != col {
        a.swapAt(col, pivot)
        inv.swapAt(col, pivot)
      }
      let pv = a[col][col] != 0 ? a[col][col] : 1e-9
      for j in 0..<n {
        a[col][j] /= pv
        inv[col][j] /= pv
      }
      for row in 0..<n where row != col {
        let f = a[row][col]
        for j in 0..<n {
          a[row][j] -= f * a[col][j]
          inv[row][j] -= f * inv[col][j]
        }
      }
    }
    return inv
  }
}
