@testable import SyrianZone
import Foundation
import Testing

/// The board on its way from and to the account, through the generated
/// response and request types. The website keeps notes, to-do items and
/// every widget's settings in a widget's `c`, so a save must send back every
/// key the app read there, the ones it does not know included.
struct BoardAccountTests {
  typealias Answer = Operations.V1_board_show.Output.Ok.Body.JsonPayload.DataPayload.DocumentPayload
  typealias Request = Operations.V1_board_update.Input.Body.JsonPayload.DocumentPayload

  /// A board as the account answers it: the website's settings, a widget
  /// this build does not know, and nested values of every JSON kind.
  static let stored = """
  { "v": 1, "activeId": "d_main", "updatedAt": "2026-07-18T09:12:44.120Z", "dashboards": [
    { "id": "d_main", "name": "الرئيسية", "widgets": [
      { "i": "w_k3n1", "d": "clock", "w": 4, "h": 2, "c": { "format": "24", "showDate": true } },
      { "i": "w_k3n2", "d": "todo", "w": 12, "h": 8, "c": { "hideCompleted": false, "items": [{ "id": "t1", "text": "نداء", "done": true }] } },
      { "i": "w_k3n3", "d": "notes", "w": 6, "h": 3, "c": { "text": "سطر قديم" } }
    ] },
    { "id": "d_second", "name": "ثانية", "widgets": [
      { "i": "w_k3n4", "d": "added-on-another-device", "w": 2, "h": 1, "c": { "keep": ["me", 1, 2.5, null, false], "nested": { "a": { "b": [] } } } },
      { "i": "w_k3n5", "d": "quran", "w": 4, "h": 2, "c": {} }
    ] }
  ] }
  """

  static func json(_ text: String) throws -> BoardJSON {
    try JSONDecoder().decode(BoardJSON.self, from: Data(text.utf8))
  }

  static func read() throws -> BoardDocument {
    try JSONDecoder().decode(Answer.self, from: Data(stored.utf8)).converted(to: BoardDocument.self)
  }

  @Test
  func theAccountsBoardIsReadWhole() throws {
    #expect(try Self.read().json == Self.json(Self.stored))
  }

  @Test
  func aSaveSendsBackEveryKeyItRead() throws {
    var document = try Self.read()
    // One edit here, to one widget.
    document.configureWidget("w_k3n3", ["text": .string("سطر جديد")])

    let body = try JSONEncoder().encode(document.converted(to: Request.self))
    let sent = try JSONDecoder().decode(BoardJSON.self, from: body)
    #expect(sent == document.json)
    #expect(try sent == Self.json(Self.stored.replacingOccurrences(of: "سطر قديم", with: "سطر جديد")))
    // Settings with nothing in them stay an object, never a list.
    #expect(String(bytes: body, encoding: .utf8)?.contains(#""c":{}"#) == true)
  }
}
