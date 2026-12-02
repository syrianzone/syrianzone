import ComposableArchitecture
import SwiftUI

// MARK: - Result

struct CompassResultView: View {
  let store: StoreOf<CompassFeature>
  let version: QuizVersion
  let answers: AnswerMap
  /// The stored run; nil for a run someone shared or one kept on the account only.
  let run: CompassRun?
  var backTitle = "خُض الاختبار بنفسك"
  @State private var cardImage: Image?
  @Environment(\.colorScheme) private var colorScheme

  private var outcome: CompassOutcome {
    CompassOutcome(version: version, answers: answers, spectra: store.spectra, figures: store.figures)
  }

  var body: some View {
    let outcome = outcome
    // NOTE: the website hides the closest figure's name (`COMPASS_FLAGS.
    // showCharacterNames` is false), so this screen does not show it either.
    List {
      Section {
        SpectrumCard(spectrum: outcome.spectrum)
      }

      Section("موقعك على المحاور") {
        ForEach(CompassEngine.shared.data.axes) { axis in
          CompassAxisBar(axis: axis, value: outcome.scores.axes[axis.id] ?? nil)
        }
      }

      Section("توجّهك الخارجي") {
        AlignmentBars(align: outcome.scores.align)
      }

      Section {
        PoliticalPlane(x: outcome.scores.axes["central_federal"] ?? nil, y: outcome.scores.axes["auth_lib"] ?? nil)
      } header: {
        Text("موقعك على الساحة")
      } footer: {
        Text("مركزي/فدرالي × سلطوية/حرية.")
      }

      Section("إحصاءات") {
        LabeledContent("درجة الاتساق", value: "\(CompassMath.percent(outcome.consistency, of: 1))%")
        LabeledContent("الأسئلة المُجابة", value: "\(outcome.answered) / \(outcome.total)")
        if let strongest = outcome.strongestAxis {
          LabeledContent("أقوى محور", value: "\(strongest.axis.name) (\(strongest.value > 0 ? strongest.axis.right : strongest.axis.left))")
        }
      }

      if let run {
        Section {
          Toggle(isOn: Binding(get: { run.statsToken != nil }, set: { store.send(.statsToggled($0)) })) {
            VStack(alignment: .leading, spacing: 2) {
              Text("شارك نتيجتي في الإحصاءات المجهولة")
              Text(run.statsToken == nil
                ? "بلا حساب ولا اسم. يمكنك سحبها في أي وقت."
                : "نتيجتك مشتركة مجهولة الهوية (بلا حساب ولا اسم). أطفئ المشاركة لسحبها.")
                .font(.caption)
                .foregroundStyle(.secondary)
            }
          }
          .disabled(store.statsBusy)
        }
        accountControls(run)
      }

      Section("مشاركة النتيجة") {
        if let cardImage {
          ShareLink(item: cardImage, preview: SharePreview("نتيجتي في بوصلة سوريا", image: cardImage)) {
            Label("مشاركة صورة النتيجة", systemImage: "photo")
          }
        }
        shareControls
      }

      if let message = store.message {
        Section { Text(message).foregroundStyle(.red) }
      }

      Section {
        if run == nil {
          Button(backTitle, systemImage: "arrow.uturn.backward") { store.send(.backToIntroTapped) }
        } else {
          Button("إعادة", systemImage: "arrow.counterclockwise") { store.send(.backToIntroTapped) }
        }
      }
    }
    .task(id: CardKey(answers: answers, spectrum: outcome.spectrum?.id)) { renderCard() }
  }

  @ViewBuilder
  private var shareControls: some View {
    if let url = store.shareURL {
      ShareLink(item: url, subject: Text("نتيجتي في بوصلة سوريا")) {
        Label("شارك رابط النتيجة", systemImage: "square.and.arrow.up")
      }
    } else {
      Button {
        store.send(.shareTapped)
      } label: {
        HStack {
          Label("إنشاء رابط للنتيجة", systemImage: "link")
          if store.shareBusy {
            Spacer()
            ProgressView()
          }
        }
      }
      .disabled(store.shareBusy)
    }
  }

  /// Signed in: save the run on this account or take it off. Signed out, in a
  /// build that can sign in: say where, since sign-in lives in Settings.
  @ViewBuilder
  private func accountControls(_ run: CompassRun) -> some View {
    let saved = run.isSaved(on: store.account)
    if store.account != nil {
      Section {
        Button(role: !saved ? nil : .destructive) {
          store.send(!saved ? .saveToAccountTapped : .removeFromAccountTapped)
        } label: {
          HStack {
            if !saved {
              Label("احفظ النتيجة في حسابي", systemImage: "square.and.arrow.down")
            } else {
              Label("إزالة النتيجة من حسابي", systemImage: "trash")
            }
            if store.accountBusy {
              Spacer()
              ProgressView()
            }
          }
        }
        .disabled(store.accountBusy)
      } footer: {
        Text(!saved ? "احفظها لمتابعتها ومراجعتها لاحقاً من حسابك." : "محفوظة في حسابك. اختر الإزالة لحذفها.")
      }
    } else if GoogleOAuth.configured != nil {
      Section {
        Label("سجّل الدخول من الإعدادات لتحفظ نتيجتك في حسابك.", systemImage: "person.crop.circle")
          .foregroundStyle(.secondary)
      }
    }
  }

