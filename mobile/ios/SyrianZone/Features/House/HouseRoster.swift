import Foundation

/// The fields of an assembly member that the counts, the groups and the seats
/// read. The API's member (`HouseMember`) has them all. The tests build their own.
protocol HouseRecord {
  var nameAr: String { get }
  var governorateAr: String? { get }
  var governorateDisplayAr: String? { get }
  var governorateId: String? { get }
  var district: String? { get }
  var gender: String? { get }
  var birthYear: Int? { get }
  var selectionMethod: String? { get }
  var status: String { get }
  var memberNumber: String? { get }
  var managementPosition: String? { get }
  var facebookUrl: String? { get }
  var twitterUrl: String? { get }
}

/// A choice in a filter: the value the rule compares and the label a person reads.
struct HouseOption: Hashable, Sendable {
  let value: String
  let label: String
}

/// A group on the chart and how many active members it holds.
struct HouseGroupCount: Hashable, Sendable {
  let group: String
  let count: Int
}

// MARK: - Groupings

/// How the hemicycle groups the seats, and the kinds of filter on the member
/// list (`ParliamentChart2026.tsx`, `MemberTable2026.tsx`).
enum HouseDimension: String, CaseIterable, Hashable, Sendable {
  case selection, governorate, gender, age, social

  static let unknown = "غير محدد"

  var title: String {
    switch self {
    case .selection: "طريقة التعيين"
    case .governorate: "المحافظة"
    case .gender: "الجنس"
    case .age: "الفئة العمرية"
    case .social: "التواصل الاجتماعي"
    }
  }

  /// The member's group on the chart (`groupKey`). The governorate is the
  /// member's own spelling, as on the website.
  func group(of member: some HouseRecord, year: Int) -> String {
    switch self {
    case .selection: member.selectionMethod.filled ?? Self.unknown
    case .governorate: member.governorateAr.filled ?? Self.unknown
    case .gender: member.gender == "F" ? "F" : "M"
    case .age: HouseRoster.ageGroup(birthYear: member.birthYear, year: year)
    case .social: member.hasSocialAccount ? "has_social" : "no_social"
    }
  }

  /// The value a list filter of this kind compares (the table's `facets`).
  /// The raw field, so a member without one matches no choice.
  func filterValue(of member: some HouseRecord, year: Int) -> String? {
    switch self {
    case .selection: member.selectionMethod.filled
    case .governorate: member.governorateAr.filled
    case .gender: member.gender.filled
    case .age, .social: group(of: member, year: year)
    }
  }

  /// A chart group's label (`labelOf`).
  func label(_ group: String) -> String {
    switch self {
    case .gender: group == "F" ? "إناث" : "ذكور"
    case .age: Self.ages.first { $0.value == group }?.label ?? group
    case .social: Self.socials.first { $0.value == group }?.label ?? group
    case .selection, .governorate: group
    }
  }

  /// The choices of a list filter of this kind.
  func options(_ members: [some HouseRecord]) -> [HouseOption] {
    switch self {
    case .selection: ["انتخابات", "تعيين"].map { HouseOption(value: $0, label: $0) }
    case .governorate:
      Set(members.compactMap(\.governorateAr.filled)).sorted().map { HouseOption(value: $0, label: $0) }
    case .gender: [HouseOption(value: "M", label: "ذكر"), HouseOption(value: "F", label: "أنثى")]
    case .age: Self.ages
    case .social: Self.socials
    }
  }

  /// A chosen filter's label.
  func filterLabel(_ value: String) -> String {
    switch self {
    case .gender: value == "F" ? "أنثى" : "ذكر"
    default: label(value)
    }
  }

  private static let ages = [
    HouseOption(value: "lt30", label: "أقل من 30"),
    HouseOption(value: "30s", label: "30-39"),
    HouseOption(value: "40s", label: "40-49"),
    HouseOption(value: "50s", label: "50-59"),
    HouseOption(value: "60p", label: "60+"),
    HouseOption(value: unknown, label: unknown)
  ]

  private static let socials = [
    HouseOption(value: "has_social", label: "لديه حساب"),
    HouseOption(value: "no_social", label: "بدون حساب")
  ]
}

// MARK: - Rules

/// The website's counting and grouping rules for the 2026 assembly.
enum HouseRoster {
  static let statuses = [
    HouseOption(value: "active", label: "نشط"),
    HouseOption(value: "resigned", label: "مستقيل"),
    HouseOption(value: "dead", label: "متوفى"),
    HouseOption(value: "inactive", label: "غير نشط")
  ]

