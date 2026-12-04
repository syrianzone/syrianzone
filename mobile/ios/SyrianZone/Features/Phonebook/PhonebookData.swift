import Foundation

/// A phonebook entry, with the fields the website searches
/// (resources/js/Pages/Phonebook/Index.tsx).
protocol PhonebookListing {
  var categoryId: String { get }
  var categoryAr: String { get }
  var categoryEn: String { get }
  var nameAr: String { get }
  var nameEn: String { get }
  var number: String { get }
}

enum PhonebookDirectory {
  /// The entries that match the query and the chosen category, three-digit
  /// service numbers first and otherwise in the server's order, as on the web.
  static func results<Entry: PhonebookListing>(_ entries: [Entry], categoryID: String?, query: String) -> [Entry] {
    let term = query.trimmingCharacters(in: .whitespacesAndNewlines)
    let matching = entries.filter { entry in
      (categoryID == nil || entry.categoryId == categoryID) && (term.isEmpty || matches(entry, term))
    }
    return matching.filter { PhoneNumber.isShortCode($0.number) } + matching.filter { !PhoneNumber.isShortCode($0.number) }
  }

  /// The web's `searchPhonebook`: the names and category labels with Arabic
  /// spellings folded, or the number written in any of its forms.
  private static func matches(_ entry: some PhonebookListing, _ query: String) -> Bool {
    [entry.nameAr, entry.nameEn, entry.categoryAr, entry.categoryEn].joined(separator: " ").matches(query)
      || PhoneNumber.matches(entry.number, query: query)
  }

  /// The web's `formatPhoneCount`, with the Arabic plural forms.
  static func count(_ count: Int) -> String {
    switch count {
    case 1: "رقم واحد"
    case 2: "رقمان"
    default:
      switch count % 100 {
      case 3...10: "\(count) أرقام"
      case 0...2: "\(count) رقم"
      default: "\(count) رقماً"
      }
    }
  }
}

enum PhoneNumber {
  /// The web's `stripNumber`: `011-222 3334`, `+963 …` and `0912…` compare
  /// without spaces, dashes, brackets or `+`.
  static func stripped(_ value: String) -> String {
    value.filter { !$0.isWhitespace && !"-()+".contains($0) }
  }

  /// The web's `normalizeSyrianTrunk`: the number without 00963, 963 or a leading 0.
  static func withoutTrunk(_ digits: String) -> String {
    if digits.hasPrefix("00963"), digits.count >= 12 {
      return String(digits.dropFirst(5))
    }
    if digits.hasPrefix("963"), digits.count >= 10 {
      return String(digits.dropFirst(3))
    }
    if digits.hasPrefix("0"), digits.count >= 9 {
      return String(digits.dropFirst())
    }
    return digits
  }

  static func matches(_ number: String, query: String) -> Bool {
    let query = stripped(query)
    guard !query.isEmpty else { return false }
    let number = stripped(number)
    return number.contains(query) || withoutTrunk(number).contains(withoutTrunk(query))
  }

  /// The web's `isShortCode`: a three-digit service number such as 110.
  static func isShortCode(_ number: String) -> Bool {
    let clean = stripped(number)
    return clean.count == 3 && clean.allSatisfy { $0.isASCII && $0.isNumber }
  }

  /// What a `tel:` link dials, as the web's `getTelUrl` writes it: the number
  /// without whitespace (JavaScript's `\s`), dashes or brackets. All else
  /// stays as written: a `+` after a bracket, a `,` pause before an extension.
  static func dialable(_ number: String) -> String {
    String(number.unicodeScalars.filter { scalar in
      let isSpace = (scalar.properties.isWhitespace && scalar != "\u{85}") || scalar == "\u{FEFF}"
      return !isSpace && !"-()".unicodeScalars.contains(scalar)
    })
  }

  /// The web's `wa.me` number: international digits with no `+` or `00`, and
  /// a local Syrian mobile (`09…`, ten digits) gains the 963 code.
  static func whatsApp(_ number: String) -> String {
    var digits = dialable(number)
    if digits.hasPrefix("00") {
      digits.removeFirst(2)
    } else if digits.hasPrefix("+") {
      digits.removeFirst()
    }
    if digits.hasPrefix("09"), digits.count == 10 {
      digits = "963" + digits.dropFirst()
    }
    return digits
  }

  /// The number in a left-to-right isolate, so `+20 2 2792` keeps its order
  /// inside Arabic text.
  static func isolated(_ number: String) -> String {
    "\u{2066}\(number)\u{2069}"
  }
}
