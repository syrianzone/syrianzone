import SwiftUI

/// What a candidate card can ask of the board.
struct TierBoardActions {
  let tap: (String) -> Void
  let place: ([String], TierKey?) -> Void
  let move: (String, Int) -> Void
}

/// One tier: its coloured label and the candidates placed in it, in rank
/// order. A card dropped on the row moves into the tier.
struct TierRow: View {
  let tier: TierKey
  let candidates: [PollCandidate]
  let selection: [String]
  let actions: TierBoardActions
  @State private var targeted = false

  var body: some View {
    HStack(alignment: .center, spacing: 12) {
      // The label grows with the text size: a fixed box clipped it at the
      // accessibility sizes.
      VStack(spacing: 2) {
        Text(tier.rawValue).font(.title2.bold())
        Text(tier.arabic).font(.caption2.weight(.semibold))
      }
      .fixedSize()
      .padding(.horizontal, 8)
      .padding(.vertical, 4)
      .frame(minWidth: 70, minHeight: 62)
      .foregroundStyle(.white)
      .background(tier.color, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
      .accessibilityElement(children: .combine)

      if candidates.isEmpty {
        Text("لا أحد بعد")
          .font(.caption)
          .foregroundStyle(.tertiary)
          .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
      } else {
        ScrollView(.horizontal, showsIndicators: false) {
          HStack(spacing: 8) {
            ForEach(Array(candidates.enumerated()), id: \.element.id) { index, candidate in
              CandidateCard(
                candidate: candidate,
                tier: tier,
                selected: selection.contains(candidate.id),
                rank: index,
                count: candidates.count,
                actions: actions
              )
            }
          }
        }
      }
    }
    .padding(.vertical, 4)
    .background(targeted ? tier.color.opacity(0.15) : .clear, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    .contentShape(Rectangle())
    .dropDestination(for: String.self) { ids, _ in
      actions.place(ids, tier)
      return true
    } isTargeted: {
      targeted = $0
    }
  }
}

/// The candidates not placed yet. A card dropped here leaves its tier.
struct BankGrid: View {
  let candidates: [PollCandidate]
  let selection: [String]
  let actions: TierBoardActions

  var body: some View {
    Group {
      if candidates.isEmpty {
        Text("كل المرشحين في المستويات. اسحب بطاقة إلى هنا لإعادتها.")
          .font(.footnote)
          .foregroundStyle(.secondary)
      } else {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 96), spacing: 12)], spacing: 12) {
          ForEach(candidates, id: \.id) { candidate in
            CandidateCard(candidate: candidate, tier: nil, selected: selection.contains(candidate.id), actions: actions)
          }
        }
        .padding(.vertical, 8)
      }
    }
    .frame(maxWidth: .infinity, minHeight: 44)
    .contentShape(Rectangle())
    .dropDestination(for: String.self) { ids, _ in
      actions.place(ids, nil)
      return true
    }
  }
}

/// A candidate on the board. A tap selects it, a drag moves it, and a long
/// press or VoiceOver's actions move it to a tier or within its tier.
private struct CandidateCard: View {
  let candidate: PollCandidate
  /// Its tier, or nil in the list.
  let tier: TierKey?
  let selected: Bool
  /// Its place in its tier and the tier's size, for the reorder actions.
  var rank = 0
  var count = 0
  let actions: TierBoardActions
  /// A card in a tier grows with the name's text size.
  @ScaledMetric(relativeTo: .caption2) private var tierWidth: CGFloat = 72

