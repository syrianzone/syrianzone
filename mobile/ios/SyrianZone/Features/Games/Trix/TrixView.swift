import ComposableArchitecture
import SwiftUI

struct TrixView: View {
  /// The website's rules, with a line for a touch screen and the save.
  static let rules = [
    "تركس لعبة أربعة لاعبين بلا حكم، تُلعب عشرين مصفًا: أربع ممالك، لكل لاعب مملكة يختار فيها الطلبات الخمسة.",
    "الطلبات: البنات، الديناري، اللطوش، شيخ الكبة، التركس.",
    "البنات: كل بنت −25. الديناري: كل دينارية −10. اللطوش: كل لطش −15. شيخ الكبة: من يأخذه −75.",
    "التركس: ابدأ من الشاب، ومن أنهى أوراقه أولًا +200 ثم +150 ثم +100 ثم +50.",
    "يجب اتباع اللون، ولا يوجد حكم؛ وفي شيخ الكبة لا تبدأ بالكبة إلا إن كانت كل أوراقك كبة.",
    "يهودية: كل لاعب لنفسه. فريقين: المتقابلان شريكان وتُجمع نقاطهما.",
    "التحكّم: المس ورقة لتحديدها ثم المسها ثانية لتلعبها، أو اسحبها إلى الطاولة. تُحفظ الجلسة الجارية ونتائجك على جهازك."
  ]

  let store: StoreOf<TrixFeature>
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @State private var asksMode = false
  @State private var chosenTeams = false

  private var teams: Bool {
    store.table?.game.options.teams ?? false
  }

  /// Seat 0 is the player, 1 on the left, 2 opposite, 3 on the right. Alone,
  /// the opposite seat is no partner, only «قبالك».
  private var names: [String] {
    ["أنت", "يسارك", teams ? "شريكك" : "قبالك", "يمينك"]
  }

  /// The scoring units: the two teams in فريقين, every seat in يهودية.
  private var units: [String] {
    teams ? ["فريقك", "الخصوم"] : names
  }

  var body: some View {
    GeometryReader { proxy in
      Group {
        // A wide, short window (an unfolded iPhone Duo) puts the scores and
        // the buttons beside the table, so the cards keep the whole height.
        if proxy.size.width > proxy.size.height {
          HStack(spacing: 16) {
            table
            VStack(spacing: 12) {
              header
                .frame(maxHeight: .infinity, alignment: .top)
              actions
            }
            .frame(width: min(300, proxy.size.width * 0.34))
          }
        } else {
          VStack(spacing: 8) {
            header
            table
            actions
          }
          .frame(maxWidth: 720)
        }
      }
      .padding(8)
      .frame(maxWidth: .infinity)
    }
    .navigationTitle("تركس")
    .navigationBarTitleDisplayMode(.inline)
    .toolbar {
      ToolbarItem(placement: .primaryAction) {
        Menu("طريقة اللعب", systemImage: "person.2") {
          Picker("طريقة اللعب", selection: Binding(get: { teams }, set: chooseMode)) {
            Text("يهودية").tag(false)
            Text("فريقين").tag(true)
          }
        }
      }
    }
    .gameToolbar(title: "تركس", rules: Self.rules, asksBeforeNewGame: isUnderWay) {
      store.send(.newGameTapped)
    }
    .confirmationDialog("بدء جلسة جديدة؟", isPresented: $asksMode, titleVisibility: .visible) {
      Button("جلسة جديدة", role: .destructive) { store.send(.modeChosen(teams: chosenTeams)) }
    } message: {
      Text("تبديل طريقة اللعب يبدأ جلسة جديدة، وتُفقد الجلسة الحالية.")
    }
    .sensoryFeedback(.selection, trigger: store.picked)
    .sensoryFeedback(trigger: store.won) { _, won in
      won.map { $0 ? SensoryFeedback.success : .error }
    }
    .task { await store.send(.task).finish() }
  }

  /// A session that a new game would lose.
  private var isUnderWay: Bool {
    guard let game = store.table?.game, !game.isComplete else { return false }
    return game.deal != nil || !game.history.isEmpty
  }

