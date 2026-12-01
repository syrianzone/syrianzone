import ComposableArchitecture
import SwiftUI

// MARK: - Result

struct CompassResultView: View {
  let store: StoreOf<CompassFeature>
  let version: QuizVersion
  let answers: AnswerMap
  /// The stored run; nil for a run someone else shared.
  let run: CompassRun?

  var body: some View {
    let outcome = CompassOutcome(version: version, answers: answers, spectra: store.spectra, figures: store.figures)
    List {
      Section {
        SpectrumCard(spectrum: outcome.spectrum)
      }

      if !store.figures.isEmpty, let top = outcome.topFigure {
        Section("أقرب شخصية إليك") {
          if outcome.hasStrongMatch {
            LabeledContent(top.figure.name, value: "\(Int((top.score * 100).rounded()))%")
          } else {
            Text("لا توجد شخصية قريبة بدرجة كافية (أقوى توافق \(Int((top.score * 100).rounded()))%). إجاباتك قد تكون متضاربة أو خارج التجمعات المعروفة.")
              .font(.footnote)
              .foregroundStyle(.secondary)
          }
        }
      }

      Section("موقعك على المحاور") {
        ForEach(CompassEngine.shared.data.axes) { axis in
          AxisBar(axis: axis, value: outcome.scores.axes[axis.id] ?? nil)
        }
      }

      Section("توجّهك الخارجي") {
        AlignmentBars(align: outcome.scores.align)
      }

      Section {
        PoliticalPlane(
          x: outcome.scores.axes["central_federal"] ?? nil,
          y: outcome.scores.axes["auth_lib"] ?? nil
        )
      } header: {
        Text("موقعك على الساحة")
      } footer: {
        Text("مركزي/لامركزي × سلطوية/حرية مدنية.")
      }

      Section("إحصاءات") {
        LabeledContent("درجة الاتساق", value: "\(Int((outcome.consistency * 100).rounded()))%")
        LabeledContent("الأسئلة المُجابة", value: "\(outcome.answered) / \(outcome.total)")
        if let strongest = outcome.strongestAxis {
          LabeledContent("أقوى محور", value: strongest.axis.name)
        }
      }

      Section {
        shareControls
      }

      if let run {
        Section {
          Toggle(isOn: Binding(get: { run.statsToken != nil }, set: { store.send(.statsToggled($0)) })) {
            VStack(alignment: .leading, spacing: 2) {
              Text("شارك نتيجتي في الإحصاءات المجهولة")
              Text("بلا حساب ولا اسم. يمكنك سحبها في أي وقت.")
                .font(.caption)
                .foregroundStyle(.secondary)
            }
          }
          .disabled(store.statsBusy)
        }
      }

      if let message = store.message {
        Section { Text(message).foregroundStyle(.red) }
      }

      Section {
        Button(run == nil ? "خُض الاختبار بنفسك" : "عودة", systemImage: "arrow.uturn.backward") {
          store.send(.backToIntroTapped)
        }
      }
    }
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
          Label("مشاركة النتيجة", systemImage: "link")
          if store.shareBusy {
            Spacer(); ProgressView()
          }
        }
      }
      .disabled(store.shareBusy)
    }
  }
}

private struct SpectrumCard: View {
  let spectrum: CompassData.Spectrum?

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      Text("طيفك السياسي").font(.caption).foregroundStyle(.secondary)
      if let spectrum {
        Label(spectrum.name, systemImage: CompassSymbols.spectrum(spectrum.icon))
          .font(.title2.bold())
          .foregroundStyle(.tint)
        Text(spectrum.short)
        if !spectrum.stances.isEmpty {
          Text("مواقفك الأساسية").font(.caption.weight(.medium)).foregroundStyle(.secondary)
          ForEach(spectrum.stances, id: \.self) { stance in
            Label(stance, systemImage: "checkmark").font(.subheadline)
          }
        }
        Text("لمحة تاريخية").font(.caption.weight(.medium)).foregroundStyle(.secondary)
        Text(spectrum.factoid).font(.footnote).foregroundStyle(.secondary)
      } else {
        Text("أجب عن مزيد من العبارات لتظهر نتيجتك.").foregroundStyle(.secondary)
      }
    }
    .padding(.vertical, 6)
  }
}