  /// `ageGroupOf`: the age this year, from the birth year only.
  static func ageGroup(birthYear: Int?, year: Int) -> String {
    guard let born = birthYear, (1900...2100).contains(born) else { return HouseDimension.unknown }
    switch year - born {
    case ..<30: return "lt30"
    case ..<40: return "30s"
    case ..<50: return "40s"
    case ..<60: return "50s"
    default: return "60p"
    }
  }

  /// A blank status reads as active.
  static func status(of member: some HouseRecord) -> String {
    member.status.isEmpty ? "active" : member.status
  }

  static func active<M: HouseRecord>(_ members: [M]) -> [M] {
    members.filter { status(of: $0) == "active" }
  }

  /// The page header's numbers: every member, then the active men and women.
  static func headcount(_ members: [some HouseRecord]) -> (total: Int, male: Int, female: Int) {
    let active = active(members)
    let female = active.count(where: { $0.gender == "F" })
    return (members.count, active.count - female, female)
  }

  /// How many members have each status.
  static func statusCounts(_ members: [some HouseRecord]) -> [String: Int] {
    members.reduce(into: [:]) { counts, member in counts[status(of: member), default: 0] += 1 }
  }

  /// The chart's groups, largest first. Groups of one size keep the order of
  /// their first member, as the website's stable sort does.
  static func breakdown(_ active: [some HouseRecord], by dimension: HouseDimension, year: Int) -> [HouseGroupCount] {
    var order: [String] = []
    var counts: [String: Int] = [:]
    for member in active {
      let group = dimension.group(of: member, year: year)
      if counts[group] == nil {
        order.append(group)
      }
      counts[group, default: 0] += 1
    }
    return order.enumerated()
      .sorted { counts[$0.element, default: 0] > counts[$1.element, default: 0] || (counts[$0.element] == counts[$1.element] && $0.offset < $1.offset) }
      .map { HouseGroupCount(group: $0.element, count: counts[$0.element, default: 0]) }
  }

  /// JavaScript's `toFixed(1)` of the share in percent. `String(format:)`
  /// rounds an exact tie (12.25, 12.75) to even, JavaScript rounds it up.
  static func percent(_ part: Int, of total: Int) -> String {
    guard total > 0 else { return "0.0" }
    let value = Double(part) / Double(total) * 100
    let quarters = value * 4
    let tie = quarters == quarters.rounded() && Int(quarters) % 2 != 0
    return String(format: "%.1f", tie ? (value * 10 + 0.5).rounded(.down) / 10 : value)
  }

  /// The member list (`MemberTable2026.tsx`): the name matches the search,
  /// each chosen filter matches, and the status is the chosen one.
  static func matching<M: HouseRecord>(
    _ members: [M],
    query: String,
    filters: [HouseDimension: String],
    status: String,
    year: Int
  ) -> [M] {
    members.filter { member in
      member.nameAr.matches(query)
        && Self.status(of: member) == status
        && filters.allSatisfy { $0.key.filterValue(of: member, year: year) == $0.value }
    }
  }

  /// The members under one governorate heading.
  struct GovernorateGroup<Member> {
    let label: String
    let members: [Member]
  }

  /// One group per governorate in the website's order (`sort_order` of the
  /// governorates table), each sorted by name.
  static func byGovernorate<M: HouseRecord>(_ members: [M]) -> [GovernorateGroup<M>] {
    let grouped = Dictionary(grouping: members) { (member: M) -> String in
      member.governorateDisplayAr.filled ?? member.governorateAr.filled ?? HouseDimension.unknown
    }
    let ranked: [(rank: Int, group: GovernorateGroup<M>)] = grouped.map { label, members in
      let rank = governorateOrder.firstIndex(of: members.first?.governorateId ?? "") ?? 999
      return (rank, GovernorateGroup(label: label, members: byName(members)))
    }
    return ranked
      .sorted { $0.rank < $1.rank || ($0.rank == $1.rank && arabicOrder($0.group.label, $1.group.label)) }
      .map(\.group)
  }

  /// Whether two names are one person's: the same once folded, without spaces
  /// or dots, as the CV import pairs a CV with a member (`ArabicPersonName`).
  static func sameName(_ lhs: String, _ rhs: String) -> Bool {
    let key = { (name: String) in name.normalizedArabic.filter { $0 != " " && $0 != "." } }
    return !key(lhs).isEmpty && key(lhs) == key(rhs)
  }

  /// The other members for the same governorate, as the member page lists them.
  static func peers<M: HouseRecord>(of member: M, in members: [M]) -> [M] {
    byName(members.filter { $0.governorateAr == member.governorateAr && $0.memberNumber != member.memberNumber })
  }

  private static func byName<M: HouseRecord>(_ members: [M]) -> [M] {
    members.sorted { arabicOrder($0.nameAr, $1.nameAr) }
  }