  var body: some View {
    Button {
      actions.tap(candidate.id)
    } label: {
      VStack(spacing: 4) {
        CandidateAvatar(url: candidate.imageUrl, size: tier == nil ? 60 : 48)
        Text(candidate.name)
          .font(tier == nil ? .caption.weight(.medium) : .caption2)
          .multilineTextAlignment(.center)
          .lineLimit(2, reservesSpace: tier == nil)
        if tier == nil, let title = candidate.title.nonEmpty {
          Text(title)
            .font(.caption2)
            .foregroundStyle(.secondary)
            .multilineTextAlignment(.center)
            .lineLimit(2, reservesSpace: true)
        }
      }
      .frame(width: tier == nil ? nil : tierWidth)
      .frame(maxWidth: tier == nil ? CGFloat.infinity : nil, minHeight: 44)
      .padding(4)
      .background(selected ? Color.accentColor.opacity(0.18) : .clear, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
      .overlay {
        if selected {
          RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(Color.accentColor, lineWidth: 2)
        }
      }
      .overlay(alignment: .topTrailing) {
        if selected {
          Image(systemName: "checkmark.circle.fill")
            .foregroundStyle(.tint)
            .accessibilityHidden(true)
        }
      }
      .contentShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
    .buttonStyle(.plain)
    .draggable(candidate.id)
    .contextMenu { moves }
    .accessibilityLabel(tier.map { "\(candidate.name)، المستوى \($0.arabic)" } ?? candidate.name)
    .accessibilityHint("انقر للتحديد، ثم اختر المستوى")
    .accessibilityAddTraits(selected ? .isSelected : [])
    .accessibilityActions { moves }
  }

  @ViewBuilder
  private var moves: some View {
    ForEach(TierKey.allCases.filter { $0 != tier }) { key in
      Button("انقل إلى المستوى \(key.rawValue) (\(key.arabic))") {
        actions.place([candidate.id], key)
      }
    }
    if tier != nil {
      Button("أعده إلى القائمة", systemImage: "arrow.uturn.backward") {
        actions.place([candidate.id], nil)
      }
    }
    if rank > 0 {
      Button("قدّمه في الترتيب", systemImage: "arrow.up") {
        actions.move(candidate.id, -1)
      }
    }
    if rank < count - 1 {
      Button("أخّره في الترتيب", systemImage: "arrow.down") {
        actions.move(candidate.id, 1)
      }
    }
  }
}

/// Moves the selected candidates to the tier tapped, as the web's tier bar.
struct SelectionBar: View {
  let count: Int
  /// Whether a selected candidate sits in a tier and can go back to the list.
  let canReturn: Bool
  let place: (TierKey?) -> Void
  let clear: () -> Void

  var body: some View {
    VStack(spacing: 8) {
      HStack(spacing: 16) {
        Text("حدّدت \(count)، اختر المستوى")
          .font(.subheadline.weight(.semibold))
        Spacer()
        if canReturn {
          Button {
            place(nil)
          } label: {
            Text("إلى القائمة").frame(minHeight: 44).contentShape(Rectangle())
          }
        }
        Button {
          clear()
        } label: {
          Text("إلغاء").frame(minHeight: 44).contentShape(Rectangle())
        }
      }
      HStack(spacing: 8) {
        ForEach(TierKey.allCases) { tier in
          Button {
            place(tier)
          } label: {
            Text(tier.rawValue)
              .font(.headline)
              .foregroundStyle(.white)
              .frame(maxWidth: .infinity, minHeight: 44)
              .background(tier.color, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
          }
          .buttonStyle(.plain)
          .accessibilityLabel("نقل إلى المستوى \(tier.rawValue) (\(tier.arabic))")
        }
      }
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 8)
    .background(.bar)
  }
}

/// Shares the ranking as an image (the web's "مشاركة / حفظ كصورة"), drawn
/// only when the person shares it. It lists names: the portraits load over
/// the network and `ImageRenderer` draws only what is already on screen.
struct TierShareLink: View {
  /// The category ranked, if any.
  let group: String?
  /// Candidate names per tier, in rank order.
  let names: [TierKey: [String]]
  @Environment(\.colorScheme) private var colorScheme

  var body: some View {
    ShareLink(
      item: ShareCard { [group, names, colorScheme] in
        sharePNG(of: Self.card(group: group, names: names), width: 390, colorScheme: colorScheme)
      },
      preview: SharePreview(group.map { "تقييمي: \($0)" } ?? "تقييمي في المساحة السورية", image: Image(systemName: "list.number"))
    ) {
      Label("مشاركة / حفظ كصورة", systemImage: "square.and.arrow.up")
    }
  }

  /// The website's image text: its heading, and each tier's letter over
  /// its meaning.
  private static func card(group: String?, names: [TierKey: [String]]) -> some View {
    VStack(alignment: .leading, spacing: 8) {
      Text(group.map { "تقييم: \($0)" } ?? "قائمة التقييم").font(.headline)
      ForEach(TierKey.allCases) { tier in
        HStack(alignment: .top, spacing: 8) {
          VStack(spacing: 2) {
            Text(tier.rawValue).font(.headline)
            Text(tier.arabic).font(.caption2.weight(.semibold))
          }
          .foregroundStyle(.white)
          .frame(minWidth: 64, minHeight: 44)
          .background(tier.color, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
          Text((names[tier] ?? []).joined(separator: "، "))
            .font(.subheadline)
            .frame(maxWidth: .infinity, minHeight: 36, alignment: .leading)
        }
      }
      Text(verbatim: "syrian.zone/tierlist")
        .font(.caption)
        .foregroundStyle(.secondary)
    }
  }
}
