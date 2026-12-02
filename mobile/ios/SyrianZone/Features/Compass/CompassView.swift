import ComposableArchitecture
import SwiftUI

struct CompassView: View {
  @Bindable var store: StoreOf<CompassFeature>

  var body: some View {
    Group {
      switch store.phase {
      case .intro:
        if store.loadingShared {
          ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
          CompassIntroView(store: store)
        }
      case .quiz:
        CompassQuizView(store: store)
      case .result(let run):
        CompassResultView(store: store, version: run.version, answers: run.answers, run: run)
      case .shared(let run):
        CompassResultView(store: store, version: run.version, answers: run.answers, run: nil)
      case .account(let run):
        CompassResultView(store: store, version: run.version, answers: run.answers, run: nil, backTitle: "رجوع")
      }
    }
    .navigationTitle("بوصلة سوريا")
    .navigationBarTitleDisplayMode(.inline)
    .alert($store.scope(state: \.alert, action: \.alert))
    .task { await store.send(.task).finish() }
  }
}

// MARK: - Intro

private struct CompassIntroView: View {
  let store: StoreOf<CompassFeature>

  var body: some View {
    List {
      Section {
        VStack(alignment: .leading, spacing: 8) {
          Image(systemName: "safari.fill").font(.largeTitle).foregroundStyle(.tint).accessibilityHidden(true)
          Text("اكتشف موقعك السياسي على أحد عشر محوراً، وأقرب التوجّهات والشخصيات إليك.")
            .font(.title3.weight(.semibold))
        }
        .padding(.vertical, 6)
        NavigationLink(state: Route.State.compassStats(CompassStatsFeature.State())) {
          Label("إحصاءات عامة", systemImage: "chart.bar.fill")
        }
        // The website's only link to /alignment, which has no native screen.
        Link(destination: Site.url("/alignment")!) {
          Label("صمّم بوصلتك", systemImage: "pencil.and.ruler")
        }
      }

      if let progress = store.progress, !progress.answers.isEmpty {
        Section("لديك اختبار محفوظ (\(progress.answers.count) إجابة).") {
          Button("تابع من حيث توقّفت", systemImage: "play.circle.fill") { store.send(.resumeTapped) }
          Button("ابدأ من جديد", systemImage: "arrow.counterclockwise") { store.send(.startTapped) }
        }
      }

      Section {
        ForEach(QuizVersion.allCases) { version in
          Button {
            store.send(.versionSelected(version))
          } label: {
            HStack {
              Image(systemName: version.systemImage).foregroundStyle(.tint).frame(width: 28).accessibilityHidden(true)
              VStack(alignment: .leading) {
                Text(version.label).font(.body.weight(.medium))
                Text("\(version.duration) · \(CompassEngine.shared.total(version)) سؤالاً")
                  .font(.caption)
                  .foregroundStyle(.secondary)
              }
              Spacer()
              if store.version == version {
                Image(systemName: "checkmark").foregroundStyle(.tint)
              }
            }
          }
          .foregroundStyle(.primary)
          .accessibilityAddTraits(store.version == version ? .isSelected : [])
        }
      } header: {
        Text("اختر طول الاختبار")
      } footer: {
        Text("اختبار تعليمي لا يقيس انتساباً طائفياً ولا يُصدر أحكاماً. الحساب يجري على جهازك، ويُحفظ تقدّمك محلياً.")
      }

      Section {
        Button {
          store.send(.startTapped)
        } label: {
          Text("ابدأ الاختبار").bold().frame(maxWidth: .infinity)
        }
      }

      // As on the website: the account's rows first, then the ones only on
      // this device. Only while signed in, so a sign-out hides them at once.
      let accountRuns = store.account == nil ? [] : store.accountRuns
      if !store.runs.isEmpty || !accountRuns.isEmpty {
        let onAccount = Set(accountRuns.map(\.id))
        Section {
          ForEach(accountRuns) { run in
            Button {
              store.send(.accountRunSelected(run.id))
            } label: {
              SavedRunRow(spectrum: spectrum(run.spectrum), version: run.version, date: run.createdAt, topScore: run.topScore, onAccount: true)
            }
            .foregroundStyle(.primary)
            .swipeActions {
              Button("حذف", systemImage: "trash", role: .destructive) { store.send(.deleteAccountRunTapped(run.id)) }
            }
          }
          ForEach(store.runs.filter { $0.accountID.map { !onAccount.contains($0) } ?? true }) { run in
            let outcome = CompassOutcome(version: run.version, answers: run.answers, spectra: store.spectra, figures: store.figures)
            Button {
              store.send(.runSelected(run.id))
            } label: {
              SavedRunRow(spectrum: outcome.spectrum, version: run.version, date: run.createdAt, topScore: outcome.topFigure?.score)
            }
            .foregroundStyle(.primary)
            .swipeActions {
              Button("حذف", systemImage: "trash", role: .destructive) { store.send(.deleteRunTapped(run.id)) }
            }
          }
        } header: {
          Text("نتائجي")
        } footer: {
          VStack(alignment: .leading, spacing: 8) {
            Text(store.account == nil ? "نتائجك المحفوظة على هذا الجهاز." : "نتائجك المحفوظة في حسابك وعلى هذا الجهاز.")
            Button("احذف تقدّمي ونتائجي", role: .destructive) { store.send(.deleteAllTapped) }
          }
          .font(.footnote)
        }
      }

      if let message = store.message {
        Section { Text(message).foregroundStyle(.red) }
      }
    }
  }

  /// A spectrum by id: the server's, or the bundled one when it has gone.
  private func spectrum(_ id: String?) -> CompassData.Spectrum? {
    store.spectra.first { $0.id == id } ?? CompassEngine.shared.data.spectra.first { $0.id == id }
  }
}

