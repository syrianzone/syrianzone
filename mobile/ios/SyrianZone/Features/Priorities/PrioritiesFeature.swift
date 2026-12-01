import ComposableArchitecture
import SwiftUI

/// أولويات سوريا — spread a budget of 100 points over the six files of
/// reconstruction, pick up to five sub-files that matter most, and see the
/// persona the plan earns, how it compares with reference profiles, and how
/// tangled its dependencies are (the web's /priorities).
///
/// Nothing is submitted: the plan stays on the device and is shared as the
/// website's own `?state=` link, which opens the same plan on the web.
@Reducer
struct PrioritiesFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    /// The content: bundled, refreshed weekly from `/v1/priorities`.
    var data: Priorities = .bundled
    @Shared(.prioritiesPlan) var plan
    var tab: Tab = .plan
    var comparisonID = "average"
    var expandedTopic: String?
    /// A plan opened from a shared link replaces the person's own only when
    /// they choose to; until then it's shown in its place.
    var sharedPlan: PrioritiesPlan?
    /// Bumped when the budget or the sub-file limit stops a change, for the
    /// haptic and the shake.
    var limitHits = 0
    var notice: String?

    init(sharedState: String? = nil) {
      if let sharedState, let plan = PrioritiesPlan(shareState: sharedState, data: data) {
        sharedPlan = plan
        tab = .result
      }
    }

    /// What's on screen: the shared plan while one is open, else the person's.
    var current: PrioritiesPlan {
      sharedPlan ?? plan
    }

    var spent: Int {
      current.total
    }

    var remaining: Int {
      data.budget - spent
    }

    var isComplete: Bool {
      remaining == 0
    }

    var comparison: Priorities.ComparisonsPayloadPayload? {
      data.comparisons.first { $0.id == comparisonID } ?? data.comparisons.first
    }
  }

  enum Tab: Hashable, Sendable {
    case plan
    case result
  }

  static let cacheKey = "priorities"

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case loaded(Priorities)
    case setPoints(topic: String, points: Int)
    case step(topic: String, by: Int)
    case subFileTapped(String)
    case topicTapped(String)
    case resetTapped
    case keepSharedPlanTapped
    case closeSharedPlanTapped
    case dismissNotice
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding:
        return .none

      case .task:
        return .cached(Self.cacheKey, policy: .weekly, fetch: apiClient.priorities) { .loaded($0) } failed: { .dismissNotice }

      case .loaded(let data):
        // An answer the app can't use (an older server) keeps the bundled copy.
        guard !data.topics.isEmpty, data.budget > 0 else { return .none }
        state.data = data
        return .none

      case .setPoints(let topic, let points):
        guard state.sharedPlan == nil else { return .none }
        let others = state.plan.total - state.plan.points(topic)
        let allowed = max(0, min(points, state.data.budget - others))
        if allowed < points {
          state.limitHits += 1
        }
        state.$plan.withLock { $0.points[topic] = allowed }
        return .none

      case .step(let topic, let delta):
        return .send(.setPoints(topic: topic, points: state.plan.points(topic) + delta))

      case .subFileTapped(let id):
        guard state.sharedPlan == nil else { return .none }
        if state.plan.subFiles.contains(id) {
          state.$plan.withLock { $0.subFiles.removeAll { $0 == id } }
        } else if state.plan.subFiles.count >= state.data.maxSubFiles {
          state.limitHits += 1
          state.notice = "اخترت \(state.data.maxSubFiles) ملفات فرعية، وهو الحد الأقصى. ألغِ أحدها أولاً لتبقى الخطة مركّزة."
        } else {
          state.$plan.withLock { $0.subFiles.append(id) }
        }
        return .none

      case .topicTapped(let id):
        state.expandedTopic = state.expandedTopic == id ? nil : id
        return .none

      case .resetTapped:
        state.sharedPlan = nil
        state.$plan.withLock { $0 = PrioritiesPlan() }
        state.tab = .plan
        return .none

      case .keepSharedPlanTapped:
        guard let shared = state.sharedPlan else { return .none }
        state.$plan.withLock { $0 = shared }
        state.sharedPlan = nil
        return .none

      case .closeSharedPlanTapped:
        state.sharedPlan = nil
        return .none

      case .dismissNotice:
        state.notice = nil
        return .none
      }
    }
  }
}

// MARK: - Plan

/// A person's plan: points per file and the chosen sub-files, in the order
/// they were chosen. Saved on the device.
struct PrioritiesPlan: Codable, Equatable, Sendable {
  var points: [String: Int] = [:]
  var subFiles: [String] = []

  var total: Int {
    points.values.reduce(0, +)
  }

  func points(_ topic: String) -> Int {
    points[topic] ?? 0
  }

  /// The website's share payload: base64 of `id:points,…|subId,…` in UTF-8
  /// (`Pages/Priorities/shareState.ts`).
  func shareState(order: [String]) -> String {
    let pointsPart = order.map { "\($0):\(points($0))" }.joined(separator: ",")
    return Data("\(pointsPart)|\(subFiles.joined(separator: ","))".utf8).base64EncodedString()
  }

