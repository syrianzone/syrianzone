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
          Image(systemName: "safari.fill").font(.largeTitle).foregroundStyle(.tint)
          Text("اكتشف موقعك السياسي").font(.title2.bold())
          Text("أجب عن عبارات في أحد عشر محوراً، من الحريات والدين إلى المركزية والعدالة الانتقالية. لا توجد إجابة صحيحة أو خاطئة، وتُحسب نتيجتك على جهازك.")
            .foregroundStyle(.secondary)
        }
        .padding(.vertical, 6)
      }

      if let progress = store.progress, !progress.answers.isEmpty {
        Section {
          Button {
            store.send(.resumeTapped)
          } label: {
            Label("أكمل الاختبار (\(progress.answers.count) إجابة · \(progress.version.label))", systemImage: "play.circle.fill")
          }
        }
      }

      Section("طول الاختبار") {
        ForEach(QuizVersion.allCases) { version in
          Button {
            store.send(.versionSelected(version))
          } label: {
            HStack {
              Image(systemName: version.systemImage).foregroundStyle(.tint).frame(width: 28)
              VStack(alignment: .leading) {
                Text(version.label).font(.body.weight(.medium))
                Text("\(CompassEngine.shared.total(version)) عبارة").font(.caption).foregroundStyle(.secondary)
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
      }

      Section {
        Button {
          store.send(.startTapped)
        } label: {
          Text("ابدأ الاختبار").bold().frame(maxWidth: .infinity)
        }
      }

      // The website's only link to its chart maker is on the compass page.
      if let url = Site.url("/alignment") {
        Section {
          Link(destination: url) {
            Label("صمّم بوصلتك", systemImage: "pencil.and.ruler")
          }
        }
      }

      if !store.runs.isEmpty {
        Section {
          ForEach(store.runs) { run in
            Button {
              store.send(.runSelected(run.id))
            } label: {
              SavedRunRow(run: run, spectra: store.spectra, figures: store.figures)
            }
            .foregroundStyle(.primary)
          }
          .onDelete { store.send(.deleteRuns($0)) }
        } header: {
          Text("نتائجك السابقة")
        } footer: {
          Button("احذف تقدّمي ونتائجي", role: .destructive) { store.send(.deleteAllTapped) }
            .font(.footnote)
        }
      }

      if let message = store.message {
        Section { Text(message).foregroundStyle(.red) }
      }
    }
  }
}

private struct SavedRunRow: View {
  let run: CompassRun
  let spectra: [CompassData.Spectrum]
  let figures: [CompassData.Figure]

  var body: some View {
    let outcome = CompassOutcome(version: run.version, answers: run.answers, spectra: spectra, figures: figures)
    HStack {
      Image(systemName: CompassSymbols.spectrum(outcome.spectrum?.icon)).foregroundStyle(.tint).frame(width: 28)
      VStack(alignment: .leading, spacing: 2) {
        Text(outcome.spectrum?.name ?? "—").font(.body.weight(.medium))
        Text("\(run.version.label) · \(run.createdAt.formatted(date: .abbreviated, time: .shortened))")
          .font(.caption)
          .foregroundStyle(.secondary)
      }
    }
  }
}

// MARK: - Quiz

private struct CompassQuizView: View {
  let store: StoreOf<CompassFeature>

  private let options: [(value: Int, label: String)] = [
    (2, "أوافق بشدة"),
    (1, "أوافق"),
    (0, "محايد"),
    (-1, "أعارض"),
    (-2, "أعارض بشدة")
  ]

  var body: some View {
    let items = store.items
    ScrollView {
      VStack(alignment: .leading, spacing: 20) {
        VStack(alignment: .leading, spacing: 6) {
          ProgressView(value: Double(store.index + 1), total: Double(max(items.count, 1)))
            .accessibilityLabel("تقدّم الاختبار")
          Text("\(store.index + 1) من \(items.count)")
            .font(.caption.monospacedDigit())
            .foregroundStyle(.secondary)
        }

        if let item = store.currentItem {
          Pill(text: item.label)
          Text(item.text)
            .font(.title3.weight(.semibold))
            .fixedSize(horizontal: false, vertical: true)
            .id(item.key)

          VStack(spacing: 10) {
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
                .background(selected ? Color.accentColor.opacity(0.15) : Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
              }
              .foregroundStyle(.primary)
              .accessibilityAddTraits(selected ? .isSelected : [])
            }
          }
        }

        HStack {
          Button("السابق", systemImage: "chevron.right") { store.send(.previousTapped) }
            .keyboardShortcut(.rightArrow, modifiers: [])
            .disabled(store.index == 0)
          Spacer()
          Button(store.index == items.count - 1 ? "النتيجة" : "تخطَّ", systemImage: "chevron.left") {
            store.send(.nextTapped)
          }
          .keyboardShortcut(.leftArrow, modifiers: [])
          .labelStyle(.titleAndIcon)
        }
        .font(.subheadline)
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