  private static func arabicOrder(_ lhs: String, _ rhs: String) -> Bool {
    lhs.compare(rhs, locale: Locale(identifier: "ar")) == .orderedAscending
  }

  /// `sort_order` in `resources/data/governorates.json`. The app's bundled
  /// copy of that table leaves the column out.
  private static let governorateOrder = [
    "damascus",
    "aleppo",
    "rural-damascus",
    "homs",
    "hama",
    "latakia",
    "idlib",
    "hasakah",
    "deir-ez-zor",
    "raqqa",
    "daraa",
    "tartus",
    "sweida",
    "quneitra"
  ]
}

extension HouseRecord {
  /// `hasSocialMedia`: a Facebook or an X link that is not blank.
  var hasSocialAccount: Bool {
    facebookUrl.nonEmpty != nil || twitterUrl.nonEmpty != nil
  }
}

extension String? {
  /// The value unless it is missing or empty: JavaScript's `value || fallback`.
  var filled: String? {
    guard let self, !self.isEmpty else { return nil }
    return self
  }
}

// MARK: - Seats

/// One seat on the chart, in a 400 × 196 canvas whose centre is (200, 188).
struct HouseSeat: Identifiable, Equatable {
  let id: String
  let point: CGPoint
  let group: String
}

enum HemicycleLayout {
  static let size = CGSize(width: 400, height: 196)
  static let dotRadius = 4.2
  private static let center = CGPoint(x: 200, y: 188)
  private static let innerRadius = 72.0
  private static let outerRadius = 178.0
  private static let rows = 7

  /// `hemicycleWedges`: seven half rings, outer rings holding more seats.
  /// Each ring splits its seats between the groups in proportion, so every
  /// group fills a wedge. The first group in `order` sits on the right.
  static func seats<M: HouseRecord>(for members: [M], dimension: HouseDimension, order: [String], year: Int) -> [HouseSeat] {
    let count = members.count
    guard count > 0, !order.isEmpty else { return [] }
    let radii = (0..<rows).map { innerRadius + (outerRadius - innerRadius) * Double($0 + 1) / Double(rows) }
    let radiusSum = radii.reduce(0, +)
    var caps = radii.map { max(1, Int((Double(count) * $0 / radiusSum).rounded())) }
    var difference = count - caps.reduce(0, +)
    var index = rows - 1
    while difference != 0, index >= -rows * 4 {
      caps[((index % rows) + rows) % rows] += difference.signum()
      difference -= difference.signum()
      index -= 1
    }

    var byGroup: [String: [M]] = [:]
    for member in members {
      byGroup[dimension.group(of: member, year: year), default: []].append(member)
    }
    var taken: [String: Int] = [:]
    var seats: [HouseSeat] = []

    for (row, cap) in caps.enumerated() {
      // The floor of each group's exact share, then one more seat each by
      // largest remainder. The website walks the groups in that rank order
      // from here on, so this does too.
      let exact = order.map { Double(byGroup[$0]?.count ?? 0) * Double(cap) / Double(count) }
      var shares = exact.map { Int($0.rounded(.down)) }
      let ranked = order.indices.sorted { lhs, rhs in
        let left = exact[lhs] - exact[lhs].rounded(.down)
        let right = exact[rhs] - exact[rhs].rounded(.down)
        return left > right || (left == right && lhs < rhs)
      }
      var left = cap - shares.reduce(0, +)
      for position in ranked where left > 0 {
        shares[position] += 1
        left -= 1
      }
      func available(_ position: Int) -> Int {
        (byGroup[order[position]]?.count ?? 0) - taken[order[position], default: 0]
      }
      for position in ranked where shares[position] > available(position) {
        left += shares[position] - available(position)
        shares[position] = available(position)
      }
      var step = 0
      while left > 0, step <= count + order.count {
        let position = ranked[step % ranked.count]
        if available(position) - shares[position] > 0 {
          shares[position] += 1
          left -= 1
        }
        step += 1
      }

      // Left to right on screen.
      var slot = 0
      for position in order.indices.reversed() {
        let group = order[position]
        for _ in 0..<max(0, shares[position]) {
          let angle = Double.pi * (1 - (Double(slot) + 0.5) / Double(cap))
          let next = taken[group, default: 0]
          taken[group] = next + 1
          if let list = byGroup[group], next < list.count {
            seats.append(HouseSeat(
              id: list[next].memberNumber ?? list[next].nameAr,
              point: CGPoint(x: center.x + radii[row] * cos(angle), y: center.y - radii[row] * sin(angle)),
              group: group
            ))
          }
          slot += 1
        }
      }
    }
    return seats
  }
}
