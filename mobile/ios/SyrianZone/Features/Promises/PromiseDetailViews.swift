import SwiftUI

// The sections of one promise's page, in the order the website shows them.
//
// NOTE: a localized `Text` isolates each interpolated value from the text
// around it. A line that opens with a mark or a date (`#tag`, `«quote»`)
// then has no Arabic of its own to take its direction from, and is laid out
// left to right with the mark on the wrong side. Such lines are `verbatim`.

/// The state, the title and the tags.
struct PromiseHeader: View {
  let promise: PromiseDetail

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      PromiseStatePill(state: promise.state, keptLate: promise.keptLate)
      Text(promise.title).font(.title3.bold())
      if !promise.tags.isEmpty {
        FlowLayout(spacing: 8) {
          ForEach(promise.tags, id: \.self) { tag in
            Text(verbatim: "#\(tag)").font(.caption).foregroundStyle(.secondary)
          }
        }
      }
    }
    .padding(.vertical, 4)
  }
}

/// The big number, what it counts, and the two dates it runs between.
struct PromiseCounterView: View {
  let promise: PromiseDetail

  var body: some View {
    let counter = PromiseCounter(mode: promise.counter.mode.rawValue, value: promise.counter.value, state: promise.state)
    VStack(spacing: 4) {
      if let numeral = counter.numeral {
        Text(numeral)
          .font(.system(size: 56, weight: .black, design: .rounded).monospacedDigit())
          .foregroundStyle(PromiseState.isOpen(promise.state) ? PromiseState.color(promise.state) : Color.secondary)
          .environment(\.layoutDirection, .leftToRight)
      }
      Text(counter.calendarCaption(deadlineDate: promise.deadlineDate, statementDate: promise.statementDate) ?? counter.caption)
        .font(.subheadline.weight(.medium))
      Text(dates).font(.caption)
    }
    .foregroundStyle(.secondary)
    .multilineTextAlignment(.center)
    .frame(maxWidth: .infinity)
    .padding(.vertical, 8)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("\(counter.sentence)، \(dates)")
  }

  private var dates: String {
    let made = "أُطلق في \(PromiseText.date(promise.statementDate))"
    return promise.deadlineDate.map { "\(made) · الموعد \(PromiseText.date($0))" } ?? made
  }
}

/// Everyone who made the promise, each with a link to their CV and X account.
struct PromiseSpeakers: View {
  let promise: PromiseDetail

  var body: some View {
    let speaker = promise.speaker
    row(name: speaker.name, title: speaker.title, image: speaker.image, slug: speaker.officialSlug, handle: promise.speakerXHandle)
    ForEach(promise.coSpeakers, id: \.id) { speaker in
      row(name: speaker.name, title: speaker.title, image: speaker.image, slug: speaker.officialSlug, handle: speaker.xHandle)
    }
  }

  @ViewBuilder
  private func row(name: String, title: String?, image: String?, slug: String?, handle: String?) -> some View {
    let person = ItemRow(title: name, subtitle: title, imageURL: Site.url(image), systemImage: "person.fill")
    if let slug = slug.nonEmpty {
      NavigationLink(state: Route.State.cv(CVDetailFeature.State(slug: slug, name: name))) { person }
    } else {
      person
    }
    if let handle = handle.nonEmpty, let url = URL(string: "https://x.com/\(handle)") {
      Link(destination: url) {
        LabeledContent("حساب \(name) على إكس") {
          Text("@\(handle)").environment(\.layoutDirection, .leftToRight)
        }
      }
    }
  }
}

/// The promise in the speaker's words, with where and when it was said.
struct PromiseQuote: View {
  let promise: PromiseDetail

  var body: some View {
    Text(verbatim: "«\(promise.quote)»")
    Text(origin).font(.footnote).foregroundStyle(.secondary)
    if let summary = promise.summary.nonEmpty {
      Text(summary).foregroundStyle(.secondary)
    }
  }

  private var origin: String {
    let names = ([promise.speaker.name] + promise.coSpeakers.map(\.name)).joined(separator: " و")
    var parts = [names, PromiseText.medium(promise.statementVenue), PromiseText.date(promise.statementDate)]
    if !promise.quoteIsVerbatim {
      parts.append("(بتصرّف)")
    }
    return parts.joined(separator: " · ")
  }
}

/// The speaker's wording beside the date the counter uses, and how one
/// became the other.
struct PromiseDeadline: View {
  let promise: PromiseDetail