  /// The website switches at once. Here a session under way asks first.
  private func chooseMode(_ teams: Bool) {
    guard teams != self.teams else { return }
    if isUnderWay {
      chosenTeams = teams
      asksMode = true
    } else {
      store.send(.modeChosen(teams: teams))
    }
  }

  /// The scores and the contract. At the largest text sizes they scroll,
  /// so the table keeps its room.
  private var header: some View {
    VStack(spacing: 8) {
      scores
      status
    }
    .scrollsWhenTall()
  }

  private var scores: some View {
    let game = store.table?.game
    var items = (game?.standings.totals ?? [0, 0, 0, 0]).enumerated().map {
      (label: units[$0.offset], value: $0.element, isMine: $0.offset == 0)
    }
    items.append((label: "المملكة", value: min((game?.kingdom ?? 0) + 1, Trix.players), isMine: false))
    let stats = store.scores.stats(TrixFeature.slug)
    // The record sits with the scores, as in the website's «الإحصائيات».
    return VStack(spacing: 4) {
      ScoreLine(items: items)
      Text("نتائجك: \(stats.wins) فوز · \(stats.losses) خسارة")
        .font(.caption.weight(.bold))
        .foregroundStyle(.secondary)
    }
  }

  /// The contract and its king. The line keeps its height between deals,
  /// so the table does not move. It wraps at large text sizes.
  private var status: some View {
    Group {
      if let game = store.table?.game, !game.isComplete {
        if let deal = game.deal {
          Text("\(deal.contract.name) · الملك \(names[game.king])")
        } else if game.king == Trix.human {
          Text("أنت الملك، اختر الطلب")
        } else {
          Text("الملك \(names[game.king])")
        }
      } else {
        Text(" ")
      }
    }
    .font(.caption.weight(.bold))
    .foregroundStyle(.secondary)
    .multilineTextAlignment(.center)
  }

  @ViewBuilder
  private var table: some View {
    if let table = store.table {
      let game = table.game
      let deal = game.deal
      // A trick held on the table is the deal's last finished one.
      let held = table.isHeld ? deal?.round.history.last : nil
      CardTable(
        names: names,
        counts: (0..<Trix.players).map { deal?.round.hands[$0].count ?? game.hands?[$0].count ?? 0 },
        // The king sees the hand before choosing the contract.
        hand: table.hand.sortedForHand(highFirst: false),
        playable: Set(table.playable.map(\.id)),
        picked: store.picked,
        tap: { store.send(.cardTapped($0)) },
        play: { store.send(.cardPlayed($0)) }
      ) { size in
        if let deal, deal.contract == .trix {
          TrixLayout(layout: deal.layout, size: size)
        } else if let deal {
          TrickView(plays: held?.plays ?? deal.round.trick, winner: held?.winner, names: names, size: size)
        }
      }
      .animation(reduceMotion ? nil : .snappy(duration: 0.2), value: table)
    } else {
      Color.clear
    }
  }

  /// Under the table, a strip of one row: what the player can do now, or
  /// whose turn it is.
  private var actions: some View {
    Group {
      if let table = store.table {
        let game = table.game
        if game.isComplete {
          gameOver(game)
        } else if game.hands != nil, game.king == Trix.human {
          contracts(game.remaining)
        } else if table.isHeld {
          Button("كمّل") { store.send(.continueTapped) }
            .buttonStyle(.borderedProminent)
        } else if let deal = game.deal, deal.isComplete {
          dealResult(deal)
        } else if let deal = game.deal, deal.turn != Trix.human {
          waiting("دور \(names[deal.turn])…")
        } else if let deal = game.deal, deal.contract == .trix, table.playable.isEmpty {
          HStack(spacing: 12) {
            waiting("لا ورقة تنزل، باس")
            Button("باس") { store.send(.passTapped) }
              .buttonStyle(.bordered)
          }
        } else if game.deal != nil {
          waiting("دورك، نزّل ورقة")
        } else {
          waiting("الملك \(names[game.king]) يوزّع…")
        }
      }
    }
    .frame(maxWidth: .infinity, minHeight: 52)
    // Large buttons: a tap target of 44 points or more.
    .controlSize(.large)
    // The strip keeps the height of its buttons. The table and the lines
    // above it give way instead, so no button covers the hand.
    .fixedSize(horizontal: false, vertical: true)
  }

