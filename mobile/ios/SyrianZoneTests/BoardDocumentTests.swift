@testable import SyrianZone
import Foundation
import Testing

/// The board document is shared with the website and permanent: these are the
/// website's own cases (`resources/js/Pages/Board/_lib/registry.test.ts`,
/// `layout.test.ts`, `_widgets/prayer/index.test.ts`) plus the app's rule that
/// nothing it does not understand is lost.
struct BoardDocumentTests {
  // MARK: - Fixtures

  /// A v1 document written by the shipped website: two boards, a widget this
  /// build does not know, a large and a small size, nested settings.
  static let stored = """
  {
    "v": 1,
    "activeId": "d_main",
    "updatedAt": "2026-07-18T09:12:44.120Z",
    "dashboards": [
      {
        "id": "d_main",
        "name": "الرئيسية",
        "widgets": [
          { "i": "w_k3n1", "d": "clock", "w": 4, "h": 2, "c": { "format": "24", "showDate": true } },
          { "i": "w_k3n2", "d": "todo", "w": 12, "h": 8, "c": { "hideCompleted": false, "items": [{ "id": "t1", "text": "نداء", "done": true }] } },
          { "i": "w_k3n3", "d": "rss", "w": 6, "h": 3, "c": { "source": "sana" } }
        ]
      },
      {
        "id": "d_second",
        "name": "ثانية",
        "widgets": [
          { "i": "w_k3n4", "d": "added-on-another-device", "w": 2, "h": 1, "c": { "keep": ["me"], "nested": { "a": 1 } } },
          { "i": "w_k3n5", "d": "notes", "w": 2, "h": 1, "c": {} }
        ]
      }
    ]
  }
  """

  static func json(_ text: String) throws -> BoardJSON {
    try JSONDecoder().decode(BoardJSON.self, from: Data(text.utf8))
  }

  static func document(_ text: String = stored) throws -> BoardDocument {
    try JSONDecoder().decode(BoardDocument.self, from: Data(text.utf8))
  }

  /// A one-board document holding `widgets` (JSON objects, comma separated).
  static func board(_ widgets: String) throws -> BoardDocument {
    try document("""
    { "v": 1, "activeId": "d_main", "updatedAt": "2026-07-18T09:12:44.120Z",
      "dashboards": [{ "id": "d_main", "name": "الرئيسية", "widgets": [\(widgets)] }] }
    """)
  }

  static func definition(_ id: String) throws -> BoardWidgetDefinition {
    try #require(BoardWidgets.definition(id))
  }

  // MARK: - Round trip

  @Test
  func aStoredDocumentRoundTripsUnchanged() throws {
    let original = try Self.json(Self.stored)
    let document = try #require(BoardDocument(json: original))
    #expect(document.json == original)

    let written = try JSONEncoder().encode(document)
    #expect(try JSONDecoder().decode(BoardJSON.self, from: written) == original)
    #expect(try JSONDecoder().decode(BoardDocument.self, from: written) == document)
  }

  @Test
  func anUnknownWidgetKeepsItsTypeAndSettingsThroughEdits() throws {
    var document = try Self.document()
    document.selectDashboard("d_second")
    document.resizeWidget("w_k3n5", to: BoardSize(w: 6, h: 3))
    document.configureWidget("w_k3n5", ["text": .string("ملاحظة")])
    document.moveWidget("w_k3n5", to: "w_k3n4")

    let ghost = try #require(document.active.widgets.last)
    #expect(ghost.d == "added-on-another-device")
    #expect(try ghost.json == (Self.json(#"{ "i": "w_k3n4", "d": "added-on-another-device", "w": 2, "h": 1, "c": { "keep": ["me"], "nested": { "a": 1 } } }"#)))
  }

  @Test
  func fieldsThisBuildDoesNotKnowAreWrittenBack() throws {
    let text = """
    { "v": 1, "activeId": "d_main", "updatedAt": "2026-07-18T09:12:44.120Z", "theme": { "accent": "green" },
      "dashboards": [{ "id": "d_main", "name": "الرئيسية", "icon": "home", "widgets": [
        { "i": "w_a", "d": "clock", "w": 4, "h": 2, "c": { "format": "12", "zone": "Asia/Damascus" }, "pinned": true, "x": 1.5 }
      ] }] }
    """
    var document = try Self.document(text)
    #expect(try document.json == (Self.json(text)))

    document.configureWidget("w_a", ["format": .string("24")])
    document.renameDashboard("d_main", to: "بيتي")
    let written = try JSONDecoder().decode(BoardJSON.self, from: JSONEncoder().encode(document))
    let expected = text.replacingOccurrences(of: "\"12\"", with: "\"24\"").replacingOccurrences(of: "الرئيسية", with: "بيتي")
    #expect(try written == (Self.json(expected)))
  }

