import ComposableArchitecture
import NukeUI
import SwiftUI

/// هل تميّزها؟ — a round of twelve claims about Syria, one card at a time:
/// swipe towards «حقيقي» or «مزيّف», see the verdict with how everyone else
/// answered, and get a rank at the end (the web's /games/fakenews).
@Reducer
struct FakeNewsFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient
  @Dependency(\.withRandomNumberGenerator) private var withRandomNumberGenerator

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var phase: Phase = .opening
    var round: [FakeNewsData.Claim] = []
    var answers: [Answer] = []
    var stats: FakeNewsStats?

    var index: Int {
      answers.count - (phase == .revealing ? 1 : 0)
    }

    var current: FakeNewsData.Claim? {
      round.indices.contains(index) ? round[index] : nil
    }

    var lastAnswer: Answer? {
      phase == .revealing ? answers.last : nil
    }

    var score: Int {
      answers.count(where: \.correct)
    }

    var percentage: Int {
      answers.isEmpty ? 0 : Int((Double(score) / Double(answers.count) * 100).rounded())
    }

    /// How everyone answered a claim, as percentages; nil before the stats load.
    func split(_ claimID: String) -> (trueShare: Double, total: Int)? {
      guard let counts = stats?.claims.additionalProperties[claimID] else { return nil }
      let total = counts._true + counts._false
      return total > 0 ? (Double(counts._true) / Double(total), total) : nil
    }
  }

  enum Phase: Equatable, Sendable {
    case opening
    case playing
    case revealing
    case results
  }

  struct Answer: Equatable, Sendable {
    let claimID: String
    let said: Bool
    let correct: Bool
  }

  static let statsKey = "fakenews/stats"

  // MARK: - Action

  enum Action {
    case task
    case startTapped
    case answered(Bool)
    case nextTapped
    case statsLoaded(FakeNewsStats)
    /// No stats just hides how others answered.
    case statsFailed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.stats == nil else { return .none }
        return .cached(Self.statsKey, policy: .hourly, fetch: apiClient.fakeNewsStats) { .statsLoaded($0) } failed: { .statsFailed }

      case .startTapped:
        state.round = withRandomNumberGenerator { FakeNewsData.shared.round(using: &$0) }
        state.answers = []
        state.phase = .playing
        return .none

      case .answered(let said):
        guard state.phase == .playing, let claim = state.current else { return .none }
        state.answers.append(Answer(claimID: claim.id, said: said, correct: said == claim.answer))
        state.phase = .revealing
        return .run { [apiClient] _ in
          try await apiClient.recordFakeNewsAnswer(claim.id, said)
        } catch: { _, _ in
          // The statistics are a bonus: the game goes on without them.
        }

      case .nextTapped:
        guard state.phase == .revealing else { return .none }
        if state.answers.count >= state.round.count {
          state.phase = .results
          return .run { [apiClient, score = state.score] _ in
            try await apiClient.recordFakeNewsResult(score)
          } catch: { _, _ in }
        }
        state.phase = .playing
        return .none

      case .statsLoaded(let stats):
        state.stats = stats
        return .none

      case .statsFailed:
        return .none
      }
    }
  }
}

// MARK: - View

struct FakeNewsView: View {
  let store: StoreOf<FakeNewsFeature>

  var body: some View {
    Group {
      switch store.phase {
      case .opening:
        FakeNewsOpening(stats: store.stats) { store.send(.startTapped, animation: .snappy) }
      case .playing, .revealing:
        FakeNewsDeck(store: store)
      case .results:
        FakeNewsResults(store: store)
      }
    }
    .navigationTitle("هل تميّزها؟")
    .navigationBarTitleDisplayMode(.inline)
    .task { await store.send(.task).finish() }
  }
}

// MARK: - Opening

struct FakeNewsOpening: View {
  let stats: FakeNewsStats?
  let start: () -> Void

  var body: some View {
    ScrollView {
      VStack(spacing: 20) {
        ZStack {
          RoundedRectangle(cornerRadius: 22).fill(.red.gradient).frame(width: 110, height: 140).rotationEffect(.degrees(-10)).offset(x: -26)
          RoundedRectangle(cornerRadius: 22).fill(.green.gradient).frame(width: 110, height: 140).rotationEffect(.degrees(8)).offset(x: 26)
          Image(systemName: "questionmark").font(.system(size: 56, weight: .black)).foregroundStyle(.white)
        }
        .padding(.top, 24)
        .accessibilityHidden(true)

        VStack(spacing: 8) {
          Text("خبر حقيقي أم شائعة؟").font(.title.bold())
          Text("\(FakeNewsData.shared.roundSize) خبراً عن سوريا تحقّق منها مدقّقون. اسحب كل بطاقة نحو «حقيقي» أو «مزيّف»، ثم اعرف الحكم ومصدره وكيف أجاب الآخرون.")
            .multilineTextAlignment(.center)
            .foregroundStyle(.secondary)
        }
        .padding(.horizontal)

        if let stats, stats.totalRuns > 0 {
          HStack(spacing: 12) {
            statTile("\(stats.totalRuns.formatted(.number.locale(Locale(identifier: "ar-u-nu-latn"))))", "جولة لُعبت")
            if let average = stats.averageScore {
              statTile("\(average.formatted(.number.precision(.fractionLength(1)).locale(Locale(identifier: "ar-u-nu-latn"))))", "متوسط النتيجة")
            }
          }
          .padding(.horizontal)
        }

        Button(action: start) {
          Text("ابدأ").font(.headline).frame(maxWidth: .infinity).padding(.vertical, 6)
        }
        .buttonStyle(.borderedProminent)
        .labelStyle(.titleAndIcon)
        .controlSize(.large)
        .padding(.horizontal, 32)

        if let tip = FakeNewsData.shared.tips.randomElement() {
          Label(tip, systemImage: "lightbulb")
            .font(.footnote)
            .foregroundStyle(.secondary)
            .padding()
            .background(.quaternary.opacity(0.5), in: RoundedRectangle(cornerRadius: 14))
            .padding(.horizontal)
        }
      }
      .padding(.bottom, 32)
    }
  }

