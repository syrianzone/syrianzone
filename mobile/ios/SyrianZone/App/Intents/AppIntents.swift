import AppIntents
import ComposableArchitecture
import Foundation

// MARK: - Next prayer

/// «متى الصلاة القادمة؟» for Siri and Shortcuts: the next prayer in the
/// governorate and method chosen in the Roznama. Today's timings come from the
/// same saved answer the Roznama uses, so it works offline once they've loaded.
struct NextPrayerIntent: AppIntent {
  static let title: LocalizedStringResource = "الصلاة القادمة"
  static let description = IntentDescription("موعد الصلاة القادمة في محافظتك، والوقت المتبقي لها.")

  func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
    @Shared(.roznamaGovernorate) var governorate
    @Shared(.prayerMethod) var method
    let now = Date()
    let day = SyriaCalendar.isoDay(now)
    let key = "prayer-times/\(governorate.rawValue)/\(method)/\(day)"
    let place = governorate
    let chosenMethod = method
    // AppIntents has its own `Dependency`; this is the app's.
    @Dependencies.Dependency(\.apiClient) var apiClient

    var timings: PrayerTimes?
    for try await value in CachedLoad.values(key, policy: .weekly, fetch: { try await apiClient.prayerTimes(place, chosenMethod) }) {
      timings = value
    }
    guard let timings else {
      throw IntentFailure("تعذّر تحميل مواقيت الصلاة. تحقّق من اتصالك.")
    }
    let moments = PrayerSchedule.moments(timings.timings.additionalProperties, on: now).filter(\.isPrayer)
    guard let next = PrayerSchedule.next(in: moments, after: now) else {
      throw IntentFailure("لا مواقيت لليوم.")
    }
    let left = Self.remaining(from: now, to: next.date)
    let answer = "صلاة \(next.name) في \(place.nameAr) الساعة \(next.time)، بعد \(left)."
    return .result(value: answer, dialog: IntentDialog(stringLiteral: answer))
  }

  /// «ساعتين و10 دقائق», «25 دقيقة».
  static func remaining(from now: Date, to date: Date) -> String {
    let minutes = max(Int(date.timeIntervalSince(now) / 60), 0)
    let hours = minutes / 60
    let rest = minutes % 60
    switch (hours, rest) {
    case (0, let m): return "\(m) دقيقة"
    case (let h, 0): return "\(h) ساعة"
    default: return "\(hours) ساعة و\(rest) دقيقة"
    }
  }
}

// MARK: - Crossings

/// A border crossing, for Siri, Shortcuts and the crossing question.
struct CrossingEntity: AppEntity, Identifiable {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "منفذ حدودي"
  static let defaultQuery = CrossingQuery()

  let id: String
  let name: String
  let country: String?

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(name)", subtitle: country.map { "\($0)" })
  }
}

/// The crossings from the saved list (or the network when it is over an hour old).
struct CrossingQuery: EntityStringQuery {
  func entities(for identifiers: [String]) async throws -> [CrossingEntity] {
    try await Self.all().filter { identifiers.contains($0.id) }
  }

  func entities(matching string: String) async throws -> [CrossingEntity] {
    try await Self.all().filter { $0.name.matches(string) }
  }

  func suggestedEntities() async throws -> [CrossingEntity] {
    try await Self.all()
  }

  static func crossings() async throws -> [Crossing] {
    // AppIntents has its own `Dependency`; this is the app's.
    @Dependencies.Dependency(\.crossingsClient) var client
    var latest: [Crossing] = []
    // Hours rarely change and the status is worked out here, so an hour-old
    // list answers without a request.
    for try await value in CachedLoad.values(CrossingsFeature.cacheKey, policy: .hourly, fetch: { try await client.index() }) {
      latest = value.data
    }
    return latest
  }

  static func all() async throws -> [CrossingEntity] {
    try await crossings().map { CrossingEntity(id: $0.slug, name: $0.nameAr, country: $0.country) }
  }
}

/// «هل منفذ نصيب مفتوح؟»: whether a crossing is open right now, from its
/// working hours in Damascus time.
struct CrossingStatusIntent: AppIntent {
  static let title: LocalizedStringResource = "حالة منفذ حدودي"
  static let description = IntentDescription("هل المنفذ مفتوح الآن، حسب ساعات عمله بتوقيت دمشق.")

