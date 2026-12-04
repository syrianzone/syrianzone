import ComposableArchitecture
import SwiftUI

struct TarneebView: View {
  /// The website's rules, with a line for a touch screen and the save.
  static let rules = [
    "أربعة لاعبين في فريقين، والشريك يجلس مقابلًا لك.",
    "تُوزَّع الأوراق كلها، 13 ورقة لكل لاعب.",
    "المزايدة من 7 إلى 13، وكل مزايدة أعلى من التي قبلها. إن لم ترغب بالمزايدة مرّر دورك، ومن يفز بالطلب يختار الحكم.",
    "يبدأ الطالب باللعب، ويجب أن تتبع اللون إن كان معك؛ وإن لم يكن معك فيجوز أن تلعب أي ورقة.",
    "الحكم يتقدّم على أي ورقة، وإن لم يُلعَب حكم يفوز أعلى ورقة من اللون المطلوب.",
    "إن أكل الطالب عدد الطرانيب الذي طلبه سجّل عددها، وإن قصّر سجّل الخصوم قيمة الطلب.",
    "الكبوت: من يطلب 13 ويأخذها كلها سجّل 26، وإن فشل خسر 16 وسجّل الخصوم ضعف طرنيبهم. ومن يأخذ الطرانيب الثلاث عشرة على طلب أقل يُكافأ بثلاث نقاط زيادة.",
    "أول فريق يبلغ 41 نقطة يفوز بالمباراة.",
    "التحكّم: المس ورقة لتحديدها ثم المسها ثانية لتلعبها، أو اسحبها إلى الطاولة. تُحفظ المباراة الجارية ونتائجك على جهازك."
  ]

  /// Seat 0 is the player, 1 on the left, 2 opposite (the partner), 3 on the right.
  static let names = ["أنت", "يسارك", "شريكك", "يمينك"]
  /// The seats said as "from": «أنت» has no such form.
  static let from = ["منك", "من يسارك", "من شريكك", "من يمينك"]

