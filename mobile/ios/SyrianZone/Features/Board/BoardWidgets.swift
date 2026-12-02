import Foundation

// What the app knows about each widget: the website's declarations
// (`resources/js/Pages/Board/_widgets/*/index.ts`), in the gallery's order.
// A widget id is written into saved boards and never changes.

// MARK: - Declarations

struct BoardSize: Equatable, Sendable {
  var w: Int
  var h: Int
}

enum BoardCategory: String, CaseIterable, Identifiable, Sendable {
  case time, personal, community, places, food

  var id: String {
    rawValue
  }

  var label: String {
    switch self {
    case .time: "الوقت والعبادات"
    case .personal: "الإنتاجية والشخصي"
    case .community: "المجتمع والأخبار"
    case .places: "الأماكن والمواصلات"
    case .food: "المطبخ والمأكولات"
    }
  }
}

/// One setting of a widget, drawn by the settings page from this description.
struct BoardField: Identifiable, Sendable {
  enum Kind: Sendable {
    case toggle
    case number(ClosedRange<Int>)
    case select([Option])
  }

  struct Option: Identifiable, Sendable {
    let value: String
    let label: String

    var id: String {
      value
    }
  }

  let key: String
  let label: String
  let kind: Kind
  /// What a new widget stores, and what a missing key reads as.
  let fallback: BoardJSON

  var id: String {
    key
  }
}

struct BoardWidgetDefinition: Identifiable, Sendable {
  let id: String
  let name: String
  let description: String
  let systemImage: String
  let category: BoardCategory
  let defaultSize: BoardSize
  let minSize: BoardSize
  let maxSize: BoardSize
  var fields: [BoardField] = []
  /// Whether a board may hold more than one.
  var multiple = true
  /// Its place and size on a new board; nil keeps it in the gallery only.
  var seed: (order: Int, size: BoardSize)?

  var defaultConfig: [String: BoardJSON] {
    Dictionary(uniqueKeysWithValues: fields.map { ($0.key, $0.fallback) })
  }

  /// The widths and heights the settings page offers.
  var widths: [Int] {
    [2, 3, 4, 6, 8, BoardLimits.columns].filter { (minSize.w...maxSize.w).contains($0) }
  }

  var heights: [Int] {
    [1, 2, 3, 4, 6, BoardLimits.rows].filter { (minSize.h...maxSize.h).contains($0) }
  }
}

extension BoardSize {
  /// The size as it may be stored: inside the grid, and inside the widget's
  /// own bounds when this build knows the widget.
  func clamped(to definition: BoardWidgetDefinition?) -> BoardSize {
    let minimum = BoardSize(w: max(1, definition?.minSize.w ?? 1), h: max(1, definition?.minSize.h ?? 1))
    let maximum = BoardSize(
      w: max(minimum.w, min(BoardLimits.columns, definition?.maxSize.w ?? BoardLimits.columns)),
      h: max(minimum.h, min(BoardLimits.rows, definition?.maxSize.h ?? BoardLimits.rows))
    )
    return BoardSize(w: min(max(w, minimum.w), maximum.w), h: min(max(h, minimum.h), maximum.h))
  }
}

// MARK: - Registry

enum BoardWidgets {
  /// The prayer widget's "follow my governorate" choice: not a governorate.
  static let followGovernorate = "auto"
  /// The events widget's "every governorate" choice.
  static let allGovernorates = "all"

  static let feedSources = [
    option("jard", "موجز أخبار سوريا"),
    option("sana", "سانا"),
    option("halab-today", "حلب اليوم"),
    option("syrian-observer", "ذا سيريان أوبزرفر")
  ]

  private static let governorates = SyrianGovernorate.allCases.map { option($0.rawValue, $0.nameAr) }

  private static let prayerMethods = [
    option("3", "رابطة العالم الإسلامي (سوريا)"),
    option("5", "الهيئة المصرية للمساحة"),
    option("4", "جامعة أم القرى (مكة)"),
    option("1", "كراتشي"),
    option("2", "أمريكا الشمالية (ISNA)")
  ]

  private static let guideSorts = [
    option("submissions", "الأكثر مساهمة"),
    option("saves", "الأكثر حفظاً"),
    option("recent", "النشطون مؤخراً")
  ]

  private static func option(_ value: String, _ label: String) -> BoardField.Option {
    BoardField.Option(value: value, label: label)
  }