  private struct CardKey: Equatable {
    let answers: AnswerMap
    let spectrum: String?
  }

  @MainActor
  private func renderCard() {
    let outcome = outcome
    let card = CompassShareCard(spectrum: outcome.spectrum, axes: outcome.scores.axes)
      .frame(width: 380)
      .padding(24)
      .background(Color(.systemBackground))
      .environment(\.layoutDirection, .rightToLeft)
      .environment(\.colorScheme, colorScheme)
    let renderer = ImageRenderer(content: card)
    renderer.scale = 3
    cardImage = renderer.uiImage.map { Image(uiImage: $0) }
  }
}

private struct SpectrumCard: View {
  let spectrum: CompassData.Spectrum?

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      Text("طيفك السياسي").font(.caption).foregroundStyle(.secondary)
      if let spectrum {
        Label(spectrum.name, systemImage: CompassSymbols.spectrum(spectrum.icon))
          .font(.title2.bold())
          .foregroundStyle(.tint)
        Text(spectrum.short)
        Text("لمحة تاريخية").font(.caption.weight(.medium)).foregroundStyle(.secondary).padding(.top, 4)
        Text(spectrum.factoid).font(.footnote).foregroundStyle(.secondary)
        if !spectrum.stances.isEmpty {
          Text("مواقفك الأساسية").font(.caption.weight(.medium)).foregroundStyle(.secondary).padding(.top, 4)
          ForEach(spectrum.stances, id: \.self) { stance in
            Label(stance, systemImage: "checkmark").font(.subheadline)
          }
        }
      } else {
        Text("أجب عن مزيد من العبارات لتظهر نتيجتك.").foregroundStyle(.secondary)
      }
    }
    .padding(.vertical, 6)
  }
}

/// One axis as the website draws it: the pole labels at each physical end,
/// the value in the middle, and a fill from the centre toward the person's
/// side. The physical sides follow the website (`AXIS_MIRRORED`), so the
/// block is laid out left to right inside the right-to-left app.
struct CompassAxisBar: View {
  let axis: CompassData.Axis
  let value: Double?

  var body: some View {
    let fill = CompassMath.axisFill(value ?? 0, mirrored: axis.mirrored)
    VStack(spacing: 6) {
      HStack {
        Text(axis.mirrored ? axis.right : axis.left).lineLimit(1)
        Spacer()
        Text(value.map(CompassMath.signed) ?? "غير متاح")
          .font(.caption.monospacedDigit())
          .foregroundStyle(.tint)
        Spacer()
        Text(axis.mirrored ? axis.left : axis.right).lineLimit(1)
      }
      .font(.caption.weight(.medium))
      GeometryReader { proxy in
        let width = proxy.size.width
        ZStack(alignment: .leading) {
          Capsule().fill(Color(.tertiarySystemFill))
          if value != nil, fill.width > 0 {
            Capsule()
              .fill(Color.accentColor)
              .frame(width: width * fill.width)
              .offset(x: width * fill.start)
          }
          Rectangle().fill(Color(.separator)).frame(width: 1).offset(x: width / 2)
        }
      }
      .frame(height: 8)
    }
    .environment(\.layoutDirection, .leftToRight)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(axis.name)
    .accessibilityValue(value.map { "\(Int(($0 * 100).rounded()))% نحو \($0 >= 0 ? axis.right : axis.left)" } ?? "بلا إجابة")
  }
}

/// The foreign-alignment tally: each bloc's share of the positive weight.
private struct AlignmentBars: View {
  let align: [String: Double]

  private let blocs: [(id: String, label: String, powers: String, color: Color)] = [
    ("west", "غربي", "أمريكا · أوروبا", .blue),
    ("gulf", "خليجي", "السعودية · الخليج", .green),
    ("turkish", "تركي", "تركيا · قطر", .red),
    ("east", "شرقي", "إيران · الصين · روسيا", .purple),
    ("neutral", "حياد", "غير منحاز", .gray)
  ]