  /// The five contracts, the ones played in this kingdom disabled. In one
  /// row when they fit.
  private func contracts(_ remaining: [Trix.Contract]) -> some View {
    let buttons = ForEach(Trix.Contract.allCases, id: \.self) { contract in
      Button(contract.name) { store.send(.contractTapped(contract)) }
        .buttonStyle(.bordered)
        .disabled(!remaining.contains(contract))
    }
    return ViewThatFits(in: .horizontal) {
      HStack(spacing: 8) { buttons }
      LazyVGrid(columns: [GridItem(.adaptive(minimum: 96), spacing: 8)], spacing: 8) { buttons }
    }
  }

  private func waiting(_ text: String) -> some View {
    Text(text)
      .font(.subheadline)
      .foregroundStyle(.secondary)
  }

  private func dealResult(_ deal: Trix.Deal) -> some View {
    let points = deal.points.enumerated().map { "\(names[$0.offset]) \($0.element.signed)" }
    return VStack(spacing: 8) {
      Text(([deal.contract.name] + points).joined(separator: " · "))
        .font(.subheadline.weight(.bold))
        .multilineTextAlignment(.center)
      Button("الطلب الجاي") { store.send(.nextDealTapped) }
        .buttonStyle(.borderedProminent)
    }
    .frame(maxWidth: .infinity)
    .padding(12)
    .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
  }

  private func gameOver(_ game: Trix.Game) -> some View {
    let standings = game.standings
    let totals = standings.totals.enumerated().map { "\(units[$0.offset]) \($0.element.signed)" }
    return VStack(spacing: 8) {
      Text(standings.winner.map { "انتهت اللعبة، الفائز \(units[$0])" } ?? "انتهت اللعبة، تعادل")
        .font(.headline)
        .foregroundStyle(.tint)
      Text(totals.joined(separator: " · "))
        .font(.subheadline)
      Button("لعبة جديدة") { store.send(.newGameTapped) }
        .buttonStyle(.borderedProminent)
    }
    .frame(maxWidth: .infinity)
    .padding(12)
    .background(Color.accentColor.opacity(0.1), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
  }
}

/// التركس's layout: a column per suit with its cards in rank order, the ace
/// at the top, so the jack sits in the middle. The height is kept for all
/// thirteen, so a laid card drops into place and nothing moves.
private struct TrixLayout: View {
  let layout: ShedLayout
  let size: CGSize

  var body: some View {
    // Each card leaves a strip at its top for its rank and suit.
    let width = min(64, (size.width - 18) / 4, size.height / (PlayingCardView.ratio + 12 * 0.42))
    let height = width * PlayingCardView.ratio
    let step = min(width * 0.6, (size.height - height) / 12)
    HStack(alignment: .top, spacing: 6) {
      ForEach(PlayingCard.Suit.allCases, id: \.self) { suit in
        let laid = Set(layout.laid[suit] ?? [])
        let powers = (2...14).filter { laid.contains($0) }
        ZStack(alignment: .top) {
          if laid.isEmpty {
            Image(systemName: suit.symbol)
              .font(.title3)
              .foregroundStyle(.tertiary)
              .frame(maxHeight: .infinity)
          }
          // The ace first, so each lower card lies on the one above it.
          ForEach(powers.reversed(), id: \.self) { power in
            PlayingCardView(card: PlayingCard(suit: suit, power: power), width: width, large: true)
              .padding(.top, CGFloat(14 - power) * step)
              .transition(.opacity)
          }
        }
        .frame(width: width, height: height + 12 * step, alignment: .top)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(
          "\(suit.nameAr): \(powers.isEmpty ? "لا شيء بعد" : powers.map { PlayingCard(suit: suit, power: $0).rankLabel }.joined(separator: " "))"
        )
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }
}