  let store: StoreOf<TarneebFeature>
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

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
    .navigationTitle("طرنيب")
    .navigationBarTitleDisplayMode(.inline)
    .gameToolbar(title: "طرنيب", rules: Self.rules, asksBeforeNewGame: isUnderWay) {
      store.send(.newGameTapped)
    }
    .sensoryFeedback(.selection, trigger: store.picked)
    .sensoryFeedback(trigger: store.won) { _, won in
      won.map { $0 ? SensoryFeedback.success : .error }
    }
    .task { await store.send(.task).finish() }
  }

  /// A match that a new game would lose.
  private var isUnderWay: Bool {
    guard let table = store.table, !table.match.isOver else { return false }
    return table.match.round > 0 || !table.round.auction.calls.isEmpty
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

  /// The match's scores and the player's record, which the website keeps
  /// together in its «الإحصائيات» dialog.
  private var scores: some View {
    let match = store.table?.match
    let stats = store.scores.stats(TarneebFeature.slug)
    return VStack(spacing: 4) {
      ScoreLine(items: [
        ("فريقك", match?.scores[0] ?? 0, true),
        ("الخصوم", match?.scores[1] ?? 0, false),
        ("الهدف", match?.target ?? 41, false),
        ("الدست", (match?.round ?? 0) + 1, false)
      ])
      Text("نتائجك: \(stats.wins) فوز · \(stats.losses) خسارة")
        .font(.caption.weight(.bold))
        .foregroundStyle(.secondary)
    }
  }

  /// The contract, the trump and the tricks so far. The line keeps its
  /// height before there is a contract, so the table does not move. It
  /// wraps at large text sizes, as on the website, so the trick count is
  /// not cut off.
  private var status: some View {
    Group {
      if let round = store.table?.round, let declarer = round.declarer, let bid = round.auction.highBid {
        let contract = "الطلب \(bid) \(Self.from[declarer])"
        let tricks = "طرنيبنا \(round.tricks[0]) وطرنيبهم \(round.tricks[1])"
        if let trump = round.trump {
          Text("\(contract) · الحكم \(Image(systemName: trump.symbol)) · \(tricks)")
            .accessibilityLabel("\(contract)، الحكم \(trump.nameAr)، \(tricks)")
        } else {
          Text("\(contract) · \(tricks)")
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
      let round = table.round
      // A trick held on the table is the round's last finished one.
      let held = table.isHeld ? round.history.last : nil
      CardTable(
        names: Self.names,
        counts: round.hands.map(\.count),
        notes: (0..<Tarneeb.players).map { lastCall(round.auction, seat: $0) },
        hand: round.hands[Tarneeb.human].sortedForHand(highFirst: true),
        playable: Set(table.playable.map(\.id)),
        picked: store.picked,
        tap: { store.send(.cardTapped($0)) },
        play: { store.send(.cardPlayed($0)) }
      ) { size in
        TrickView(plays: held?.plays ?? round.trick, winner: held?.winner, names: Self.names, trump: round.trump, size: size)
      }
      .animation(reduceMotion ? nil : .snappy(duration: 0.2), value: table)
    } else {
      Color.clear
    }
  }

  /// What a seat last said in the auction: its bid, or «مرّر».
  private func lastCall(_ auction: Auction, seat: Int) -> String {
    for call in auction.calls.reversed() {
      switch call {
      case .bid(seat, let value): return "\(value)"
      case .pass(seat): return "مرّر"
      default: continue
      }
    }
    return ""
  }

  /// Under the table, a strip of one row: what the player can do now, or
  /// whose turn it is.
  private var actions: some View {
    Group {
      if let table = store.table {
        let round = table.round
        let turn = Self.names[round.turn ?? round.declarer ?? 0]
        if table.isHeld {
          Button("كمّل") { store.send(.continueTapped) }
            .buttonStyle(.borderedProminent)
        } else {
          switch round.phase {
          case .bidding where round.turn == Tarneeb.human:
            bids(round.legalBids)
          case .bidding:
            waiting(round.auction.highBid.map { "أعلى طلب \($0)، دور \(turn)…" } ?? "يفتح \(turn)…")
          case .trump where round.declarer == Tarneeb.human:
            trumps
          case .trump:
            waiting("يختار \(turn) الحكم…")
          case .playing:
            waiting(round.turn == Tarneeb.human ? "دورك، نزّل ورقة" : "دور \(turn)…")
          case .complete:
            result(table)
          }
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

  /// The bids in one row when they fit, or in a menu.
  private func bids(_ values: [Int]) -> some View {
    let pass = Button("تمرير") { store.send(.passTapped) }
      .buttonStyle(.bordered)
    return ViewThatFits(in: .horizontal) {
      HStack(spacing: 8) {
        Text("زايد:").font(.subheadline.weight(.bold))
        ForEach(values, id: \.self) { value in
          Button(String(value)) { store.send(.bidTapped(value)) }
            .buttonStyle(.bordered)
        }
        pass
      }
      HStack(spacing: 12) {
        Menu {
          ForEach(values, id: \.self) { value in
            Button(String(value)) { store.send(.bidTapped(value)) }
          }
        } label: {
          Label("زايد", systemImage: "hand.raised")
        }
        .buttonStyle(.borderedProminent)
        pass
      }
    }
  }

  private var trumps: some View {
    HStack(spacing: 8) {
      Text("اختر الحكم:").font(.subheadline.weight(.bold))
      ForEach(PlayingCard.Suit.allCases, id: \.self) { suit in
        Button { store.send(.trumpTapped(suit)) } label: {
          Image(systemName: suit.symbol)
            .foregroundStyle(suit.isRed ? Color.red : Color.primary)
        }
        .buttonStyle(.bordered)
        .accessibilityLabel(suit.nameAr)
      }
    }
  }

  private func waiting(_ text: String) -> some View {
    Text(text)
      .font(.subheadline)
      .foregroundStyle(.secondary)
  }

  /// The round's result, and the match's when it is over.
  private func result(_ table: Tarneeb.Table) -> some View {
    VStack(spacing: 8) {
      Text(summary(table.round))
        .font(.subheadline.weight(.bold))
        .multilineTextAlignment(.center)
      if let winner = table.match.winner {
        Text(winner == Tarneeb.team(of: Tarneeb.human) ? "فزتم بالمباراة!" : "خسرتم المباراة")
          .font(.headline)
          .foregroundStyle(.tint)
        Button("لعبة جديدة") { store.send(.newGameTapped) }
          .buttonStyle(.borderedProminent)
      } else {
        Button("الدست الجاي") { store.send(.nextRoundTapped) }
          .buttonStyle(.borderedProminent)
      }
    }
    .frame(maxWidth: .infinity)
    .padding(12)
    .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
  }

  /// «أنت طلبت 8 وأكلت 9 · نجح الطلب · لنا 9 ولهم 0».
  private func summary(_ round: Tarneeb.Round) -> String {
    guard let declarer = round.declarer, let bid = round.auction.highBid, let points = round.score else {
      return "الكل مرّر، إعادة التوزيع"
    }
    let taken = round.tricks[Tarneeb.team(of: declarer)]
    let isYou = declarer == Tarneeb.human
    var parts = [
      "\(Self.names[declarer]) \(isYou ? "طلبت" : "طلب") \(bid) \(isYou ? "وأكلت" : "وأكل") \(taken)",
      taken >= bid ? "نجح الطلب" : "فشل الطلب"
    ]
    if taken >= Tarneeb.handSize {
      parts.append("كبوت!")
    }
    parts.append("لنا \(points[0].signed) ولهم \(points[1].signed)")
    return parts.joined(separator: " · ")
  }
}