  var body: some View {
    fact(
      promise.coSpeakers.isEmpty ? "كما ورد على لسانه" : "كما ورد على لسانهم",
      promise.deadlineWording.nonEmpty.map { "«\($0)»" } ?? "لم يُذكر موعد"
    )
    fact(
      "التاريخ المعتمد في العداد",
      promise.deadlineDate.map { PromiseText.date($0) } ?? "لا يوجد، نعدّ الأيام منذ إطلاقه"
    )
    if promise.postponedCount > 0, let original = promise.originalDeadlineDate {
      fact("الموعد الأصلي قبل التأجيل", postponed(from: original))
    }
    InfoRow("تاريخ الحكم", promise.resolvedAt.map { PromiseText.date($0) })
    if let reasoning = promise.deadlineReasoning.nonEmpty {
      Text(reasoning).font(.footnote).foregroundStyle(.secondary)
    }
  }

  private func postponed(from original: String) -> String {
    let wording = promise.originalDeadlineWording.nonEmpty.map { " («\($0)»)" } ?? ""
    let times = promise.postponedCount == 1 ? "مرة واحدة" : "\(promise.postponedCount) مرات"
    return "\(PromiseText.date(original))\(wording) · تأجّل \(times)"
  }

  /// A title over its value: the wordings are too long to sit side by side.
  private func fact(_ title: String, _ value: String) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(title).font(.caption).foregroundStyle(.secondary)
      Text(value)
    }
    .accessibilityElement(children: .combine)
  }
}

/// Progress towards a measurable target. Until a sourced reading exists only
/// the target is named, so a promise never shows 0% by default.
struct PromiseTargetView: View {
  let target: PromiseDetail.TargetPayload

  var body: some View {
    let unit = target.unit.nonEmpty.map { " \($0)" } ?? ""
    let baseline = target.baseline.map { "نقطة البداية: \(PromiseText.number($0))\(unit)" }
    if let percent = target.percent, let current = target.current {
      VStack(alignment: .leading, spacing: 8) {
        HStack {
          Text("\(PromiseText.number(current)) من \(PromiseText.number(target.value))\(unit)")
          Spacer()
          Text("\(percent)%").bold()
        }
        .font(.subheadline.monospacedDigit())
        ProgressView(value: Double(min(max(percent, 0), 100)), total: 100)
          .accessibilityLabel("نسبة الإنجاز نحو الهدف")
        Text(
          [baseline.map { $0 + (target.baselineNote.nonEmpty.map { " (\($0))" } ?? "") }, "آخر قراءة: \(PromiseText.date(target.currentOn))"]
            .compactMap(\.self)
            .joined(separator: " · ")
        )
        .font(.caption)
        .foregroundStyle(.secondary)
      }
      .accessibilityElement(children: .combine)
    } else {
      Text((["الهدف: \(PromiseText.number(target.value))\(unit)", baseline].compactMap(\.self) + ["لا توجد قراءة تقدّم موثّقة بعد."]).joined(separator: " · "))
        .foregroundStyle(.secondary)
    }
  }
}

/// "Will it be kept?": a one-tap public poll and its tally. Voting closes
/// once an editor sets a verdict.
struct PromiseVotesView: View {
  let votes: PromiseTally
  let open: Bool
  /// This device's answer, if it gave one.
  let mine: Bool?
  let isVoting: Bool
  let error: String?
  let cast: (Bool) -> Void

  var body: some View {
    if open {
      HStack(spacing: 12) {
        answer("سيتحقق", symbol: "hand.thumbsup", believes: true)
        answer("لن يتحقق", symbol: "hand.thumbsdown", believes: false)
      }
      .controlSize(.large)
      .disabled(isVoting)
      .sensoryFeedback(.success, trigger: mine)
    } else {
      Text(votes.total > 0 ? "أُغلق التصويت بعد حسم الوعد، وهذه نتيجته النهائية:" : "أُغلق التصويت بعد حسم الوعد، ولم يصوّت أحد قبل ذلك.")
        .font(.footnote)
        .foregroundStyle(.secondary)
    }
    if let error {
      Text(error).font(.caption).foregroundStyle(.red)
    }
    if votes.total > 0 {
      VStack(spacing: 8) {
        ProgressView(value: Double(votes.yes), total: Double(votes.total))
        HStack {
          Text("سيتحقق: \(votes.yes) (\(votes.yesPercent)%)")
          Spacer()
          Text("لن يتحقق: \(votes.no)")
        }
        .font(.caption.monospacedDigit())
        .foregroundStyle(.secondary)
      }
      .accessibilityElement(children: .ignore)
      .accessibilityLabel("سيتحقق: \(votes.yes)، لن يتحقق: \(votes.no)")
    } else if open {
      Text("كن أول من يصوّت.").font(.footnote).foregroundStyle(.secondary)
    }
  }

