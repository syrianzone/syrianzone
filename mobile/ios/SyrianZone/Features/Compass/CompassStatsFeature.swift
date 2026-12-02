import ComposableArchitecture
import SwiftUI

/// إحصاءات بوصلة سوريا (the website's /compass/stats): the anonymous runs
/// in aggregate. How many there are by quiz length, how they spread over the
/// personas, the mean position on each axis, and the mean answer to one
/// statement.
@Reducer
struct CompassStatsFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.compassClient) private var compassClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var data: CompassStatistics?
    var loading = LoadingState.idle
    /// `all` or a quiz length, as the website's filter names them.
    var scope = "all"
    /// The axis (or `align`) whose statements the question picker lists.
    var group = "auth_lib"
    var question = "auth_lib#0"
  }

  struct QuestionGroup: Identifiable {
    let id: String
    let name: String
    let questions: [(key: String, text: String)]
  }

  /// Every statement of every length, grouped as the website's picker groups them.
  static let groups: [QuestionGroup] = {
    let data = CompassEngine.shared.data
    return data.axes.map { axis in
      QuestionGroup(
        id: axis.id,
        name: axis.name,
        questions: (data.questions[axis.id] ?? []).enumerated().map { (CompassEngine.axisKey(axis.id, $0.offset), $0.element.text) }
      )
    } + [QuestionGroup(id: "align", name: "التحالف الخارجي", questions: data.align.enumerated().map { (CompassEngine.alignKey($0.offset), $0.element.text) })]
  }()

  static let scopes: [(id: String, label: String)] = [("all", "الكل")] + QuizVersion.allCases.map { ($0.rawValue, $0.label) }

  // MARK: - Action

  enum Action {
    case task
    case retryTapped
    case loaded(CompassStatistics)
    case failed
    case scopeSelected(String)
    case groupSelected(String)
    case questionSelected(String)
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.data == nil, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let data):
        state.loading = .idle
        state.data = data
        return .none

      case .failed:
        state.loading = .failed
        return .none

      case .scopeSelected(let scope):
        state.scope = scope
        return .none

      case .groupSelected(let group):
        state.group = group
        state.question = Self.groups.first { $0.id == group }?.questions.first?.key ?? state.question
        return .none

      case .questionSelected(let key):
        state.question = key
        return .none
      }
    }
  }

  private enum CancelID { case load }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("compass/stats", policy: .live, force: force) { [compassClient] in
      try await compassClient.statistics()
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
    .cancellable(id: CancelID.load, cancelInFlight: true)
  }
}

// MARK: - View