/// One axis as the web draws it: the pole labels at each physical end, the
/// value in the middle, and a fill from the centre toward the person's side.
/// Physical sides follow the web (`AXIS_MIRRORED`), so the block is laid out
/// left-to-right inside the RTL app.
private struct AxisBar: View {
  let axis: CompassData.Axis
  let value: Double?

  var body: some View {
    let rightLabel = axis.mirrored ? axis.left : axis.right
    let leftLabel = axis.mirrored ? axis.right : axis.left
    let v = value ?? 0
    let fraction = min(abs(v), 1) / 2
    let fillOnLeft = (v >= 0) == axis.mirrored

    VStack(spacing: 6) {
      HStack {
        Text(leftLabel).lineLimit(1)
        Spacer()
        Text(value.map { String(format: "%+.2f", $0) } ?? "—")
          .font(.caption.monospacedDigit())
          .foregroundStyle(.tint)
          .environment(\.layoutDirection, .leftToRight)
        Spacer()
        Text(rightLabel).lineLimit(1)
      }
      .font(.caption.weight(.medium))
      GeometryReader { proxy in
        let width = proxy.size.width
        ZStack(alignment: .leading) {
          Capsule().fill(Color(.tertiarySystemFill))
          if value != nil, fraction > 0 {
            Capsule()
              .fill(Color.accentColor)
              .frame(width: width * fraction)
              .offset(x: fillOnLeft ? width / 2 - width * fraction : width / 2)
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
        Text("توجّهك الأبرز: \(blocs[top].label) (\(Int((values[top] / total * 100).rounded()))%)")
          .font(.subheadline.weight(.semibold))
      } else {
        Text("لم تُجب عن أسئلة التحالف الخارجي.").font(.footnote).foregroundStyle(.secondary)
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
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(bloc.label)
        .accessibilityValue(total > 0 ? "\(Int((values[index] / total * 100).rounded()))%" : "صفر")
      }
    }
    .padding(.vertical, 4)
  }
}

/// The square the web draws: centralised (physical right) ↔ decentralised,
/// civil liberty (top) ↔ authoritarian (bottom), with the person's point.
private struct PoliticalPlane: View {
  let x: Double?
  let y: Double?

  var body: some View {
    VStack(spacing: 4) {
      Text("تحرّرية/مدنية").font(.caption2).foregroundStyle(.secondary)
      HStack(spacing: 4) {
        Text("لامركزي").font(.caption2).foregroundStyle(.secondary)
        GeometryReader { proxy in
          let size = proxy.size.width
          ZStack {
            RoundedRectangle(cornerRadius: 8).fill(Color(.tertiarySystemFill))
            Path { path in
              path.move(to: CGPoint(x: size / 2, y: 0)); path.addLine(to: CGPoint(x: size / 2, y: size))
              path.move(to: CGPoint(x: 0, y: size / 2)); path.addLine(to: CGPoint(x: size, y: size / 2))
            }
            .stroke(Color(.separator))
            if x != nil || y != nil {
              // As the web's CompassCanvas: left = (1 − x) / 2, so federal (+1)
              // sits on the physical left and centralised on the right;
              // top = 1 − (y + 1) / 2, civil liberty (+1) at the top.
              let px = CGFloat(1 - (x ?? 0)) / 2 * size
              let py = CGFloat(1 - ((y ?? 0) + 1) / 2) * size
              Circle().fill(Color.accentColor).frame(width: 16, height: 16)
                .overlay(Circle().stroke(.white, lineWidth: 2))
                .position(x: min(max(px, 8), size - 8), y: min(max(py, 8), size - 8))
            }
          }
        }
        .aspectRatio(1, contentMode: .fit)
        Text("مركزي").font(.caption2).foregroundStyle(.secondary)
      }
      // A square as wide as the row would fill an iPad screen.
      .frame(maxWidth: 360)
      .frame(maxWidth: .infinity)
      Text("سلطوية").font(.caption2).foregroundStyle(.secondary)
    }
    .environment(\.layoutDirection, .leftToRight)
    .padding(.vertical, 8)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("موقعك على الساحة السياسية")
    .accessibilityValue("المحور الأفقي \(Int(((x ?? 0) * 100).rounded()))%، المحور العمودي \(Int(((y ?? 0) * 100).rounded()))%")
  }
}