  var body: some View {
    let values = blocs.map { max(0, align[$0.id] ?? 0) }
    let total = values.reduce(0, +)
    let maximum = max(values.max() ?? 0, 1)
    VStack(alignment: .leading, spacing: 10) {
      if total > 0, let top = values.indices.max(by: { values[$0] < values[$1] }) {
        Text("توجّهك الأبرز: \(blocs[top].label) (\(CompassMath.percent(values[top], of: total))%)")
          .font(.subheadline.weight(.semibold))
      }
      ForEach(Array(blocs.enumerated()), id: \.element.id) { index, bloc in
        HStack(spacing: 8) {
          VStack(alignment: .leading, spacing: 0) {
            Text(bloc.label).font(.caption.weight(.medium))
            Text(bloc.powers).font(.caption2).foregroundStyle(.secondary)
          }
          .frame(width: 110, alignment: .leading)
          GeometryReader { proxy in
            ZStack(alignment: .leading) {
              Capsule().fill(Color(.tertiarySystemFill))
              Capsule().fill(bloc.color).frame(width: proxy.size.width * values[index] / maximum)
            }
          }
          .frame(height: 8)
          Text("\(CompassMath.percent(values[index], of: total))%")
            .font(.caption.bold().monospacedDigit())
            .frame(minWidth: 36, alignment: .trailing)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(bloc.label)
        .accessibilityValue("\(CompassMath.percent(values[index], of: total))%")
      }
    }
    .padding(.vertical, 4)
  }
}

/// The square the website draws: centralised (physical right) and
/// decentralised, civil liberty (top) and authoritarian (bottom), with the
/// person's point once both axes have an answer. At accessibility text sizes
/// the pole labels do not fit inside the square, so they move under it.
private struct PoliticalPlane: View {
  let x: Double?
  let y: Double?
  @Environment(\.dynamicTypeSize) private var typeSize

  private static let poles = (top: "تحرّرية/مدنية", bottom: "سلطوية", left: "لامركزي/فدرالي", right: "مركزي/وحدوي")

  var body: some View {
    let point = CompassMath.planePoint(centralFederal: x, authLib: y)
    let inside = !typeSize.isAccessibilitySize
    VStack(spacing: 8) {
      GeometryReader { proxy in
        let size = proxy.size.width
        ZStack {
          RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color(.tertiarySystemFill))
          Path { path in
            path.move(to: CGPoint(x: size / 2, y: 0))
            path.addLine(to: CGPoint(x: size / 2, y: size))
            path.move(to: CGPoint(x: 0, y: size / 2))
            path.addLine(to: CGPoint(x: size, y: size / 2))
          }
          .stroke(Color(.separator))
          if let point {
            Circle()
              .fill(Color.accentColor)
              .frame(width: 16, height: 16)
              .overlay(Circle().stroke(.white, lineWidth: 2))
              .overlay(alignment: .top) {
                // Sits just above the dot at any text size.
                Text("أنت").font(.caption2.bold()).foregroundStyle(.tint).fixedSize()
                  .alignmentGuide(.top) { $0[.bottom] + 2 }
              }
              .position(x: min(max(point.x * size, 8), size - 8), y: min(max(point.y * size, 8), size - 8))
          }
        }
        .overlay(alignment: .top) {
          if inside {
            edgeLabel(Self.poles.top)
          }
        }
        .overlay(alignment: .bottom) {
          if inside {
            edgeLabel(Self.poles.bottom)
          }
        }
        .overlay(alignment: .leading) {
          if inside {
            edgeLabel(Self.poles.left)
          }
        }
        .overlay(alignment: .trailing) {
          if inside {
            edgeLabel(Self.poles.right)
          }
        }
      }
      .aspectRatio(1, contentMode: .fit)
      // A square as wide as the row would fill an iPad screen.
      .frame(maxWidth: 320)
      .environment(\.layoutDirection, .leftToRight)
      if !inside {
        VStack(alignment: .leading, spacing: 2) {
          Text("أعلى: \(Self.poles.top)")
          Text("أسفل: \(Self.poles.bottom)")
          Text("يمين: \(Self.poles.right)")
          Text("يسار: \(Self.poles.left)")
        }
        .font(.caption2)
        .foregroundStyle(.secondary)
        .frame(maxWidth: .infinity, alignment: .leading)
      }
    }
    .frame(maxWidth: .infinity)
    .padding(.vertical, 8)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("موقعك على الساحة السياسية")
    .accessibilityValue(spokenPosition)
  }

  /// Names the pole each axis leans to, as the axis bars do.
  private var spokenPosition: String {
    guard let x, let y else { return "بلا إجابة" }
    let horizontal = "\(Int((abs(x) * 100).rounded()))% نحو \(x >= 0 ? Self.poles.left : Self.poles.right)"
    let vertical = "\(Int((abs(y) * 100).rounded()))% نحو \(y >= 0 ? Self.poles.top : Self.poles.bottom)"
    return "\(horizontal)، \(vertical)"
  }

  private func edgeLabel(_ text: String) -> some View {
    Text(text).font(.caption2).foregroundStyle(.secondary).padding(4)
  }
}