  private static func select(_ key: String, _ label: String, _ options: [BoardField.Option], _ fallback: String) -> BoardField {
    BoardField(key: key, label: label, kind: .select(options), fallback: .string(fallback))
  }

  private static func number(_ key: String, _ label: String, _ range: ClosedRange<Int>, _ fallback: Int) -> BoardField {
    BoardField(key: key, label: label, kind: .number(range), fallback: .int(fallback))
  }

  private static func toggle(_ key: String, _ label: String, _ fallback: Bool) -> BoardField {
    BoardField(key: key, label: label, kind: .toggle, fallback: .bool(fallback))
  }

  private static func size(_ w: Int, _ h: Int) -> BoardSize {
    BoardSize(w: w, h: h)
  }

  /// One line a widget, so the table reads like the website's declarations.
  /// By category, then by place on a new board, then by id.
  static let all: [BoardWidgetDefinition] = [
    BoardWidgetDefinition(id: "weather", name: "الطقس", description: "درجة الحرارة والحالة الجوية", systemImage: "cloud.sun", category: .time, defaultSize: size(4, 2), minSize: size(3, 1), maxSize: size(6, 2), fields: [select("governorate", "المحافظة", governorates, "damascus")], seed: (1, size(4, 2))),
    BoardWidgetDefinition(id: "prayer", name: "مواقيت الصلاة", description: "الصلاة القادمة والوقت المتبقي، في محافظتك أو في مدينة تختارها", systemImage: "moon", category: .time, defaultSize: size(4, 2), minSize: size(3, 1), maxSize: size(6, 4), fields: [select("governorate", "المحافظة", [option(followGovernorate, "محافظتي في الروزنامة")] + governorates, followGovernorate), select("method", "طريقة الحساب", prayerMethods, "3")], multiple: false, seed: (2, size(4, 2))),
    BoardWidgetDefinition(id: "clock", name: "الساعة", description: "الوقت والتاريخ الحالي", systemImage: "clock", category: .time, defaultSize: size(4, 2), minSize: size(2, 1), maxSize: size(12, 2), fields: [select("format", "صيغة الوقت", [option("24", "24 ساعة"), option("12", "12 ساعة")], "24"), toggle("showDate", "إظهار التاريخ", true)], seed: (3, size(4, 2))),
    BoardWidgetDefinition(id: "quran", name: "إذاعة القرآن الكريم", description: "تلاوة متواصلة مع نصّ ما يُقرأ، في الركن الإسلامي", systemImage: "dot.radiowaves.left.and.right", category: .time, defaultSize: size(4, 2), minSize: size(3, 2), maxSize: size(6, 3), seed: (4, size(4, 2))),
    BoardWidgetDefinition(id: "pomodoro", name: "مؤقّت بومودورو", description: "جلسات عمل وراحة بمؤقّت بسيط", systemImage: "timer", category: .personal, defaultSize: size(4, 2), minSize: size(3, 2), maxSize: size(6, 4), fields: [number("work", "دقائق العمل", 5...90, 25), number("rest", "دقائق الراحة", 1...30, 5)], multiple: false, seed: (5, size(4, 2))),
    BoardWidgetDefinition(id: "notes", name: "ملاحظات", description: "ملاحظات سريعة تبقى معك", systemImage: "note.text", category: .personal, defaultSize: size(6, 3), minSize: size(3, 2), maxSize: size(12, 6), seed: (9, size(6, 3))),
    BoardWidgetDefinition(id: "todo", name: "مهامي", description: "قائمة مهام قصيرة تبقى معك", systemImage: "checklist", category: .personal, defaultSize: size(4, 4), minSize: size(3, 2), maxSize: size(12, 8), fields: [toggle("hideCompleted", "إخفاء المنجزة", false)], seed: (10, size(6, 3))),
    BoardWidgetDefinition(id: "rss", name: "الأخبار", description: "آخر العناوين من مصدر إخباري سوري", systemImage: "newspaper", category: .community, defaultSize: size(6, 3), minSize: size(3, 2), maxSize: size(12, 6), fields: [select("source", "المصدر", feedSources, "jard")], seed: (7, size(6, 3))),
    BoardWidgetDefinition(id: "answers", name: "إجابات سوريا", description: "أحدث الأسئلة من إجابات سوريا", systemImage: "bubble.left.and.bubble.right", category: .community, defaultSize: size(6, 3), minSize: size(3, 2), maxSize: size(12, 6), fields: [number("limit", "عدد الأسئلة", 3...20, 8)], multiple: false, seed: (8, size(6, 3))),
    BoardWidgetDefinition(id: "events-today", name: "فعاليات اليوم", description: "الفعاليات الجارية اليوم في محافظتك", systemImage: "calendar", category: .community, defaultSize: size(6, 3), minSize: size(3, 2), maxSize: size(12, 6), fields: [select("governorate", "المحافظة", governorates + [option(allGovernorates, "كل سوريا")], "damascus")]),
    BoardWidgetDefinition(id: "guides", name: "المرشدون", description: "أكثر المساهمين في مشوار", systemImage: "person.2", category: .community, defaultSize: size(6, 3), minSize: size(3, 2), maxSize: size(12, 6), fields: [select("sort", "الترتيب", guideSorts, "submissions")]),
    BoardWidgetDefinition(id: "places-nearby", name: "أماكن قريبة", description: "مشاوير قريبة من موقعك", systemImage: "mappin.and.ellipse", category: .places, defaultSize: size(6, 3), minSize: size(3, 2), maxSize: size(12, 6), fields: [number("radius_km", "نطاق البحث (كم)", 1...25, 10)], multiple: false),
    BoardWidgetDefinition(id: "transit-cities", name: "المواصلات", description: "المدن وعدد الخطوط المنشورة", systemImage: "bus", category: .places, defaultSize: size(6, 3), minSize: size(3, 2), maxSize: size(12, 6), multiple: false),
    BoardWidgetDefinition(id: "recipe", name: "وصفة اليوم", description: "وصفة سورية مختارة كل يوم من وصفاتنا", systemImage: "fork.knife", category: .food, defaultSize: size(4, 3), minSize: size(3, 2), maxSize: size(6, 5), multiple: false, seed: (6, size(4, 3)))
  ]