struct CompassStatsView: View {
  let store: StoreOf<CompassStatsFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.data == nil) {
      store.send(.retryTapped)
    } content: {
      if let data = store.data {
        List {
          Section {
            Text("أرقام عامة مجهولة الهوية من النتائج التي اختار أصحابها مشاركتها للإحصاء. لا تُعرض أي بيانات فردية ولا معرّفات.")
              .font(.subheadline)
              .foregroundStyle(.secondary)
          }
          if data.stats.total == 0 {
            ContentUnavailableView("لا توجد إحصاءات بعد.", systemImage: "chart.bar")
          } else {
            Section("المشاركات") {
              LabeledContent("إجمالي المشاركات") { Text("\(data.stats.total)").monospacedDigit() }
              ForEach(QuizVersion.allCases) { version in
                LabeledContent("النسخة \(version.label)") {
                  Text("\(data.stats.byVersion.additionalProperties[version.rawValue] ?? 0)").monospacedDigit()
                }
              }
            }
            Section("عرض المتوسطات حسب طول الاختبار") {
              Picker("طول الاختبار", selection: Binding(get: { store.scope }, set: { store.send(.scopeSelected($0)) })) {
                ForEach(CompassStatsFeature.scopes, id: \.id) { Text($0.label).tag($0.id) }
              }
              .pickerStyle(.segmented)
              .labelsHidden()
            }
            spectra(data)
            axes(data)
            question(data)
          }
        }
        .refreshable { await store.send(.retryTapped).finish() }
      }
    }
    .navigationTitle("إحصاءات بوصلة سوريا")
    .navigationBarTitleDisplayMode(.inline)
    .freshness("compass/stats")
    .task { await store.send(.task).finish() }
  }

  private var scopeLabel: String {
    CompassStatsFeature.scopes.first { $0.id == store.scope }?.label ?? "الكل"
  }

  private func spectra(_ data: CompassStatistics) -> some View {
    let counts = data.stats.bySpectrum.additionalProperties
    let rows = counts[store.scope] ?? counts["all"] ?? []
    let total = rows.reduce(0) { $0 + $1.count }
    let maximum = max(rows.map(\.count).max() ?? 0, 1)
    return Section {
      ForEach(rows, id: \.id) { row in
        VStack(alignment: .leading, spacing: 6) {
          HStack {
            Text(data.personas.first { $0.id == row.id }?.name ?? row.id).font(.subheadline).lineLimit(2)
            Spacer()
            Text("\(row.count)").font(.subheadline.bold().monospacedDigit())
          }
          GeometryReader { proxy in
            ZStack(alignment: .leading) {
              Capsule().fill(Color(.tertiarySystemFill))
              Capsule().fill(Color.accentColor).frame(width: proxy.size.width * Double(row.count) / Double(maximum))
            }
          }
          .frame(height: 8)
        }
        .accessibilityElement(children: .combine)
      }
    } header: {
      Text("توزّع الأنماط")
    } footer: {
      Text(store.scope == "all" ? "\(total) مشاركة مصنّفة على الأنماط" : "\(total) مشاركة مصنّفة على الأنماط (النسخة \(scopeLabel))")
    }
  }

  private func axes(_ data: CompassStatistics) -> some View {
    let averages = data.stats.axisAverages.additionalProperties
    let scoped = (averages[store.scope] ?? averages["all"])?.additionalProperties ?? [:]
    return Section {
      ForEach(CompassEngine.shared.data.axes) { axis in
        CompassAxisBar(axis: axis, value: scoped[axis.id] ?? nil)
      }
    } header: {
      Text("المتوسط على المحاور")
    } footer: {
      Text("متوسط موضع المشاركين على الأحد عشر محوراً (الاتجاه كما يراه المستخدم).")
    }
  }

  private func question(_ data: CompassStatistics) -> some View {
    let group = CompassStatsFeature.groups.first { $0.id == store.group } ?? CompassStatsFeature.groups[0]
    let question = group.questions.first { $0.key == store.question } ?? group.questions[0]
    let scopes = data.stats.questions.additionalProperties[question.key]?.additionalProperties
    let scoped = scopes?[store.scope] ?? scopes?["all"]
    return Section {
      Picker("المحور", selection: Binding(get: { group.id }, set: { store.send(.groupSelected($0)) })) {
        ForEach(CompassStatsFeature.groups) { Text($0.name).tag($0.id) }
      }
      Picker("السؤال", selection: Binding(get: { question.key }, set: { store.send(.questionSelected($0)) })) {
        ForEach(group.questions, id: \.key) { item in
          Text(item.text.count > 70 ? "\(item.text.prefix(70))…" : item.text).tag(item.key)
        }
      }
      VStack(alignment: .leading, spacing: 12) {
        Text(question.text).font(.subheadline)
        if let scoped, scoped.n >= CompassMath.minimumResponses {
          HStack(alignment: .lastTextBaseline, spacing: 16) {
            VStack(alignment: .leading, spacing: 2) {
              Text("متوسط الإجابة (\(scopeLabel))").font(.caption).foregroundStyle(.secondary)
              Text(CompassMath.meanAnswer(scoped.counts).map(CompassMath.signed) ?? "—")
                .font(.system(size: 34, weight: .bold, design: .rounded).monospacedDigit())
                .foregroundStyle(.tint)
                .environment(\.layoutDirection, .leftToRight)
            }
            VStack(alignment: .leading, spacing: 2) {
              Text("عدد الإجابات: \(scoped.n)")
              if store.scope != "all", let overall = CompassMath.meanAnswer(scopes?["all"]?.counts ?? []) {
                Text("المتوسط العام: \(CompassMath.signed(overall))")
              }
            }
            .font(.caption)
            .foregroundStyle(.secondary)
          }
          AnswerDistribution(counts: scoped.counts)
        } else {
          Text("لا توجد إجابات كافية لعرض متوسط هذا السؤال بعد.").font(.subheadline).foregroundStyle(.secondary)
        }
      }
      .padding(.vertical, 4)
    } header: {
      Text("متوسط الإجابة على سؤال")
    } footer: {
      Text("اختر محوراً ثم سؤالاً لعرض متوسط إجابات المشاركين عليه.")
    }
  }
}

/// How the answers to one statement spread, disagreement on the right as on
/// the website's page.
private struct AnswerDistribution: View {
  let counts: [Int]
  private let labels = ["أعارض بشدة", "أعارض", "محايد", "أوافق", "أوافق بشدة"]

  var body: some View {
    let total = max(counts.reduce(0, +), 1)
    VStack(spacing: 6) {
      GeometryReader { proxy in
        HStack(spacing: 0) {
          ForEach(Array(counts.enumerated()), id: \.offset) { index, count in
            Rectangle()
              .fill(index < 2 ? Color.red.opacity(0.7) : index == 2 ? Color(.systemGray3) : Color.accentColor.opacity(0.7))
              .frame(width: proxy.size.width * Double(count) / Double(total))
          }
        }
      }
      .frame(height: 12)
      .background(Color(.tertiarySystemFill))
      .clipShape(Capsule())
      HStack {
        Text(labels[0])
        Spacer()
        Text(labels[2])
        Spacer()
        Text(labels[4])
      }
      .font(.caption2)
      .foregroundStyle(.secondary)
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("توزيع الإجابات")
    .accessibilityValue(zip(labels, counts).map { "\($0): \($1)" }.joined(separator: "، "))
  }
}
