import NukeUI
import SwiftUI

// MARK: - Card

/// The top card. Dragging follows the finger with a slight tilt and a stamp
/// that fades in towards the answer; letting go past the threshold (or with a
/// flick) answers, and the card flips in place to its verdict. A revealed
/// card is thrown off the deck in any direction to move on.
struct SwipeCard: View {
  let claim: FakeNewsData.Claim
  let verdict: FakeNewsFeature.Answer?
  let split: (trueShare: Double, total: Int)?
  let onAnswer: (Bool) -> Void
  let onNext: () -> Void

  @State private var offset: CGSize = .zero
  @State private var flipped = false
  @State private var leaving = false
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  private let threshold: CGFloat = 110

  /// Positive towards «حقيقي», the screen's right (this view is laid out
  /// left to right, so drags and offsets are both in screen space).
  private var towardTrue: CGFloat {
    offset.width
  }

  var body: some View {
    ZStack {
      ClaimCardFront(claim: claim)
        .overlay { stamps }
        .opacity(flipped ? 0 : 1)
      if let verdict {
        ClaimCardBack(claim: claim, answer: verdict, split: split)
          .rotation3DEffect(.degrees(reduceMotion ? 0 : 180), axis: (x: 0, y: 1, z: 0))
          .opacity(flipped ? 1 : 0)
      }
    }
    .rotation3DEffect(.degrees(flipped && !reduceMotion ? 180 : 0), axis: (x: 0, y: 1, z: 0), perspective: 0.6)
    .offset(offset)
    .rotationEffect(.degrees(Double(offset.width) / 22), anchor: .bottom)
    .gesture(drag)
    .onChange(of: verdict != nil) { _, revealed in
      // A button answered: flip without a drag.
      if revealed, !flipped {
        withAnimation(.spring(duration: 0.55, bounce: 0.25)) { flipped = true }
      }
    }
    .sensoryFeedback(.selection, trigger: abs(towardTrue) > threshold)
    .sensoryFeedback(trigger: flipped) { _, isFlipped in
      guard isFlipped, let verdict else { return nil }
      return verdict.correct ? .success : .error
    }
    .accessibilityElement(children: .contain)
    .accessibilityAction(named: "حقيقي") {
      if verdict == nil {
        onAnswer(true)
      }
    }
    .accessibilityAction(named: "مزيّف") {
      if verdict == nil {
        onAnswer(false)
      }
    }
  }

  @ViewBuilder
  private var stamps: some View {
    let progress = min(abs(towardTrue) / threshold, 1)
    ZStack {
      // Each stamp sits on the edge the card is leaving from: «حقيقي» on
      // the left as the card goes right, «مزيّف» on the right as it goes left.
      Stamp(text: "حقيقي", color: .green, angle: -14)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .opacity(towardTrue > 0 ? progress : 0)
      Stamp(text: "مزيّف", color: .red, angle: 14)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
        .opacity(towardTrue < 0 ? progress : 0)
    }
    // Below the category label, which sits in the same top corner.
    .padding(.horizontal, 22)
    .padding(.top, 72)
    .allowsHitTesting(false)
  }

  private var drag: some Gesture {
    DragGesture(minimumDistance: 4)
      .onChanged { value in
        guard !leaving else { return }
        // Before the answer, mostly sideways; after it, free to throw.
        offset = verdict == nil
          ? CGSize(width: value.translation.width, height: value.translation.height * 0.35)
          : value.translation
      }
      .onEnded { value in
        guard !leaving else { return }
        let predicted = value.predictedEndTranslation.width
        let distance = hypot(value.translation.width, value.translation.height)
        let thrown = abs(predicted) > threshold * 2.4 || distance > threshold

        if verdict == nil {
          if thrown, abs(towardTrue) > threshold * 0.45 || abs(predicted) > threshold * 2.4 {
            let said = (abs(towardTrue) > threshold * 0.45 ? towardTrue : predicted) > 0
            withAnimation(.spring(duration: 0.55, bounce: 0.25)) {
              offset = .zero
              flipped = true
            }
            onAnswer(said)
          } else {
            withAnimation(.spring(duration: 0.4, bounce: 0.35)) { offset = .zero }
          }
          return
        }

        if thrown {
          leaving = true
          let direction = CGSize(
            width: value.predictedEndTranslation.width,
            height: value.predictedEndTranslation.height
          )
          let length = max(hypot(direction.width, direction.height), 1)
          let fly = CGSize(width: direction.width / length * 900, height: direction.height / length * 900)
          withAnimation(.easeOut(duration: 0.28)) {
            offset = fly
          } completion: {
            onNext()
          }
        } else {
          withAnimation(.spring(duration: 0.4, bounce: 0.35)) { offset = .zero }
        }
      }
  }
}

struct Stamp: View {
  let text: String
  let color: Color
  let angle: Double