  static func definition(_ id: String) -> BoardWidgetDefinition? {
    all.first { $0.id == id }
  }

  /// The board a new visitor starts with, as the website seeds it. Its ids
  /// are fixed, so it is the same board until the first edit stores it.
  static let seeded = BoardDocument(
    activeId: "d_main",
    updatedAt: BoardDocument.stamp(Date(timeIntervalSince1970: 0)),
    dashboards: [
      BoardDashboard(
        id: "d_main",
        name: "الرئيسية",
        widgets: all
          .compactMap { definition in definition.seed.map { (definition, $0) } }
          .sorted { $0.1.order < $1.1.order }
          .map { definition, seed in
            let size = seed.size.clamped(to: definition)
            return BoardWidget(i: "w_\(definition.id)", d: definition.id, w: size.w, h: size.h, c: definition.defaultConfig)
          }
      )
    ]
  )
}

// MARK: - Grid

/// Where the widgets go. Position is list order: there is no x or y in the
/// document, and one stored width serves every screen.
enum BoardLayout {
  struct Frame: Equatable, Sendable {
    var column: Int
    var row: Int
    var span: Int
    var rows: Int
  }

  /// The website's three grids (2, 6 and 12 columns), chosen by the width the
  /// grid really has: a phone gets 2, a wide window 12. A wide window caps
  /// its reading width at 680 points, of which the grid has 648.
  static func columns(forWidth width: Double) -> Int {
    width < 500 ? 2 : width < 600 ? 6 : BoardLimits.columns
  }

  /// CSS `grid-auto-flow: dense`: each widget, in order, takes the first free
  /// place that fits it, so a narrow one fills the gap a wide one left.
  static func pack(_ sizes: [BoardSize], columns: Int) -> [Frame] {
    var taken = Set<Int>()
    return sizes.map { size -> Frame in
      let span = min(size.w, columns)
      var origin = 0
      while true {
        let row = origin / columns
        let column = origin % columns
        let cells = (row..<row + size.h).flatMap { line in (column..<column + span).map { line * columns + $0 } }
        if column + span <= columns, taken.isDisjoint(with: cells) {
          taken.formUnion(cells)
          return Frame(column: column, row: row, span: span, rows: size.h)
        }
        origin += 1
      }
    }
  }
}

// MARK: - Data

/// Where the person is, for the nearby places widget.
struct BoardPosition: Equatable, Sendable {
  var latitude: Double
  var longitude: Double
}