  /// Reads a share payload as the web does: known ids only, points clamped so
  /// their running total never exceeds the budget, sub-files de-duplicated and
  /// capped. Nil for anything that isn't base64 of UTF-8 text.
  init?(shareState raw: String, data: Priorities) {
    // Old links put raw base64 in the query, so a `+` can arrive as a space.
    var base64 = raw.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: " ", with: "+")
    base64 += String(repeating: "=", count: (4 - base64.count % 4) % 4)
    guard let bytes = Data(base64Encoded: base64), let text = String(data: bytes, encoding: .utf8) else { return nil }
    let parts = text.split(separator: "|", omittingEmptySubsequences: false).map(String.init)
    let topics = Set(data.topics.map(\.id))
    let subFiles = Set(data.topics.flatMap { $0.subFiles.map(\.id) })
    var total = 0
    for item in (parts.first ?? "").split(separator: ",") {
      let pair = item.split(separator: ":").map(String.init)
      guard pair.count == 2, topics.contains(pair[0]), points[pair[0]] == nil, let value = Int(pair[1]) else { continue }
      let clamped = min(max(value, 0), data.budget - total)
      points[pair[0]] = clamped
      total += clamped
    }
    var chosen: [String] = []
    for id in (parts.count > 1 ? parts[1] : "").split(separator: ",").map(String.init) where subFiles.contains(id) && !chosen.contains(id) {
      chosen.append(id)
    }
    self.subFiles = Array(chosen.prefix(data.maxSubFiles))
  }

  init() {}
}

extension SharedKey where Self == FileStorageKey<PrioritiesPlan>.Default {
  static var prioritiesPlan: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "priorities-plan.json")), default: PrioritiesPlan()]
  }
}

// MARK: - Reading the content

extension Priorities {
  typealias Topic = TopicsPayloadPayload
  typealias SubFile = Topic.SubFilesPayloadPayload

  /// The copy shipped in the app (`Resources/priorities.json`, the API's shape).
  static let bundled: Priorities = {
    guard
      let url = Bundle.main.url(forResource: "priorities", withExtension: "json"),
      let data = try? Data(contentsOf: url),
      let decoded = try? JSONDecoder().decode(Priorities.self, from: data)
    else {
      fatalError("Resources/priorities.json is missing or no longer matches the API spec; run scripts/generate.sh.")
    }
    return decoded
  }()

  func topic(containing subFile: String) -> Topic? {
    topics.first { $0.subFiles.contains { $0.id == subFile } }
  }

  func subFile(_ id: String) -> SubFile? {
    topics.lazy.flatMap(\.subFiles).first { $0.id == id }
  }

  /// One chosen sub-file and whether what it depends on is chosen too.
  struct Dependency: Equatable, Identifiable, Sendable {
    let subFile: SubFile
    let topic: Topic
    let warning: String?
    let missing: [SubFile]

    var id: String {
      subFile.id
    }

    var isFulfilled: Bool {
      missing.isEmpty
    }
  }

  /// How tangled a plan is: a base, plus each chosen sub-file, plus each
  /// chosen one that depends on others, capped at 100; with its level.
  struct Complexity: Equatable, Sendable {
    let value: Int
    let label: String
    let explanation: String
    let dependencies: [Dependency]
  }

  func complexity(of plan: PrioritiesPlan) -> Complexity {
    guard !plan.subFiles.isEmpty else {
      return Complexity(value: complexity.base, label: complexity.empty.label, explanation: complexity.empty.explanation, dependencies: [])
    }
    var value = complexity.base + plan.subFiles.count * complexity.perSubFile
    var dependencies: [Dependency] = []
    for id in plan.subFiles {
      guard let subFile = subFile(id), let topic = topic(containing: id) else { continue }
      if let rule = self.dependencies.first(where: { $0.subFile == id }) {
        value += complexity.perDependency
        let missing = rule.requires.filter { !plan.subFiles.contains($0) }.compactMap(self.subFile)
        dependencies.append(Dependency(subFile: subFile, topic: topic, warning: rule.warning, missing: missing))
      } else {
        dependencies.append(Dependency(subFile: subFile, topic: topic, warning: nil, missing: []))
      }
    }
    value = min(value, 100)
    let level = complexity.levels.sorted { $0.min > $1.min }.first { value >= $0.min }
    return Complexity(value: value, label: level?.label ?? "", explanation: level?.explanation ?? "", dependencies: dependencies)
  }

  /// The persona of a finished plan: the file it gives the most points.
  func persona(of plan: PrioritiesPlan) -> Topic? {
    guard plan.total >= budget else { return nil }
    return topics.max { plan.points($0.id) < plan.points($1.id) }
  }

  /// The website's link for a plan.
  func shareURL(for plan: PrioritiesPlan) -> URL {
    var components = URLComponents(string: "https://syrian.zone/priorities")!
    components.queryItems = [URLQueryItem(name: "state", value: plan.shareState(order: topics.map(\.id)))]
    // A `+` in the base64 must not read as a space.
    components.percentEncodedQuery = components.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
    return components.url!
  }
}

// MARK: - Colours

extension Priorities.Topic {
  /// The web's colour for each file (its persona tags), as one tint.
  var color: Color {
    switch id {
    case "economy": .orange
    case "justice": .purple
    case "housing": .pink
    case "security": .red
    case "politics": .teal
    case "digital": .blue
    default: .gray
    }
  }
}
