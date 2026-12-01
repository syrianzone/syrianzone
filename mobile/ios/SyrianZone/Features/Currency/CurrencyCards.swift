import NukeUI
import SwiftUI

// MARK: - Banknotes

/// The new and old notes, swiped through one at a time; tap a note to turn it over.
struct BanknoteGallery: View {
  @Binding var selection: CurrencyFeature.Gallery
  private let data = CurrencyData.shared

  var body: some View {
    let notes = selection == .new ? data.newDenominations : data.oldDenominations
    CurrencyCard(title: "الأوراق النقدية", systemImage: "banknote.fill") {
      Picker("الأوراق", selection: $selection) {
        Text("الجديدة").tag(CurrencyFeature.Gallery.new)
        Text("القديمة").tag(CurrencyFeature.Gallery.old)
      }
      .pickerStyle(.segmented)

      ScrollView(.horizontal, showsIndicators: false) {
        LazyHStack(spacing: 12) {
          ForEach(notes) { note in
            BanknoteCard(note: note, isNew: selection == .new)
              .containerRelativeFrame(.horizontal, count: 1, spacing: 12)
          }
        }
        .scrollTargetLayout()
      }
      .scrollTargetBehavior(.viewAligned)
      .id(selection)

      if selection == .new {
        Text(data.denominationsNoteAr).font(.caption).foregroundStyle(.secondary)
      }
    }
  }
}

struct BanknoteCard: View {
  let note: CurrencyData.Note
  let isNew: Bool
  @State private var showingBack = false

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      let picture = showingBack ? note.backImage : note.frontImage
      Color(.tertiarySystemFill)
        .aspectRatio(2.1, contentMode: .fit)
        .overlay {
          LazyImage(url: picture.flatMap { Site.url($0.path) }) { state in
            if let image = state.image {
              image.resizable().scaledToFit()
            } else {
              Text("\(note.value)").font(.largeTitle.bold()).foregroundStyle(.tertiary)
            }
          }
          .id(showingBack)
        }
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .rotation3DEffect(.degrees(showingBack ? 180 : 0), axis: (x: 0, y: 1, z: 0))
        .scaleEffect(x: showingBack ? -1 : 1)
        .onTapGesture {
          guard note.backImage != nil else { return }
          withAnimation(.spring(duration: 0.5)) { showingBack.toggle() }
        }
        .accessibilityLabel(picture?.alt ?? note.nameAr)
        .accessibilityAddTraits(note.backImage == nil ? [] : .isButton)
        .accessibilityHint(note.backImage == nil ? "" : showingBack ? "يعرض الوجه الأمامي" : "يعرض الوجه الخلفي")

      HStack {
        Text(note.nameAr).font(.subheadline.weight(.bold))
        Spacer()
        if note.backImage != nil {
          Label(showingBack ? "الخلفي" : "الأمامي", systemImage: "arrow.triangle.2.circlepath")
            .font(.caption2)
            .foregroundStyle(.secondary)
        }
      }
      if isNew, let old = note.oldEquivalent {
        Text("تعادل \(PoundConverter.format(Double(old), fraction: 0)) ليرة قديمة").font(.caption.weight(.semibold)).foregroundStyle(Color.accentColor)
      } else if let new = note.newEquivalent {
        Text("تعادل \(PoundConverter.format(new)) ليرة جديدة").font(.caption.weight(.semibold)).foregroundStyle(Color.accentColor)
      }
      Text("اللون: \(note.colorAr)").font(.caption).foregroundStyle(.secondary)
      Text(showingBack ? (note.backAr ?? note.motifsAr) : note.motifsAr).font(.caption).foregroundStyle(.secondary).lineLimit(3)
      if let status = note.statusAr {
        Text(status).font(.caption.weight(.medium)).foregroundStyle(.orange).lineLimit(2)
      }
    }
  }
}

// MARK: - Exchanging, timeline, questions

struct ExchangeCard: View {
  let exchange: CurrencyData.Exchange
  @Environment(\.openURL) private var openURL

  var body: some View {
    CurrencyCard(title: exchange.titleAr, systemImage: "arrow.left.arrow.right.circle") {
      Text(exchange.summaryAr).font(.subheadline)
      VStack(alignment: .leading, spacing: 8) {
        ForEach(Array(exchange.rulesAr.enumerated()), id: \.offset) { index, rule in
          HStack(alignment: .top, spacing: 10) {
            Text("\(index + 1)")
              .font(.caption.bold())
              .frame(width: 22, height: 22)
              .background(.tint.opacity(0.15), in: Circle())
              .foregroundStyle(.tint)
            Text(rule).font(.subheadline)
          }
        }
      }
      Label(exchange.feesAr, systemImage: "checkmark.seal").font(.caption).foregroundStyle(.green)
      if let url = URL(string: exchange.portalUrl) {
        Button {
          openURL(url)
        } label: {
          Label("احجز موعداً على منصة المصرف المركزي", systemImage: "calendar.badge.plus")
            .font(.subheadline.weight(.semibold))
            .frame(maxWidth: .infinity)
        }
        .buttonStyle(.borderedProminent)
        .labelStyle(.titleAndIcon)
        .controlSize(.large)
      }
    }
  }
}

struct TimelineCard: View {
  let entries: [CurrencyData.TimelineEntry]
  @Environment(\.openURL) private var openURL

  var body: some View {
    CurrencyCard(title: "التسلسل الزمني", systemImage: "clock.arrow.circlepath") {
      VStack(alignment: .leading, spacing: 0) {
        ForEach(Array(entries.enumerated()), id: \.offset) { index, entry in
          HStack(alignment: .top, spacing: 12) {
            VStack(spacing: 0) {
              Circle().fill(Color.accentColor).frame(width: 10, height: 10).padding(.top, 5)
              if index < entries.count - 1 {
                Rectangle().fill(Color(.separator)).frame(width: 2).frame(maxHeight: .infinity)
              }
            }
            VStack(alignment: .leading, spacing: 4) {
              Text(entry.dateLabelAr).font(.caption.weight(.semibold)).foregroundStyle(Color.accentColor)
              Text(entry.titleAr).font(.subheadline.weight(.bold))
              Text(entry.detailAr).font(.caption).foregroundStyle(.secondary)
              if let url = URL(string: entry.sourceUrl) {
                Button(entry.sourceLabelAr) { openURL(url) }.font(.caption2)
              }
            }
            .padding(.bottom, 16)
          }
        }
      }
    }
  }
}

struct FAQCard: View {
  let questions: [CurrencyData.Question]

  var body: some View {
    CurrencyCard(title: "أسئلة شائعة", systemImage: "questionmark.circle") {
      ForEach(questions) { question in
        DisclosureGroup {
          Text(question.answerAr).font(.subheadline).foregroundStyle(.secondary).padding(.top, 4)
        } label: {
          Text(question.questionAr).font(.subheadline.weight(.semibold)).multilineTextAlignment(.leading)
        }
        if question.id != questions.last?.id {
          Divider()
        }
      }
    }
  }
}

struct SourcesCard: View {
  let sources: [CurrencyData.Source]
  let asOf: String
  @Environment(\.openURL) private var openURL

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      if let date = SyriaCalendar.parseISODay(asOf) {
        Text("المعلومات محدّثة حتى \(SyriaCalendar.label(date)).").font(.caption.weight(.semibold))
      }
      ForEach(sources, id: \.url) { source in
        if let url = URL(string: source.url) {
          Button(source.labelAr) { openURL(url) }
            .font(.caption)
            .multilineTextAlignment(.leading)
        }
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(.horizontal, 4)
  }
}