/// A saved result as the website lists it: the spectrum, then the date, the
/// quiz length and the closest match.
private struct SavedRunRow: View {
  let spectrum: CompassData.Spectrum?
  let version: QuizVersion
  let date: Date?
  let topScore: Double?
  var onAccount = false

  var body: some View {
    let details = [
      date?.formatted(Date.FormatStyle(date: .abbreviated, time: .shortened).locale(Locale(identifier: "ar-u-nu-latn"))),
      version.label,
      topScore.map { "\(Int(($0 * 100).rounded()))%" }
    ]
    HStack {
      Image(systemName: CompassSymbols.spectrum(spectrum?.icon)).foregroundStyle(.tint).frame(width: 28).accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 2) {
        Text(spectrum?.name ?? "نتيجة بلا طيف").font(.body.weight(.medium)).lineLimit(2)
        Text(details.compactMap(\.self).joined(separator: " · ")).font(.caption).foregroundStyle(.secondary).lineLimit(1)
      }
      Spacer()
      if onAccount {
        Pill(text: "حسابي")
      }
    }
    .accessibilityElement(children: .combine)
  }
}

// MARK: - Quiz

private struct CompassQuizView: View {
  let store: StoreOf<CompassFeature>

  /// The website's order: disagreement first.
  private let options: [(value: Int, label: String)] = [
    (-2, "أعارض بشدة"),
    (-1, "أعارض"),
    (0, "محايد"),
    (1, "أوافق"),
    (2, "أوافق بشدة")
  ]

  var body: some View {
    let items = store.items
    ScrollView {
      VStack(alignment: .leading, spacing: 20) {
        VStack(alignment: .leading, spacing: 6) {
          HStack {
            Text("\(items.count { store.answers[$0.key] != nil })/\(items.count) مُجاب")
            Spacer()
            Text("\(store.index + 1) من \(items.count)")
          }
          .font(.caption.monospacedDigit())
          .foregroundStyle(.secondary)
          ProgressView(value: Double(store.index + 1), total: Double(max(items.count, 1)))
            .accessibilityLabel("تقدّم الاختبار")
        }

        if let item = store.currentItem {
          let answered = store.answers[item.key] != nil
          Pill(text: item.label)
          Text(item.text)
            .font(.title3.weight(.semibold))
            .fixedSize(horizontal: false, vertical: true)
            .id(item.key)

          VStack(spacing: 8) {
            ForEach(options, id: \.value) { option in
              let selected = store.answers[item.key] == option.value
              Button {
                store.send(.answered(option.value), animation: .snappy)
              } label: {
                HStack {
                  Text(option.label)
                  Spacer()
                  if selected {
                    Image(systemName: "checkmark.circle.fill")
                  }
                }
                .padding()
                .frame(maxWidth: .infinity)
                .background(
                  selected ? Color.accentColor.opacity(0.15) : Color(.secondarySystemBackground),
                  in: RoundedRectangle(cornerRadius: 12, style: .continuous)
                )
              }
              .foregroundStyle(.primary)
              .accessibilityAddTraits(selected ? .isSelected : [])
            }
          }
          .sensoryFeedback(.selection, trigger: store.answers[item.key])

          HStack(spacing: 12) {
            Button("السابق", systemImage: "chevron.backward") { store.send(.previousTapped) }
              .labelStyle(.iconOnly)
              .buttonStyle(.bordered)
              .keyboardShortcut(.rightArrow, modifiers: [])
              .disabled(store.index == 0)
            Button {
              store.send(.nextTapped)
            } label: {
              Label(store.index == items.count - 1 ? "عرض النتيجة" : "التالي", systemImage: "chevron.forward")
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .keyboardShortcut(.leftArrow, modifiers: [])
            .disabled(!answered)
          }
          .controlSize(.large)
        }
      }
      .padding()
      // A question and its answers read as one block, not across a wide window.
      .frame(maxWidth: 600)
      .frame(maxWidth: .infinity)
    }
    .toolbar {
      ToolbarItem(placement: .cancellationAction) {
        Button("إيقاف", systemImage: "xmark") { store.send(.backToIntroTapped) }
          .keyboardShortcut(.cancelAction)
      }
    }
  }
}

// MARK: - Labels

extension QuizVersion {
  var label: String {
    switch self {
    case .short: "قصيرة"
    case .standard: "قياسية"
    case .full: "كاملة"
    }
  }

  /// The website's estimate of the time each length takes, worded so it
  /// reads right to left (the website writes "~3 دقائق").
  var duration: String {
    switch self {
    case .short: "نحو 3 دقائق"
    case .standard: "نحو 7 دقائق"
    case .full: "نحو 15 دقيقة"
    }
  }

  var systemImage: String {
    switch self {
    case .short: "bolt.fill"
    case .standard: "timer"
    case .full: "square.stack.3d.up.fill"
    }
  }
}

enum CompassSymbols {
  /// The web names spectrum icons by their lucide name.
  static func spectrum(_ name: String?) -> String {
    switch name {
    case "Wrench": "wrench.and.screwdriver.fill"
    case "Landmark": "building.columns.fill"
    case "MoonStar": "moon.stars.fill"
    case "Flag": "flag.fill"
    case "Globe": "globe"
    case "Scale": "scale.3d"
    case "HeartHandshake": "heart.circle.fill"
    case "Puzzle": "puzzlepiece.fill"
    case "ScrollText": "scroll.fill"
    case "Shield": "shield.fill"
    default: "safari.fill"
    }
  }
}