  var body: some View {
    Text(text)
      .font(.system(size: 34, weight: .black))
      .foregroundStyle(color)
      .padding(.horizontal, 14)
      .padding(.vertical, 4)
      .overlay(RoundedRectangle(cornerRadius: 10).stroke(color, lineWidth: 4))
      .rotationEffect(.degrees(angle))
      .environment(\.layoutDirection, .rightToLeft)
  }
}

/// A claim as it's asked: its category, the photo when it has one, the text.
struct ClaimCardFront: View {
  let claim: FakeNewsData.Claim

  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      if let kind = FakeNewsData.shared.kind(claim.kind) {
        Text(kind.label)
          .font(.caption.weight(.semibold))
          .padding(.horizontal, 10)
          .padding(.vertical, 4)
          .background(.tint.opacity(0.15), in: Capsule())
          .foregroundStyle(.tint)
      }
      if let image = claim.image, let url = Site.url(image) {
        Color(.tertiarySystemFill)
          .frame(maxWidth: .infinity)
          .frame(height: 180)
          .overlay {
            LazyImage(url: url) { state in
              if let image = state.image {
                image.resizable().scaledToFill()
              }
            }
          }
          .clipShape(RoundedRectangle(cornerRadius: 14))
          .accessibilityElement()
          .accessibilityLabel(claim.imageAlt ?? "صورة الخبر")
      }
      Spacer(minLength: 0)
      Text(claim.text)
        .font(claim.image == nil ? .title2.weight(.semibold) : .title3.weight(.semibold))
        .lineSpacing(4)
        .minimumScaleFactor(0.7)
      Spacer(minLength: 0)
      Text("حقيقي أم مزيّف؟")
        .font(.footnote.weight(.medium))
        .foregroundStyle(.secondary)
        .frame(maxWidth: .infinity)
    }
    .padding(22)
    .environment(\.layoutDirection, .rightToLeft)
    .frame(maxWidth: 520, maxHeight: 520)
    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 28))
    .overlay(RoundedRectangle(cornerRadius: 28).stroke(.quaternary, lineWidth: 1))
    .shadow(color: .black.opacity(0.18), radius: 18, y: 8)
  }
}

/// The verdict: right or wrong, the fact-checkers' label, the explanation,
/// how everyone answered, and the sources.
struct ClaimCardBack: View {
  let claim: FakeNewsData.Claim
  let answer: FakeNewsFeature.Answer
  let split: (trueShare: Double, total: Int)?
  @Environment(\.openURL) private var openURL

  var body: some View {
    let color: Color = answer.correct ? .green : .red
    ScrollView {
      VStack(alignment: .leading, spacing: 14) {
        HStack(spacing: 10) {
          Image(systemName: answer.correct ? "checkmark.circle.fill" : "xmark.circle.fill")
            .font(.largeTitle)
            .foregroundStyle(color)
            .symbolEffect(.bounce, value: answer.correct)
          VStack(alignment: .leading, spacing: 2) {
            Text(answer.correct ? "أصبت" : "أخطأت").font(.title2.bold())
            Text("الخبر \(claim.answer ? "حقيقي" : "مزيّف") · \(claim.label)")
              .font(.subheadline)
              .foregroundStyle(.secondary)
          }
        }
        Text(claim.explain).font(.body)

        if let split {
          VStack(alignment: .leading, spacing: 6) {
            GeometryReader { proxy in
              HStack(spacing: 2) {
                Rectangle().fill(.green).frame(width: proxy.size.width * split.trueShare)
                Rectangle().fill(.red)
              }
              .clipShape(Capsule())
            }
            .frame(height: 8)
            .environment(\.layoutDirection, .leftToRight)
            Text("قال \(Int((split.trueShare * 100).rounded()))٪ من \(split.total.formatted(.number.locale(Locale(identifier: "ar-u-nu-latn")))) لاعباً إنه حقيقي")
              .font(.caption)
              .foregroundStyle(.secondary)
          }
          .accessibilityElement(children: .combine)
        }

        VStack(alignment: .leading, spacing: 6) {
          ForEach([claim.source] + (claim.source2.map { [$0] } ?? []), id: \.url) { source in
            Button {
              if let url = URL(string: source.url) {
                openURL(url)
              }
            } label: {
              Label(source.title, systemImage: "link").font(.footnote).multilineTextAlignment(.leading)
            }
          }
        }
        Text("اسحب البطاقة للمتابعة")
          .font(.footnote.weight(.medium))
          .foregroundStyle(.secondary)
          .frame(maxWidth: .infinity)
      }
      .padding(22)
      .environment(\.layoutDirection, .rightToLeft)
    }
    .scrollBounceBehavior(.basedOnSize)
    .frame(maxWidth: 520, maxHeight: 520)
    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 28))
    .overlay(RoundedRectangle(cornerRadius: 28).stroke(color.opacity(0.6), lineWidth: 2))
    .shadow(color: .black.opacity(0.18), radius: 18, y: 8)
  }
}
