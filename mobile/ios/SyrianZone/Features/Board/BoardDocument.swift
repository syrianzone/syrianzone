import Foundation

// The board document, version 1: the same JSON the website keeps in
// `localStorage['sz-board:v1']` and in the account (docs/modules/board.md).
// The format is permanent and shared, so whatever this build does not know (a
// widget type, a field at any level) is kept as it was read and written back.

// MARK: - JSON

/// Any JSON value, kept as read: a widget's settings, and the fields of a
/// document this build has no name for.
enum BoardJSON: Codable, Equatable, Sendable {
  case null
  case bool(Bool)
  case int(Int)
  case double(Double)
  case string(String)
  case array([BoardJSON])
  case object([String: BoardJSON])

  init(from decoder: Decoder) throws {
    let container = try decoder.singleValueContainer()
    if container.decodeNil() {
      self = .null
    } else if let value = try? container.decode(Bool.self) {
      self = .bool(value)
    } else if let value = try? container.decode(Int.self) {
      self = .int(value)
    } else if let value = try? container.decode(Double.self) {
      self = .double(value)
    } else if let value = try? container.decode(String.self) {
      self = .string(value)
    } else if let value = try? container.decode([BoardJSON].self) {
      self = .array(value)
    } else {
      self = try .object(container.decode([String: BoardJSON].self))
    }
  }

  func encode(to encoder: Encoder) throws {
    var container = encoder.singleValueContainer()
    switch self {
    case .null: try container.encodeNil()
    case .bool(let value): try container.encode(value)
    case .int(let value): try container.encode(value)
    case .double(let value): try container.encode(value)
    case .string(let value): try container.encode(value)
    case .array(let value): try container.encode(value)
    case .object(let value): try container.encode(value)
    }
  }

  var string: String? {
    if case .string(let value) = self {
      value
    } else {
      nil
    }
  }

  var bool: Bool? {
    if case .bool(let value) = self {
      value
    } else {
      nil
    }
  }

  /// A number, or a string holding one: the website stores a select's choice
  /// as text (`"method": "3"`) and reads either back with `Number()`.
  var int: Int? {
    switch self {
    case .int(let value): value
    case .double(let value): Int(exactly: value.rounded())
    case .string(let value): Int(value)
    default: nil
    }
  }

  /// A select's stored choice as text, whichever way it was stored.
  var text: String? {
    switch self {
    case .string(let value): value
    case .int(let value): String(value)
    default: nil
    }
  }
}

// MARK: - Limits

/// The caps the server validates (`AccountRules::board`).
enum BoardLimits {
  static let columns = 12
  static let rows = 8
  static let dashboards = 10
  static let widgets = 40
  /// Ids and board names, counted in UTF-16 units as the website counts.
  static let nameLength = 40
  /// The largest request body the account accepts for a board.
  static let bytes = 65536

  static func isName(_ text: String) -> Bool {
    !text.isEmpty && text.utf16.count <= nameLength
  }
}

extension String {
  /// At most `limit` UTF-16 units, without cutting a character in half: a
  /// longer name would make the website refuse the whole document.
  func clipped(toUTF16 limit: Int) -> String {
    var result = ""
    var units = 0
    for character in self {
      units += character.utf16.count
      if units > limit {
        break
      }
      result.append(character)
    }
    return result
  }
}

// MARK: - Document

/// One widget on a board. The key names are the website's and permanent:
/// `i` instance id, `d` widget type, `w` columns of 12, `h` rows, `c` settings.
struct BoardWidget: Equatable, Identifiable, Sendable {
  var i: String
  var d: String
  var w: Int
  var h: Int
  var c: [String: BoardJSON]
  /// Fields this build has no name for, written back untouched.
  var extras: [String: BoardJSON] = [:]

  var id: String {
    i
  }
}

struct BoardDashboard: Equatable, Identifiable, Sendable {
  var id: String
  var name: String
  var widgets: [BoardWidget]
  var extras: [String: BoardJSON] = [:]
}

