import ComposableArchitecture
import NukeUI
import SwiftUI

/// محوّل الليرة — old and new Syrian pounds (100 old = 1 new) both ways,
/// how to pay an amount with the fewest new notes, the notes themselves,
/// and how to exchange old ones (the web's /currency). Everything ships with
/// the app, so it works offline; only the banknote pictures are downloaded.
@Reducer
struct CurrencyFeature: Sendable {
  // MARK: - State

  @ObservableState
  struct State: Equatable {
    // The web's default example: 10,000 old pounds.
    var amountText = "10000"
    var direction: PoundConverter.Direction = .oldToNew
    var gallery: Gallery = .new

    var amount: Double? {
      PoundConverter.parse(amountText)
    }

    var result: Double? {
      amount.map { PoundConverter.convert($0, direction, ratio: CurrencyData.shared.ratio.oldPerNew) }
    }

    /// The amount in new pounds, whichever way it was typed.
    var newAmount: Double? {
      guard let amount else { return nil }
      return direction == .oldToNew ? result : amount
    }

    var breakdown: PoundConverter.Breakdown? {
      newAmount.map { PoundConverter.breakdown($0, notes: CurrencyData.shared.noteValues) }
    }
  }

  enum Gallery: Hashable, Sendable {
    case new
    case old
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case swapTapped
    case commonAmountTapped(Int)
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding:
        return .none

      case .swapTapped:
        // The answer becomes the question, so swapping twice is a no-op.
        if let result = state.result, result > 0 {
          state.amountText = PoundConverter.format(result, fraction: 6).replacingOccurrences(of: ",", with: "")
        }
        state.direction = state.direction == .oldToNew ? .newToOld : .oldToNew
        return .none

      case .commonAmountTapped(let old):
        state.direction = .oldToNew
        state.amountText = String(old)
        return .none
      }
    }
  }
}

// MARK: - View

struct CurrencyView: View {
  @Bindable var store: StoreOf<CurrencyFeature>
  @FocusState private var editing: Bool
  private let data = CurrencyData.shared

  var body: some View {
    ScrollView {
      VStack(spacing: 16) {
        LegalBanner(status: data.legalStatus, asOf: data.meta.asOf)
        ConverterCard(store: store, editing: $editing)
        if let breakdown = store.breakdown, breakdown.target > 0 {
          BreakdownCard(breakdown: breakdown)
        }
        CommonAmounts(amounts: data.commonAmountsOld, ratio: data.ratio.oldPerNew) {
          editing = false
          store.send(.commonAmountTapped($0), animation: .snappy)
        }
        BanknoteGallery(selection: $store.gallery)
        ExchangeCard(exchange: data.exchangeInfo)
        TimelineCard(entries: data.timeline)
        FAQCard(questions: data.faq)
        SourcesCard(sources: data.meta.sources, asOf: data.meta.asOf)
      }
      .padding(.horizontal)
      .padding(.bottom, 24)
    }
    .scrollDismissesKeyboard(.interactively)
    .background(Color(.systemGroupedBackground))
    .navigationTitle("محوّل الليرة")
    .toolbar {
      ToolbarItemGroup(placement: .keyboard) {
        Spacer()
        Button("تم") { editing = false }
      }
    }
  }
}

// MARK: - Cards

struct CurrencyCard<Content: View>: View {
  var title: String?
  var systemImage: String?
  @ViewBuilder let content: () -> Content

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      if let title {
        Label(title, systemImage: systemImage ?? "circle").font(.headline)
      }
      content()
    }
    .padding(16)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 22))
  }
}

struct LegalBanner: View {
  let status: CurrencyData.LegalStatus
  let asOf: String
  @Environment(\.openURL) private var openURL

  var body: some View {
    DismissibleNotice(id: "currency-legal:\(asOf)") {
      content
    }
  }

  private var content: some View {
    VStack(alignment: .leading, spacing: 6) {
      Label(status.headlineAr, systemImage: "exclamationmark.triangle.fill")
        .font(.subheadline.weight(.bold))
        .foregroundStyle(.orange)
      Text(status.summaryAr).font(.footnote)
      if let url = URL(string: status.sourceUrl) {
        Button("المصدر: مصرف سورية المركزي") { openURL(url) }.font(.footnote.weight(.semibold))
      }
    }
  }
}

/// The amount typed on top, the answer below, and a button between them that
/// swaps the two.
struct ConverterCard: View {
  @Bindable var store: StoreOf<CurrencyFeature>
  var editing: FocusState<Bool>.Binding
  @State private var spins = 0.0