/// What a widget asks the server for, from its settings. Widgets with the same
/// question share one answer.
enum BoardQuery: Hashable, Sendable {
  case weather(SyrianGovernorate)
  case prayer(SyrianGovernorate, method: Int, day: String)
  /// nil is every governorate.
  case events(SyrianGovernorate?, day: String)
  case guides(sort: String)
  /// Rounded to about 100 metres, so a second fix nearby is the same question.
  case nearby(latitude: Double, longitude: Double, radiusKm: Int)
  case transit
  case answers(limit: Int)
  case feed(source: String)
  case recipe(day: String)

  /// nil for a widget that reads nothing, and for nearby places before the
  /// person shares a position. `governorate` and `method` are the app's own
  /// choices (the Roznama's), which a prayer widget follows until its
  /// settings pin others.
  init?(
    _ widget: BoardWidget,
    day: String,
    governorate: SyrianGovernorate,
    method: Int,
    position: BoardPosition?
  ) {
    let pinned = widget.c["governorate"]?.string
    switch widget.d {
    case "weather":
      self = .weather(pinned.flatMap(SyrianGovernorate.init(rawValue:)) ?? .damascus)
    case "prayer":
      self = .prayer(
        pinned.flatMap(SyrianGovernorate.init(rawValue:)) ?? governorate,
        method: widget.c["method"]?.int ?? method,
        day: day
      )
    case "events-today":
      self = .events(pinned == BoardWidgets.allGovernorates ? nil : pinned.flatMap(SyrianGovernorate.init(rawValue:)) ?? .damascus, day: day)
    case "guides":
      self = .guides(sort: widget.c["sort"]?.string ?? "submissions")
    case "places-nearby":
      guard let position else { return nil }
      self = .nearby(
        latitude: (position.latitude * 1000).rounded() / 1000,
        longitude: (position.longitude * 1000).rounded() / 1000,
        radiusKm: min(max(widget.c["radius_km"]?.int ?? 10, 1), 25)
      )
    case "transit-cities":
      self = .transit
    case "answers":
      self = .answers(limit: min(max(widget.c["limit"]?.int ?? 8, 3), 20))
    case "rss":
      self = .feed(source: widget.c["source"]?.string ?? "jard")
    case "recipe":
      self = .recipe(day: day)
    default:
      return nil
    }
  }
}

// MARK: - To-do items

/// The to-do widget's list, which lives in its settings as
/// `items: [{ id, text, done }]`. Edits change the stored array in place, so
/// an item's other keys survive.
struct BoardTodoItem: Equatable, Identifiable, Sendable {
  static let limit = 50
  static let textLength = 200

  let id: String
  let text: String
  let done: Bool

  init?(json: BoardJSON) {
    guard case .object(let fields) = json, let id = fields["id"]?.string, let text = fields["text"]?.string else { return nil }
    self.id = id
    self.text = text
    done = fields["done"] == .bool(true)
  }

  static func items(in config: [String: BoardJSON]) -> [BoardTodoItem] {
    guard case .array(let rows)? = config["items"] else { return [] }
    return Array(rows.compactMap(BoardTodoItem.init(json:)).prefix(limit))
  }

  /// The settings patch that adds a task; nil for blank text or a full list.
  static func adding(_ text: String, id: String, to config: [String: BoardJSON]) -> [String: BoardJSON]? {
    let text = text.trimmingCharacters(in: .whitespacesAndNewlines).clipped(toUTF16: textLength)
    guard !text.isEmpty, items(in: config).count < limit else { return nil }
    return ["items": .array(rows(in: config) + [.object(["id": .string(id), "text": .string(text), "done": .bool(false)])])]
  }

  static func toggling(_ id: String, in config: [String: BoardJSON]) -> [String: BoardJSON] {
    ["items": .array(rows(in: config).map { row in
      guard case .object(var fields) = row, fields["id"] == .string(id) else { return row }
      fields["done"] = .bool(fields["done"] != .bool(true))
      return .object(fields)
    })]
  }

  static func removing(_ id: String, from config: [String: BoardJSON]) -> [String: BoardJSON] {
    ["items": .array(rows(in: config).filter { row in
      guard case .object(let fields) = row else { return true }
      return fields["id"] != .string(id)
    })]
  }

  private static func rows(in config: [String: BoardJSON]) -> [BoardJSON] {
    if case .array(let rows)? = config["items"] {
      rows
    } else {
      []
    }
  }
}