  private func statTile(_ value: String, _ label: String) -> some View {
    VStack(spacing: 2) {
      Text(value).font(.title2.bold().monospacedDigit())
      Text(label).font(.caption).foregroundStyle(.secondary)
    }
    .frame(maxWidth: .infinity)
    .padding(.vertical, 12)
    .background(.quaternary.opacity(0.5), in: RoundedRectangle(cornerRadius: 14))
  }
}

// MARK: - Deck

struct FakeNewsDeck: View {
  let store: StoreOf<FakeNewsFeature>

  var body: some View {
    VStack(spacing: 16) {
      FakeNewsProgress(answers: store.answers, total: store.round.count, revealing: store.phase == .revealing)
        .padding(.horizontal)

      ZStack {
        // The next two cards wait behind, slightly smaller, so the deck reads
        // as a stack and the next card is already drawn when this one leaves.
        ForEach(Array(store.round.enumerated()).reversed(), id: \.element.id) { offset, claim in
          let depth = offset - store.index
          if depth >= 0, depth <= 2 {
            if depth == 0 {
              SwipeCard(
                claim: claim,
                verdict: store.lastAnswer,
                split: store.state.split(claim.id),
                onAnswer: { store.send(.answered($0)) },
                onNext: { store.send(.nextTapped) }
              )
              // Its own left-to-right layer: in Arabic SwiftUI mirrors
              // `offset(x:)` but not the drag, so the card would move against
              // the finger. Here both are in screen space; the card's text
              // switches back to right-to-left inside.
              .environment(\.layoutDirection, .leftToRight)
              .id(claim.id)
              .zIndex(10)
              .transition(.identity)
            } else {
              ClaimCardFront(claim: claim)
                .scaleEffect(1 - CGFloat(depth) * 0.05)
                .offset(y: CGFloat(depth) * 14)
                .opacity(depth == 2 ? 0.6 : 1)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
                .zIndex(Double(10 - depth))
            }
          }
        }
      }
      .animation(.spring(duration: 0.4, bounce: 0.2), value: store.index)
      .padding(.horizontal, 20)
      .frame(maxHeight: .infinity)

      AnswerButtons(revealing: store.phase == .revealing) {
        store.send(.answered($0))
      } next: {
        store.send(.nextTapped)
      }
      .padding(.horizontal, 20)
      .padding(.bottom, 12)
    }
  }
}

/// Twelve segments: green for a right answer, red for a wrong one.
struct FakeNewsProgress: View {
  let answers: [FakeNewsFeature.Answer]
  let total: Int
  let revealing: Bool

  var body: some View {
    VStack(spacing: 6) {
      HStack(spacing: 4) {
        ForEach(0..<total, id: \.self) { index in
          Capsule()
            .fill(color(index))
            .frame(height: 5)
        }
      }
      HStack {
        Text("البطاقة \(min(answers.count + (revealing ? 0 : 1), total)) من \(total)")
        Spacer()
        Text("النتيجة \(answers.count(where: \.correct))")
      }
      .font(.caption.weight(.medium).monospacedDigit())
      .foregroundStyle(.secondary)
    }
    .animation(.snappy, value: answers.count)
    .accessibilityElement(children: .combine)
  }

  private func color(_ index: Int) -> Color {
    guard answers.indices.contains(index) else { return Color(.tertiarySystemFill) }
    return answers[index].correct ? .green : .red
  }
}

/// The two answers as buttons too (and the only way with VoiceOver), then
/// «التالي» once the verdict shows.
struct AnswerButtons: View {
  let revealing: Bool
  let answer: (Bool) -> Void
  let next: () -> Void

  var body: some View {
    HStack(spacing: 14) {
      if revealing {
        Button(action: next) {
          Label("التالي", systemImage: "arrow.forward").font(.headline).frame(maxWidth: .infinity).padding(.vertical, 8)
        }
        .buttonStyle(.borderedProminent)
        .labelStyle(.titleAndIcon)
      } else {
        // In Arabic the first button sits on the right: «حقيقي» on the right,
        // where a swipe to the right answers it.
        Button { answer(true) } label: {
          Label("حقيقي", systemImage: "checkmark").font(.headline).frame(maxWidth: .infinity).padding(.vertical, 8)
        }
        .buttonStyle(.borderedProminent)
        .labelStyle(.titleAndIcon)
        .tint(.green)
        Button { answer(false) } label: {
          Label("مزيّف", systemImage: "xmark").font(.headline).frame(maxWidth: .infinity).padding(.vertical, 8)
        }
        .buttonStyle(.borderedProminent)
        .labelStyle(.titleAndIcon)
        .tint(.red)
      }
    }
    .controlSize(.large)
    .animation(.snappy, value: revealing)
  }
}