  var body: some View {
    let from = store.direction == .oldToNew ? "الليرة القديمة" : "الليرة الجديدة"
    let to = store.direction == .oldToNew ? "الليرة الجديدة" : "الليرة القديمة"
    VStack(spacing: 0) {
      VStack(alignment: .leading, spacing: 6) {
        Text("المبلغ ب\(from)").font(.subheadline.weight(.semibold)).foregroundStyle(.secondary)
        TextField("0", text: $store.amountText)
          .font(.system(size: 40, weight: .bold, design: .rounded).monospacedDigit())
          .keyboardType(.decimalPad)
          .focused(editing)
          .environment(\.layoutDirection, .leftToRight)
          .multilineTextAlignment(.trailing)
          .accessibilityLabel("المبلغ ب\(from)")
        if store.amount == nil, !store.amountText.isEmpty {
          Text("أدخل رقماً صحيحاً").font(.caption).foregroundStyle(.red)
        }
      }
      .padding(16)

      ZStack {
        Divider()
        Button {
          withAnimation(.spring(duration: 0.45, bounce: 0.35)) { spins += 180 }
          store.send(.swapTapped, animation: .snappy)
        } label: {
          Image(systemName: "arrow.up.arrow.down")
            .font(.title3.weight(.bold))
            .foregroundStyle(.white)
            .frame(width: 48, height: 48)
            .background(Color.accentColor.gradient, in: Circle())
            .shadow(color: Color.accentColor.opacity(0.35), radius: 8, y: 3)
            .rotationEffect(.degrees(spins))
        }
        .accessibilityLabel("بدّل اتجاه التحويل")
        .sensoryFeedback(.selection, trigger: store.direction)
      }

      VStack(alignment: .leading, spacing: 6) {
        Text("يساوي ب\(to)").font(.subheadline.weight(.semibold)).foregroundStyle(.secondary)
        Text(PoundConverter.format(store.result ?? 0))
          .font(.system(size: 40, weight: .bold, design: .rounded).monospacedDigit())
          .foregroundStyle(Color.accentColor)
          .contentTransition(.numericText(value: store.result ?? 0))
          .frame(maxWidth: .infinity, alignment: .trailing)
          .environment(\.layoutDirection, .leftToRight)
          .lineLimit(1)
          .minimumScaleFactor(0.5)
          .animation(.snappy, value: store.result)
        if store.direction == .oldToNew, let result = store.result, result.truncatingRemainder(dividingBy: 1) != 0 {
          let piastres = Int(((result - result.rounded(.down)) * 100).rounded())
          Text("منها \(piastres) قرشاً (الليرة الجديدة 100 قرش)").font(.caption).foregroundStyle(.secondary)
        }
      }
      .padding(16)
    }
    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 22))
    .overlay(alignment: .topTrailing) {
      Text("100 قديمة = 1 جديدة")
        .font(.caption2.weight(.semibold))
        .padding(.horizontal, 8)
        .padding(.vertical, 4)
        .background(.tint.opacity(0.12), in: Capsule())
        .foregroundStyle(.tint)
        .padding(12)
    }
  }
}

/// The fewest new notes that pay the amount, drawn as the notes themselves.
struct BreakdownCard: View {
  let breakdown: PoundConverter.Breakdown
  private let data = CurrencyData.shared

  var body: some View {
    CurrencyCard(title: "كيف تدفعها بالأوراق الجديدة؟", systemImage: "banknote") {
      if breakdown.rows.isEmpty {
        Text("لا يمكن دفع \(PoundConverter.format(breakdown.target)) ليرة جديدة بالأوراق المتداولة، لأن أصغر فئة هي \(data.noteValues.first ?? 10) ليرات.")
          .font(.subheadline)
          .foregroundStyle(.secondary)
      } else {
        ForEach(breakdown.rows, id: \.note) { row in
          HStack(spacing: 12) {
            NoteThumbnail(note: data.newNote(row.note))
            VStack(alignment: .leading, spacing: 2) {
              Text("فئة \(row.note) ليرة").font(.subheadline.weight(.semibold))
              Text(PoundConverter.format(Double(row.note * row.count), fraction: 0) + " ليرة")
                .font(.caption.monospacedDigit())
                .foregroundStyle(.secondary)
            }
            Spacer()
            Text("× \(row.count)")
              .font(.title3.bold().monospacedDigit())
              .contentTransition(.numericText(value: Double(row.count)))
          }
          .accessibilityElement(children: .combine)
        }
        Divider()
        HStack {
          Text("المجموع \(breakdown.totalNotes) ورقة").font(.subheadline.weight(.semibold))
          Spacer()
          Text(PoundConverter.format(breakdown.payable, fraction: 0) + " ليرة").font(.subheadline.monospacedDigit())
        }
        if !breakdown.isExact {
          Label(
            "يبقى \(PoundConverter.format(breakdown.remainder)) ليرة لا تُدفع بالأوراق (لا قطع نقدية أصغر من \(data.noteValues.first ?? 10) ليرات متداولة بعد).",
            systemImage: "info.circle"
          )
          .font(.caption)
          .foregroundStyle(.orange)
        }
      }
    }
    .animation(.snappy, value: breakdown)
  }
}

struct NoteThumbnail: View {
  let note: CurrencyData.Note?

  var body: some View {
    Color(.tertiarySystemFill)
      .frame(width: 78, height: 42)
      .overlay {
        LazyImage(url: note?.frontImage.flatMap { Site.url($0.path) }) { state in
          if let image = state.image {
            image.resizable().scaledToFill()
          } else {
            Text(note.map { "\($0.value)" } ?? "").font(.caption.bold()).foregroundStyle(.secondary)
          }
        }
      }
      .clipShape(RoundedRectangle(cornerRadius: 6))
      .accessibilityHidden(true)
  }
}

struct CommonAmounts: View {
  let amounts: [Int]
  let ratio: Int
  let select: (Int) -> Void

  var body: some View {
    CurrencyCard(title: "مبالغ شائعة", systemImage: "list.number") {
      ForEach(amounts, id: \.self) { old in
        Button {
          select(old)
        } label: {
          HStack {
            Text(PoundConverter.format(Double(old), fraction: 0) + " قديمة")
              .font(.subheadline.monospacedDigit())
            Spacer()
            Image(systemName: "arrow.left").font(.caption).foregroundStyle(.tertiary)
            Text(PoundConverter.format(Double(old) / Double(ratio)) + " جديدة")
              .font(.subheadline.weight(.semibold).monospacedDigit())
              .foregroundStyle(Color.accentColor)
          }
          .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityHint("يضعه في المحوّل")
        if old != amounts.last {
          Divider()
        }
      }
    }
  }
}