  @Test
  func emptySettingsFromPHPBecomeAnObject() throws {
    // PHP stores `{}` as `[]`; the website coerces it back, and so does this.
    let document = try Self.board(#"{ "i": "w_a", "d": "notes", "w": 6, "h": 3, "c": [] }"#)
    #expect(document.active.widgets[0].c == [:])
    #expect(try document.active.widgets[0].json == (Self.json(#"{ "i": "w_a", "d": "notes", "w": 6, "h": 3, "c": {} }"#)))
  }

  @Test(arguments: [
    "null",
    "[]",
    #"{ "v": 99, "activeId": "d", "updatedAt": "x", "dashboards": [{ "id": "d", "name": "n", "widgets": [] }] }"#,
    #"{ "v": 1, "activeId": "d", "updatedAt": "x", "dashboards": [] }"#,
    #"{ "v": 1, "activeId": "d", "updatedAt": "x", "dashboards": [{ "id": "d", "name": "", "widgets": [] }] }"#,
    #"{ "v": 1, "activeId": "d", "updatedAt": "x", "dashboards": [{ "id": "d", "name": "n" }] }"#,
    #"{ "v": 1, "activeId": 4, "updatedAt": "x", "dashboards": [{ "id": "d", "name": "n", "widgets": [] }] }"#
  ])
  func aDocumentTheFormatCannotHoldIsRefused(text: String) throws {
    #expect(try BoardDocument(json: Self.json(text)) == nil)
    #expect(throws: (any Error).self) { try Self.document(text) }
  }

  @Test
  func whatCannotBeRepresentedIsDroppedAsTheWebsiteDropsIt() throws {
    let widgets = (1...45).map { #"{ "i": "w_\#($0)", "d": "clock", "w": 4, "h": 1, "c": {} }"# }
    let broken = [
      #"{ "i": "w_wide", "d": "clock", "w": 13, "h": 1, "c": {} }"#,
      #"{ "i": "w_tall", "d": "clock", "w": 4, "h": 9, "c": {} }"#,
      #"{ "i": "w_half", "d": "clock", "w": 2.5, "h": 1, "c": {} }"#,
      #"{ "i": "", "d": "clock", "w": 4, "h": 1, "c": {} }"#,
      #"{ "d": "clock", "w": 4, "h": 1, "c": {} }"#
    ]
    let document = try Self.board((broken + widgets).joined(separator: ","))
    #expect(document.active.widgets.count == BoardLimits.widgets)
    #expect(document.active.widgets.first?.i == "w_1")

    let boards = (1...12).map { #"{ "id": "d_\#($0)", "name": "لوحة", "widgets": [] }"# }.joined(separator: ",")
    let many = try Self.document(#"{ "v": 1, "activeId": "d_missing", "updatedAt": "x", "dashboards": [\#(boards)] }"#)
    #expect(many.dashboards.count == BoardLimits.dashboards)
    #expect(many.activeId == "d_1")
  }

  // MARK: - Registry

  @Test
  func everyWidgetIsRegisteredOnceInTheGalleryOrder() {
    let ids = BoardWidgets.all.map(\.id)
    #expect(Set(ids).count == ids.count)
    #expect(ids.sorted() == [
      "answers",
      "clock",
      "events-today",
      "guides",
      "notes",
      "places-nearby",
      "pomodoro",
      "prayer",
      "quran",
      "recipe",
      "rss",
      "todo",
      "transit-cities",
      "weather"
    ])
    #expect(BoardWidgets.definition("no-such-widget") == nil)

    let order = BoardCategory.allCases
    let sorted = BoardWidgets.all.sorted { first, second in
      let categories = (order.firstIndex(of: first.category) ?? 0, order.firstIndex(of: second.category) ?? 0)
      if categories.0 != categories.1 {
        return categories.0 < categories.1
      }
      let seeds = (first.seed?.order ?? .max, second.seed?.order ?? .max)
      return seeds.0 != seeds.1 ? seeds.0 < seeds.1 : first.id < second.id
    }
    #expect(sorted.map(\.id) == ids)
  }

  @Test
  func declaredSizesAreInsideTheGridAndTheSettingsOfferOnlyThose() {
    for definition in BoardWidgets.all {
      #expect(definition.minSize.w >= 1 && definition.minSize.h >= 1, "\(definition.id)")
      #expect(definition.maxSize.w <= BoardLimits.columns && definition.maxSize.h <= BoardLimits.rows, "\(definition.id)")
      #expect(definition.defaultSize.clamped(to: definition) == definition.defaultSize, "\(definition.id)")
      #expect(definition.widths.contains(definition.defaultSize.w), "\(definition.id)")
      #expect(definition.heights.contains(definition.defaultSize.h), "\(definition.id)")
      #expect(definition.widths.allSatisfy { (definition.minSize.w...definition.maxSize.w).contains($0) }, "\(definition.id)")
      #expect(definition.heights.allSatisfy { (definition.minSize.h...definition.maxSize.h).contains($0) }, "\(definition.id)")

      #expect(BoardSize(w: 99, h: 99).clamped(to: definition) == definition.maxSize, "\(definition.id)")
      #expect(BoardSize(w: 0, h: 0).clamped(to: definition) == definition.minSize, "\(definition.id)")
    }
    #expect(BoardSize(w: 99, h: 99).clamped(to: nil) == BoardSize(w: BoardLimits.columns, h: BoardLimits.rows))
    #expect(BoardSize(w: -5, h: 0).clamped(to: nil) == BoardSize(w: 1, h: 1))
  }

  @Test
  func theSeededBoardIsTheWebsites() throws {
    let widgets = BoardWidgets.seeded.active.widgets
    #expect(widgets.map(\.d) == ["weather", "prayer", "clock", "quran", "pomodoro", "recipe", "rss", "answers", "notes", "todo"])
    #expect(Set(widgets.map(\.i)).count == widgets.count)
    for widget in widgets {
      let definition = try Self.definition(widget.d)
      #expect(BoardSize(w: widget.w, h: widget.h) == definition.seed?.size.clamped(to: definition), "\(widget.d)")
      #expect(widget.c == definition.defaultConfig, "\(widget.d)")
    }
    // The to-do list is seeded wider and shorter than a new one from the gallery.
    #expect(widgets.last.map { BoardSize(w: $0.w, h: $0.h) } == BoardSize(w: 6, h: 3))
    #expect(try Self.definition("clock").defaultConfig == ["format": .string("24"), "showDate": .bool(true)])
    #expect(BoardDocument(json: BoardWidgets.seeded.json) == BoardWidgets.seeded)
  }

  // MARK: - Widgets

  @Test
  func resizeIsClampedWhoeverAsks() throws {
    var document = try Self.board(#"{ "i": "w_clock", "d": "clock", "w": 4, "h": 2, "c": { "format": "24" } }, { "i": "w_ghost", "d": "ghost", "w": 4, "h": 2, "c": {} }"#)
    let clock = try Self.definition("clock")

    document.resizeWidget("w_clock", to: BoardSize(w: 40, h: 40))
    #expect(BoardSize(w: document.active.widgets[0].w, h: document.active.widgets[0].h) == clock.maxSize)
    document.resizeWidget("w_clock", to: BoardSize(w: 0, h: 0))
    #expect(BoardSize(w: document.active.widgets[0].w, h: document.active.widgets[0].h) == clock.minSize)

    // A widget this build does not know stays inside the grid's own caps.
    document.resizeWidget("w_ghost", to: BoardSize(w: 40, h: 40))
    #expect(BoardSize(w: document.active.widgets[1].w, h: document.active.widgets[1].h) == BoardSize(w: 12, h: 8))
  }

  @Test
  func addingAWidgetUsesItsDefaultsAndRespectsTheLimits() throws {
    var document = try Self.board("")
    try document.addWidget(Self.definition("clock"), id: "w_new")
    #expect(document.active.widgets == [BoardWidget(i: "w_new", d: "clock", w: 4, h: 2, c: ["format": .string("24"), "showDate": .bool(true)])])

    // One prayer widget a board; any number of clocks, up to 40 widgets.
    let prayer = try Self.definition("prayer")
    document.addWidget(prayer, id: "w_p1")
    #expect(!document.canAdd(prayer))
    document.addWidget(prayer, id: "w_p2")
    #expect(document.active.widgets.count == 2)

    for index in 0..<50 {
      try document.addWidget(Self.definition("clock"), id: "w_\(index)")
    }
    #expect(document.active.widgets.count == BoardLimits.widgets)
    #expect(try !document.canAdd(Self.definition("clock")))
  }

  @Test
  func settingsReachAWidgetOnABoardThatIsNoLongerOpen() throws {
    // A note on the first board saves its last edit after a switch to the second.
    var document = try Self.board(#"{ "i": "w_note", "d": "notes", "w": 6, "h": 3, "c": { "text": "أول", "keep": 1 } }"#)
    document.addDashboard(named: "ثانية", id: "d_b")
    #expect(document.activeId == "d_b")

    document.configureWidget("w_note", ["text": .string("آخر سطر")])
    #expect(document.dashboards[0].widgets[0].c == ["text": .string("آخر سطر"), "keep": .int(1)])
    #expect(document.activeId == "d_b")

    let before = document
    document.configureWidget("w_missing", ["text": .string("x")])
    #expect(document == before)
  }

  @Test
  func movingAWidgetPutsItInTheTargetsPlace() throws {
    var document = try Self.board(["a", "b", "c", "d"].map { #"{ "i": "\#($0)", "d": "clock", "w": 4, "h": 1, "c": {} }"# }.joined(separator: ","))
    document.moveWidget("a", to: "c")
    #expect(document.active.widgets.map(\.i) == ["b", "c", "a", "d"])
    document.moveWidget("d", to: "b")
    #expect(document.active.widgets.map(\.i) == ["d", "b", "c", "a"])
    document.moveWidget("d", to: "d")
    document.moveWidget("d", to: "missing")
    #expect(document.active.widgets.map(\.i) == ["d", "b", "c", "a"])

    document.removeWidget("b")
    #expect(document.active.widgets.map(\.i) == ["d", "c", "a"])
  }

  // MARK: - Boards

  @Test
  func boardsAreAddedRenamedSwitchedAndRemoved() throws {
    var document = try Self.document()
    document.addDashboard(named: "لوحة جديدة", id: "d_new")
    #expect(document.dashboards.map(\.id) == ["d_main", "d_second", "d_new"])
    #expect(document.activeId == "d_new")

    document.renameDashboard("d_new", to: "  عمل  ")
    #expect(document.active.name == "عمل")
    document.renameDashboard("d_new", to: "   ")
    #expect(document.active.name == "عمل")
    // 40 UTF-16 units at most, as the website and the server count, and never half a character.
    document.renameDashboard("d_new", to: String(repeating: "مَ", count: 30) + "🇸🇾")
    #expect(document.active.name == String(repeating: "مَ", count: 20))
    document.renameDashboard("d_new", to: String(repeating: "ا", count: 38) + "🇸🇾")
    #expect(document.active.name == String(repeating: "ا", count: 38))

    document.selectDashboard("d_missing")
    #expect(document.activeId == "d_new")
    document.selectDashboard("d_second")
    #expect(document.activeId == "d_second")

    // Removing the open board opens the first; removing another keeps the open one.
    document.removeDashboard("d_second")
    #expect(document.activeId == "d_main")
    document.removeDashboard("d_new")
    #expect(document.dashboards.map(\.id) == ["d_main"])
    document.removeDashboard("d_main")
    #expect(document.dashboards.map(\.id) == ["d_main"])

    for index in 0..<20 {
      document.addDashboard(named: "لوحة", id: "d_\(index)")
    }
    #expect(document.dashboards.count == BoardLimits.dashboards)
    #expect(document.activeId == "d_8")
  }

  // MARK: - Size and time

  @Test
  func theAccountCapCountsTheRequestAsABrowserEncodesIt() throws {
    func note(_ count: Int) throws -> BoardDocument {
      try Self.board(#"{ "i": "w_n", "d": "notes", "w": 6, "h": 3, "c": { "text": "\#(String(repeating: "ا", count: count))", "link": "https://syrian.zone/board" } }"#)
    }
    // Arabic is two bytes a letter, not a six byte escape, and a slash is one.
    let small = try note(25000)
    #expect(String(bytes: small.requestBody, encoding: .utf8)?.contains("https://syrian.zone/board") == true)
    #expect(small.requestBody.count > 50000 && small.requestBody.count < 51000)
    #expect(small.fitsAccount)
    #expect(try !note(33000).fitsAccount)

    let body = try JSONDecoder().decode([String: BoardDocument].self, from: small.requestBody)
    #expect(body == ["document": small])
  }

  @Test
  func stampsAreTheWebsitesISOStrings() {
    #expect(BoardDocument.stamp(Date(timeIntervalSince1970: 1_784_365_964.125)) == "2026-07-18T09:12:44.125Z")
    #expect(BoardWidgets.seeded.updatedAt == "1970-01-01T00:00:00.000Z")
  }

  // MARK: - Grid

  @Test
  func theGridHasTheWebsitesThreeWidths() {
    #expect(BoardLayout.columns(forWidth: 370) == 2)
    #expect(BoardLayout.columns(forWidth: 560) == 6)
    #expect(BoardLayout.columns(forWidth: 648) == 12)
    #expect(BoardLayout.columns(forWidth: 680) == 12)
  }

  @Test
  func widgetsPackInOrderAndANarrowOneFillsAGap() {
    func size(_ w: Int, _ h: Int) -> BoardSize {
      BoardSize(w: w, h: h)
    }
    func frame(_ column: Int, _ row: Int, _ span: Int, _ rows: Int) -> BoardLayout.Frame {
      BoardLayout.Frame(column: column, row: row, span: span, rows: rows)
    }
    let seeded = BoardWidgets.seeded.active.widgets.map { size($0.w, $0.h) }

    // Three to a row, then the taller recipe beside two halves.
    #expect(BoardLayout.pack(seeded, columns: 12) == [
      frame(0, 0, 4, 2),
      frame(4, 0, 4, 2),
      frame(8, 0, 4, 2),
      frame(0, 2, 4, 2),
      frame(4, 2, 4, 2),
      frame(8, 2, 4, 3),
      frame(0, 4, 6, 3),
      frame(6, 5, 6, 3),
      frame(0, 7, 6, 3),
      frame(6, 8, 6, 3)
    ])
    // On a phone every seeded widget is as wide as the screen.
    #expect(BoardLayout.pack(seeded, columns: 2) == [
      frame(0, 0, 2, 2),
      frame(0, 2, 2, 2),
      frame(0, 4, 2, 2),
      frame(0, 6, 2, 2),
      frame(0, 8, 2, 2),
      frame(0, 10, 2, 3),
      frame(0, 13, 2, 3),
      frame(0, 16, 2, 3),
      frame(0, 19, 2, 3),
      frame(0, 22, 2, 3)
    ])
    // Dense flow: the small widget goes back to the hole the wide ones left.
    #expect(BoardLayout.pack([size(4, 1), size(4, 1), size(2, 1)], columns: 6) == [frame(0, 0, 4, 1), frame(0, 1, 4, 1), frame(4, 0, 2, 1)])
    #expect(BoardLayout.pack([], columns: 12).isEmpty)

    for columns in [2, 6, 12] {
      let frames = BoardLayout.pack(seeded + [size(1, 1), size(12, 8), size(3, 2)], columns: columns)
      var cells = Set<Int>()
      for frame in frames {
        #expect(frame.column + frame.span <= columns)
        for row in frame.row..<frame.row + frame.rows {
          for column in frame.column..<frame.column + frame.span {
            #expect(cells.insert(row * columns + column).inserted, "overlap at \(columns) columns")
          }
        }
      }
    }
  }

  // MARK: - What a widget asks for

  static func query(_ widget: String, position: BoardPosition? = nil) throws -> BoardQuery? {
    let widget = try #require(try BoardWidget(json: json(widget)))
    return BoardQuery(widget, day: "2026-12-01", governorate: .aleppo, method: 5, position: position)
  }

  @Test
  func aPrayerWidgetFollowsTheAppUntilItsSettingsPinACity() throws {
    let prayer = try Self.definition("prayer")
    #expect(prayer.defaultConfig["governorate"] == .string(BoardWidgets.followGovernorate))

    #expect(try Self.query(#"{ "i": "w", "d": "prayer", "w": 4, "h": 2, "c": { "governorate": "auto", "method": "3" } }"#) == .prayer(.aleppo, method: 3, day: "2026-12-01"))
    #expect(try Self.query(#"{ "i": "w", "d": "prayer", "w": 4, "h": 2, "c": { "governorate": "homs" } }"#) == .prayer(.homs, method: 5, day: "2026-12-01"))
    #expect(try Self.query(#"{ "i": "w", "d": "prayer", "w": 4, "h": 2, "c": { "governorate": "atlantis", "method": 4 } }"#) == .prayer(.aleppo, method: 4, day: "2026-12-01"))
    #expect(try Self.query(#"{ "i": "w", "d": "prayer", "w": 4, "h": 2, "c": {} }"#) == .prayer(.aleppo, method: 5, day: "2026-12-01"))
  }

  @Test
  func settingsBecomeTheQuestionAskedOfTheServer() throws {
    #expect(try Self.query(#"{ "i": "w", "d": "weather", "w": 4, "h": 2, "c": { "governorate": "rural-damascus" } }"#) == .weather(.ruralDamascus))
    #expect(try Self.query(#"{ "i": "w", "d": "weather", "w": 4, "h": 2, "c": {} }"#) == .weather(.damascus))
    #expect(try Self.query(#"{ "i": "w", "d": "events-today", "w": 6, "h": 3, "c": { "governorate": "all" } }"#) == .events(nil, day: "2026-12-01"))
    #expect(try Self.query(#"{ "i": "w", "d": "events-today", "w": 6, "h": 3, "c": {} }"#) == .events(.damascus, day: "2026-12-01"))
    #expect(try Self.query(#"{ "i": "w", "d": "answers", "w": 6, "h": 3, "c": { "limit": 500 } }"#) == .answers(limit: 20))
    // A number no widget can mean falls back to the default instead of trapping.
    #expect(try Self.query(#"{ "i": "w", "d": "answers", "w": 6, "h": 3, "c": { "limit": 1e300 } }"#) == .answers(limit: 8))
    #expect(try Self.query(#"{ "i": "w", "d": "answers", "w": 6, "h": 3, "c": { "limit": "12" } }"#) == .answers(limit: 12))
    #expect(try Self.query(#"{ "i": "w", "d": "rss", "w": 6, "h": 3, "c": {} }"#) == .feed(source: "jard"))
    #expect(try Self.query(#"{ "i": "w", "d": "guides", "w": 6, "h": 3, "c": { "sort": "saves" } }"#) == .guides(sort: "saves"))

    // Nearby places wait for a position, and cap the radius as the API does.
    let nearby = #"{ "i": "w", "d": "places-nearby", "w": 6, "h": 3, "c": { "radius_km": 80 } }"#
    #expect(try Self.query(nearby) == nil)
    #expect(try Self.query(nearby, position: BoardPosition(latitude: 33.51384, longitude: 36.27649)) == .nearby(latitude: 33.514, longitude: 36.276, radiusKm: 25))

    for local in ["clock", "notes", "todo", "pomodoro", "quran", "added-on-another-device"] {
      #expect(try Self.query(#"{ "i": "w", "d": "\#(local)", "w": 4, "h": 2, "c": {} }"#) == nil)
    }
  }

  // MARK: - To-do

  @Test
  func toDoEditsKeepWhatAnItemCarries() throws {
    let config = try Self.document().dashboards[0].widgets[1].c
    #expect(BoardTodoItem.items(in: config).map(\.text) == ["نداء"])

    var widget = try #require(try BoardWidget(json: Self.json(#"{ "i": "w", "d": "todo", "w": 4, "h": 4, "c": { "items": [{ "id": "t1", "text": "خبز", "done": false, "due": "2026-12-02" }, "stray"] } }"#)))
    widget.c.merge(BoardTodoItem.toggling("t1", in: widget.c)) { _, new in new }
    #expect(try widget.c["items"] == (Self.json(#"[{ "id": "t1", "text": "خبز", "done": true, "due": "2026-12-02" }, "stray"]"#)))

    let added = try #require(BoardTodoItem.adding("  حليب  ", id: "t2", to: widget.c))
    widget.c.merge(added) { _, new in new }
    #expect(try BoardTodoItem.items(in: widget.c) == BoardTodoItem.items(in: ["items": Self.json(#"[{ "id": "t1", "text": "خبز", "done": true }, { "id": "t2", "text": "حليب", "done": false }]"#)]))
    #expect(BoardTodoItem.adding("   ", id: "t3", to: widget.c) == nil)

    widget.c.merge(BoardTodoItem.removing("t1", from: widget.c)) { _, new in new }
    #expect(try widget.c["items"] == (Self.json(#"["stray", { "id": "t2", "text": "حليب", "done": false }]"#)))

    var full = widget.c
    for index in 0..<60 {
      if let patch = BoardTodoItem.adding(String(repeating: "م", count: 300), id: "n\(index)", to: full) {
        full.merge(patch) { _, new in new }
      }
    }
    #expect(BoardTodoItem.items(in: full).count == BoardTodoItem.limit)
    #expect(BoardTodoItem.items(in: full).last?.text.utf16.count == BoardTodoItem.textLength)
  }
}