/// A person's boards. There is always at least one.
struct BoardDocument: Equatable, Sendable {
  var activeId: String
  /// `2026-07-18T09:12:44.120Z`: the newer of two copies wins when they meet.
  var updatedAt: String
  var dashboards: [BoardDashboard]
  var extras: [String: BoardJSON] = [:]
}

// MARK: - Reading and writing

extension BoardWidget {
  /// nil for a widget the format cannot hold, which the website drops too.
  init?(json: BoardJSON) {
    guard
      case .object(let fields) = json,
      case .string(let i)? = fields["i"],
      BoardLimits.isName(i),
      case .string(let d)? = fields["d"],
      BoardLimits.isName(d),
      case .int(let w)? = fields["w"],
      (1...BoardLimits.columns).contains(w),
      case .int(let h)? = fields["h"],
      (1...BoardLimits.rows).contains(h)
    else { return nil }
    self.i = i
    self.d = d
    self.w = w
    self.h = h
    // PHP stores an empty settings object as `[]`: anything but an object is no settings.
    if case .object(let c)? = fields["c"] {
      self.c = c
    } else {
      c = [:]
    }
    extras = fields.filter { !["i", "d", "w", "h", "c"].contains($0.key) }
  }

  var json: BoardJSON {
    var fields = extras
    fields["i"] = .string(i)
    fields["d"] = .string(d)
    fields["w"] = .int(w)
    fields["h"] = .int(h)
    fields["c"] = .object(c)
    return .object(fields)
  }
}

extension BoardDashboard {
  init?(json: BoardJSON) {
    guard
      case .object(let fields) = json,
      case .string(let id)? = fields["id"],
      BoardLimits.isName(id),
      case .string(let name)? = fields["name"],
      BoardLimits.isName(name),
      case .array(let widgets)? = fields["widgets"]
    else { return nil }
    self.id = id
    self.name = name
    self.widgets = Array(widgets.compactMap(BoardWidget.init(json:)).prefix(BoardLimits.widgets))
    extras = fields.filter { !["id", "name", "widgets"].contains($0.key) }
  }

  var json: BoardJSON {
    var fields = extras
    fields["id"] = .string(id)
    fields["name"] = .string(name)
    fields["widgets"] = .array(widgets.map(\.json))
    return .object(fields)
  }
}

extension BoardDocument {
  /// The website's `migrate()`: nil where it falls back to the default board
  /// (not a document, a version from a newer client, a malformed dashboard).
  init?(json: BoardJSON) {
    guard
      case .object(let fields) = json,
      fields["v"] == .int(1),
      case .string(let activeId)? = fields["activeId"],
      case .string(let updatedAt)? = fields["updatedAt"],
      case .array(let rows)? = fields["dashboards"]
    else { return nil }
    let dashboards = rows.compactMap(BoardDashboard.init(json:))
    guard let first = dashboards.first, dashboards.count == rows.count else { return nil }
    self.dashboards = Array(dashboards.prefix(BoardLimits.dashboards))
    self.activeId = self.dashboards.contains { $0.id == activeId } ? activeId : first.id
    self.updatedAt = updatedAt
    extras = fields.filter { !["v", "activeId", "updatedAt", "dashboards"].contains($0.key) }
  }

  var json: BoardJSON {
    var fields = extras
    fields["v"] = .int(1)
    fields["activeId"] = .string(activeId)
    fields["updatedAt"] = .string(updatedAt)
    fields["dashboards"] = .array(dashboards.map(\.json))
    return .object(fields)
  }
}

extension BoardDocument: Codable {
  init(from decoder: Decoder) throws {
    guard let document = try BoardDocument(json: BoardJSON(from: decoder)) else {
      throw DecodingError.dataCorrupted(.init(codingPath: decoder.codingPath, debugDescription: "Not a version 1 board document."))
    }
    self = document
  }

  func encode(to encoder: Encoder) throws {
    try json.encode(to: encoder)
  }

  /// `2026-07-18T09:12:44.120Z`, as the website's `toISOString()` writes it.
  static func stamp(_ date: Date) -> String {
    date.ISO8601Format(.init(includingFractionalSeconds: true))
  }