  @Parameter(title: "المنفذ")
  var crossing: CrossingEntity

  static var parameterSummary: some ParameterSummary {
    Summary("حالة \(\.$crossing)")
  }

  func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
    guard let record = try await CrossingQuery.crossings().first(where: { $0.slug == crossing.id }) else {
      throw IntentFailure("لم يُعثر على هذا المنفذ.")
    }
    let state = record.status(atMinute: SyriaCalendar.minute(Date())).label
    let hours = record.hoursAr.nonEmpty.map { "، ساعات العمل: \($0)" } ?? ""
    let answer = "\(record.nameAr) \(state)\(hours)."
    return .result(value: answer, dialog: IntentDialog(stringLiteral: answer))
  }
}

// MARK: - Sections

/// A section of the app, to open from Siri or Shortcuts.
struct SectionEntity: AppEntity, Identifiable {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "قسم"
  static let defaultQuery = SectionQuery()

  let id: String
  let title: String
  let subtitle: String?

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(title)", subtitle: subtitle.map { "\($0)" })
  }
}

struct SectionQuery: EntityStringQuery {
  @MainActor
  private static func sections() -> [AppSection] {
    @Shared(.siteNavigation) var navigation
    return SectionCatalog(navigation: navigation).sections
  }

  @MainActor
  func entities(for identifiers: [String]) async throws -> [SectionEntity] {
    Self.sections().filter { identifiers.contains($0.id) }.map(Self.entity)
  }

  @MainActor
  func entities(matching string: String) async throws -> [SectionEntity] {
    Self.sections().filter { $0.title.matches(string) }.map(Self.entity)
  }

  @MainActor
  func suggestedEntities() async throws -> [SectionEntity] {
    Self.sections().map(Self.entity)
  }

  private static func entity(_ section: AppSection) -> SectionEntity {
    SectionEntity(id: section.id, title: section.title, subtitle: section.subtitle)
  }
}

/// Opens a section in the app.
struct OpenSectionIntent: AppIntent {
  static let title: LocalizedStringResource = "افتح قسماً"
  static let description = IntentDescription("يفتح قسماً من المساحة السورية.")

  @Parameter(title: "القسم")
  var section: SectionEntity

  static var parameterSummary: some ParameterSummary {
    Summary("افتح \(\.$section)")
  }

  static let openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult {
    @Shared(.siteNavigation) var navigation
    guard
      let found = SectionCatalog(navigation: navigation).section(section.id),
      let url = found.webURL
    else {
      throw IntentFailure("هذا القسم غير متاح.")
    }
    // A site page opens its native screen through the app's link handling,
    // and any other section its page in the in-app browser.
    IntentLinks.shared.pending = url
    return .result()
  }
}

/// A link an intent asks the app to open; the app view picks it up (also on
/// a cold launch, when the intent runs before the view appears).
@MainActor
@Observable
final class IntentLinks {
  static let shared = IntentLinks()
  var pending: URL?
}

// MARK: - Shortcuts

struct SyrianZoneShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: NextPrayerIntent(),
      phrases: [
        "الصلاة القادمة في \(.applicationName)",
        "متى الصلاة القادمة في \(.applicationName)",
        "Next prayer in \(.applicationName)"
      ],
      shortTitle: "الصلاة القادمة",
      systemImageName: "moon.stars"
    )
    AppShortcut(
      intent: CrossingStatusIntent(),
      phrases: [
        "حالة \(\.$crossing) في \(.applicationName)",
        "هل \(\.$crossing) مفتوح في \(.applicationName)",
        "حالة المنفذ في \(.applicationName)"
      ],
      shortTitle: "حالة منفذ",
      systemImageName: "road.lanes"
    )
    AppShortcut(
      intent: OpenSectionIntent(),
      phrases: [
        "افتح \(\.$section) في \(.applicationName)",
        "افتح قسماً في \(.applicationName)"
      ],
      shortTitle: "افتح قسماً",
      systemImageName: "square.grid.2x2"
    )
  }
}

/// An intent's failure, said to the person as it is.
struct IntentFailure: LocalizedError, CustomLocalizedStringResourceConvertible {
  let message: String

  init(_ message: String) {
    self.message = message
  }

  var errorDescription: String? {
    message
  }

  var localizedStringResource: LocalizedStringResource {
    "\(message)"
  }
}
