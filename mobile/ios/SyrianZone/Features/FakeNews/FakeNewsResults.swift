import ComposableArchitecture
import SwiftUI

// MARK: - Results

/// Icon and title drawn together in one colour: inside a list row a `Label`
/// in a button can lose its icon or tint it apart from the text.
struct ResultButtonLabel: View {
  let title: String
  let systemImage: String

  var body: some View {
    HStack(spacing: 8) {
      Image(systemName: systemImage)
      Text(title)
    }
    .font(.headline)
    .frame(maxWidth: .infinity)
  }
}

struct FakeNewsResults: View {
  let store: StoreOf<FakeNewsFeature>
  @State private var shown = false

  var body: some View {
    let data = FakeNewsData.shared
    let tier = data.tier(percentage: store.percentage)
    List {
      Section {
        VStack(spacing: 12) {
          ZStack {
            Circle().stroke(Color(.tertiarySystemFill), lineWidth: 14)
            Circle()
              .trim(from: 0, to: shown ? Double(store.score) / Double(max(store.round.count, 1)) : 0)
              .stroke(.tint, style: StrokeStyle(lineWidth: 14, lineCap: .round))
              .rotationEffect(.degrees(-90))
            VStack(spacing: 0) {
              Text("\(store.score)/\(store.round.count)").font(.largeTitle.bold().monospacedDigit())
              Text("\(store.percentage)٪").font(.subheadline).foregroundStyle(.secondary)
            }
          }
          .frame(width: 150, height: 150)
          if let tier {
            Text(tier.title).font(.title2.bold())
            Text(tier.subtitle).multilineTextAlignment(.center).foregroundStyle(.secondary)
          }
          VStack(spacing: 10) {
            Button {
              store.send(.startTapped, animation: .snappy)
            } label: {
              ResultButtonLabel(title: "جولة جديدة", systemImage: "arrow.clockwise")
            }
            .buttonStyle(.borderedProminent)
            .labelStyle(.titleAndIcon)
            ShareLink(
              item: URL(string: "https://syrian.zone/games/fakenews")!,
              message: Text("ميّزت \(store.score) من \(store.round.count) أخبار في «هل تميّزها؟»\(tier.map { ": \($0.title)" } ?? "")")
            ) {
              ResultButtonLabel(title: "شارك نتيجتك", systemImage: "square.and.arrow.up")
            }
            .buttonStyle(.bordered)
            .labelStyle(.titleAndIcon)
          }
          .controlSize(.large)
          .padding(.top, 4)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 8)
      }

      Section("حسب النوع") {
        ForEach(data.kinds, id: \.id) { kind in
          let answers = store.answers.filter { answer in store.round.first { $0.id == answer.claimID }?.kind == kind.id }
          if !answers.isEmpty {
            let correct = answers.count(where: \.correct)
            LabeledContent(kind.label) {
              Text("\(correct) من \(answers.count)").monospacedDigit()
            }
          }
        }
      }

      Section("بطاقاتك") {
        ForEach(store.round) { claim in
          if let answer = store.answers.first(where: { $0.claimID == claim.id }) {
            HStack(alignment: .top, spacing: 10) {
              Image(systemName: answer.correct ? "checkmark.circle.fill" : "xmark.circle.fill")
                .foregroundStyle(answer.correct ? .green : .red)
              VStack(alignment: .leading, spacing: 4) {
                Text(claim.text).font(.subheadline)
                Text("\(claim.answer ? "حقيقي" : "مزيّف") · \(claim.label)").font(.caption).foregroundStyle(.secondary)
              }
            }
            .accessibilityElement(children: .combine)
          }
        }
      }
    }
    .onAppear {
      withAnimation(.spring(duration: 1.1).delay(0.15)) { shown = true }
    }
  }
}
