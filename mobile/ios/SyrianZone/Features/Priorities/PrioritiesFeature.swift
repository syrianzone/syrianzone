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
  @Dependency(\.continuousClock) private var clock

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

    /// The website and the app share only a finished plan. An empty or cut
    /// short `?state=` opens the person's own plan: the website ignores an
    /// empty one, and a plan short of the budget has no result to show.
    init(sharedState: String? = nil) {
      if let sharedState, let plan = PrioritiesPlan(shareState: sharedState, known: data.known), plan.total == data.budget {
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
        state.$plan.withLock { $0.points[topic] = allowed }
        guard allowed < points else { return .none }
        return warn(&state, "لقد استنفدت نقاطك المتاحة. لزيادة نقاط هذا الملف، يرجى تقليل نقاط ملف آخر أولاً.")

      case .step(let topic, let delta):
        return .send(.setPoints(topic: topic, points: state.plan.points(topic) + delta))

      case .subFileTapped(let id):
        guard state.sharedPlan == nil else { return .none }
        if state.plan.subFiles.contains(id) {
          state.$plan.withLock { $0.subFiles.removeAll { $0 == id } }
        } else if state.plan.subFiles.count >= state.data.maxSubFiles {
          return warn(&state, "تم بلوغ الحد الأقصى! يرجى إلغاء تفعيل أحد الملفات الفرعية النشطة أولاً لضمان التركيز الوطني.")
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
        return .cancel(id: CancelID.notice)
      }
    }
  }

  private enum CancelID { case notice }

  /// Says why a change was refused. Each refusal keeps the notice for four
  /// more seconds, as the website's `triggerWarning` does.
  private func warn(_ state: inout State, _ notice: String) -> Effect<Action> {
    state.limitHits += 1
    state.notice = notice
    return .run { [clock] send in
      try await clock.sleep(for: .seconds(4))
      await send(.dismissNotice, animation: .snappy)
    }
    .cancellable(id: CancelID.notice, cancelInFlight: true)
  }
}

// MARK: - Plan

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

  /// What a share link can name.
  var known: PrioritiesKnown {
    PrioritiesKnown(topics: topics.map(\.id), subFiles: topics.flatMap { $0.subFiles.map(\.id) }, budget: budget, maxSubFiles: maxSubFiles)
  }

  /// How tangled a plan is (`PrioritiesRules.complexity`), with its level.
  struct Complexity: Equatable, Sendable {
    let value: Int
    let label: String
    let explanation: String
    let dependencies: [Dependency]
  }

  func complexity(of plan: PrioritiesPlan) -> Complexity {
    let ruled = Set(dependencies.map(\.subFile).filter { subFile($0) != nil })
    let value = PrioritiesRules.complexity(
      chosen: plan.subFiles,
      ruled: ruled,
      base: complexity.base,
      perSubFile: complexity.perSubFile,
      perDependency: complexity.perDependency
    )
    guard !plan.subFiles.isEmpty else {
      return Complexity(value: value, label: complexity.empty.label, explanation: complexity.empty.explanation, dependencies: [])
    }
    let chosen: [Dependency] = plan.subFiles.compactMap { id in
      guard let subFile = subFile(id), let topic = topic(containing: id) else { return nil }
      let rule = dependencies.first { $0.subFile == id }
      let missing = rule?.requires.filter { !plan.subFiles.contains($0) }.compactMap(self.subFile) ?? []
      return Dependency(subFile: subFile, topic: topic, warning: rule?.warning, missing: missing)
    }
    let level = PrioritiesRules.level(of: value, mins: complexity.levels.map(\.min)).map { complexity.levels[$0] }
    return Complexity(value: value, label: level?.label ?? "", explanation: level?.explanation ?? "", dependencies: chosen)
  }

  /// The persona of a finished plan: the file it gives the most points, the
  /// first one on a tie.
  func persona(of plan: PrioritiesPlan) -> Topic? {
    plan.persona(topics, budget: budget, by: \.id)
  }

  /// The three files with the most points, as the share card and the summary list them.
  func topThree(of plan: PrioritiesPlan) -> [Topic] {
    Array(plan.ranked(topics, by: \.id).prefix(3))
  }

  /// The text the website copies for a finished plan.
  func summary(of plan: PrioritiesPlan) -> String {
    PrioritiesRules.summary(
      persona: persona(of: plan)?.persona.title ?? "",
      top: topThree(of: plan).map { (emoji: $0.emoji, name: $0.name, points: plan.points($0.id)) },
      subFiles: plan.subFiles.compactMap { subFile($0)?.name },
      complexity: complexity(of: plan).label
    )
  }

  /// The website's link for a plan.
  func shareURL(for plan: PrioritiesPlan) -> URL {
    plan.shareURL(order: topics.map(\.id))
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