  /// The body of the request that saves the document to the account, encoded
  /// as a browser encodes it (the server counts these bytes).
  var requestBody: Data {
    let encoder = JSONEncoder()
    encoder.outputFormatting = .withoutEscapingSlashes
    return (try? encoder.encode(["document": self])) ?? Data()
  }

  var fitsAccount: Bool {
    requestBody.count <= BoardLimits.bytes
  }
}

// MARK: - Editing

// Each edit changes the document in place and leaves `updatedAt` to the
// caller, which stamps and stores it once.

extension BoardDocument {
  var activeIndex: Int {
    dashboards.firstIndex { $0.id == activeId } ?? 0
  }

  var active: BoardDashboard {
    dashboards[activeIndex]
  }

  /// A board holds 40 widgets, and one of a kind for a single-instance widget.
  func canAdd(_ definition: BoardWidgetDefinition) -> Bool {
    active.widgets.count < BoardLimits.widgets && (definition.multiple || !active.widgets.contains { $0.d == definition.id })
  }

  mutating func addWidget(_ definition: BoardWidgetDefinition, id: String) {
    guard canAdd(definition) else { return }
    let size = definition.defaultSize.clamped(to: definition)
    dashboards[activeIndex].widgets.append(BoardWidget(i: id, d: definition.id, w: size.w, h: size.h, c: definition.defaultConfig))
  }

  mutating func removeWidget(_ id: String) {
    dashboards[activeIndex].widgets.removeAll { $0.i == id }
  }

  /// Every stored size is clamped here, so no caller can store one outside
  /// the grid or outside the widget's own bounds.
  mutating func resizeWidget(_ id: String, to size: BoardSize) {
    let board = activeIndex
    guard let index = dashboards[board].widgets.firstIndex(where: { $0.i == id }) else { return }
    let clamped = size.clamped(to: BoardWidgets.definition(dashboards[board].widgets[index].d))
    dashboards[board].widgets[index].w = clamped.w
    dashboards[board].widgets[index].h = clamped.h
  }

  /// Merges settings key by key, wherever the widget lives: a note still
  /// being saved must land after the person switched to another board.
  mutating func configureWidget(_ id: String, _ patch: [String: BoardJSON]) {
    for board in dashboards.indices {
      for index in dashboards[board].widgets.indices where dashboards[board].widgets[index].i == id {
        dashboards[board].widgets[index].c.merge(patch) { _, new in new }
      }
    }
  }

  /// Position is list order: the widget takes the target's place.
  mutating func moveWidget(_ id: String, to targetID: String) {
    let board = activeIndex
    guard
      let from = dashboards[board].widgets.firstIndex(where: { $0.i == id }),
      let to = dashboards[board].widgets.firstIndex(where: { $0.i == targetID }),
      from != to
    else { return }
    let moved = dashboards[board].widgets.remove(at: from)
    dashboards[board].widgets.insert(moved, at: to)
  }

  /// A new board becomes the open one.
  mutating func addDashboard(named name: String, id: String) {
    guard dashboards.count < BoardLimits.dashboards else { return }
    dashboards.append(BoardDashboard(id: id, name: name, widgets: []))
    activeId = id
  }

  mutating func renameDashboard(_ id: String, to name: String) {
    let name = name.trimmingCharacters(in: .whitespacesAndNewlines).clipped(toUTF16: BoardLimits.nameLength)
    guard !name.isEmpty, let index = dashboards.firstIndex(where: { $0.id == id }) else { return }
    dashboards[index].name = name
  }

  /// The last board stays: a document always has one.
  mutating func removeDashboard(_ id: String) {
    guard dashboards.count > 1 else { return }
    dashboards.removeAll { $0.id == id }
    if !dashboards.contains(where: { $0.id == activeId }) {
      activeId = dashboards[0].id
    }
  }

  mutating func selectDashboard(_ id: String) {
    if dashboards.contains(where: { $0.id == id }) {
      activeId = id
    }
  }
}