  /// The chosen answer is the filled button.
  @ViewBuilder
  private func answer(_ title: String, symbol: String, believes: Bool) -> some View {
    let button = Button {
      cast(believes)
    } label: {
      Label(title, systemImage: symbol).frame(maxWidth: .infinity)
    }
    .accessibilityAddTraits(mine == believes ? .isSelected : [])
    if mine == believes {
      button.buttonStyle(.borderedProminent)
    } else {
      button.buttonStyle(.bordered)
    }
  }
}

/// The public change log, oldest first, opening with the statement itself.
/// Every change of status and every progress reading carries its source.
struct PromiseTimeline: View {
  let promise: PromiseDetail

  var body: some View {
    let unit = promise.target?.unit.nonEmpty.map { " \($0)" } ?? ""
    VStack(alignment: .leading, spacing: 4) {
      Text(PromiseText.date(promise.statementDate)).font(.caption).foregroundStyle(.secondary)
      Text("أُطلق الوعد").font(.body.weight(.semibold))
      Text(PromiseText.medium(promise.statementVenue)).font(.subheadline).foregroundStyle(.secondary)
    }
    .accessibilityElement(children: .combine)

    ForEach(promise.updates, id: \.id) { update in
      VStack(alignment: .leading, spacing: 8) {
        Text(verbatim: "\(PromiseText.date(update.happenedOn)) · \(PromiseText.updateType(update._type))")
          .font(.caption)
          .foregroundStyle(.secondary)
        if update._type == "status_change", let status = update.statusTo {
          HStack(spacing: 8) {
            if let previous = update.statusFrom {
              PromiseStatePill(state: previous)
            }
            Image(systemName: "arrow.forward").font(.caption).foregroundStyle(.secondary).accessibilityLabel("إلى")
            PromiseStatePill(state: status)
          }
        }
        if update._type == "progress", let value = update.value {
          Text("القراءة: \(PromiseText.number(value))\(unit)").font(.body.weight(.semibold))
        }
        if let body = update.body.nonEmpty {
          Text(body)
        }
        PromiseLinks(links: [
          (title: "المصدر", symbol: "arrow.up.forward.square", url: update.sourceUrl),
          (title: "نسخة مؤرشفة", symbol: "archivebox", url: update.archiveUrl)
        ])
      }
      .padding(.vertical, 2)
    }
  }
}

/// One place the promise was said or reported.
struct PromiseSourceRow: View {
  let source: PromiseDetail.SourcesPayloadPayload

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      Text(source.outlet.nonEmpty ?? URL(string: source.url)?.host() ?? source.url).font(.body.weight(.medium))
      FlowLayout(spacing: 8) {
        Pill(text: PromiseText.medium(source._type), color: .gray)
        if source.isPrimary {
          Pill(text: "المصدر الأساسي")
        }
        if let date = source.publishedDate {
          Text(PromiseText.date(date)).font(.caption).foregroundStyle(.secondary)
        }
      }
      PromiseLinks(links: [
        (
          title: "فتح المصدر" + (source.videoTimestamp.nonEmpty.map { " (عند الدقيقة \($0))" } ?? ""),
          symbol: "arrow.up.forward.square",
          url: source.url
        ),
        (title: "نسخة مؤرشفة", symbol: "archivebox", url: source.archiveUrl),
        (title: "لقطة شاشة", symbol: "photo", url: source.screenshotUrl)
      ])
    }
    .padding(.vertical, 2)
  }
}

/// The web links of a source or an update, each its own button in the row.
private struct PromiseLinks: View {
  let links: [(title: String, symbol: String, url: String?)]

  var body: some View {
    FlowLayout(spacing: 16) {
      ForEach(links, id: \.title) { link in
        // Only web links open: a link on a promise can come from a visitor.
        if let url = Site.url(link.url), ["http", "https"].contains(url.scheme?.lowercased() ?? "") {
          Link(destination: url) {
            Label(link.title, systemImage: link.symbol).frame(minHeight: 44)
          }
        }
      }
    }
    .font(.subheadline)
    .buttonStyle(.borderless)
  }
}

/// A link to another promise: a related one, or the one this one restates.
struct PromiseLinkRow: View {
  let number: Int
  let title: String
  var state: String?
  var note: String?

  var body: some View {
    NavigationLink(state: Route.State.promise(PromiseDetailFeature.State(number: number, title: title))) {
      VStack(alignment: .leading, spacing: 4) {
        Text("الوعد رقم \(number): \(title)").lineLimit(2)
        if let note = note.nonEmpty {
          Text(note).font(.caption).foregroundStyle(.secondary)
        }
        if let state {
          PromiseStatePill(state: state)
        }
      }
    }
  }
}
