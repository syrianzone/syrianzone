import Foundation

/// How many people expect a promise to be kept, and how many do not. Only
/// these totals ever leave the server.
struct PromiseTally: Codable, Equatable, Sendable {
  var yes: Int
  var no: Int

  var total: Int {
    yes + no
  }

  var yesPercent: Int {
    PromiseText.percent(yes, of: total)
  }
}
