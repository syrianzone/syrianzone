@testable import SyrianZone
import Foundation
import Testing

/// The website's `variableHolidays.test.ts` cases, and dates the website's
/// own functions printed when they ran in Bun (`lunarHolidayDates`,
/// `formatHijriDate`, `formatGregorianSyrian`, `daysBetweenIso`).
struct RoznamaDatesTests {
  typealias MonthDay = RoznamaData.MonthDay

  /// `VARIABLE_HOLIDAYS_MAP` in `variableHolidays.ts`.
  static let reviewed: [String: [String: [MonthDay]]] = [
    "2026": [
      "eid-fitr": [MonthDay(month: 3, day: 20)],
      "eid-adha": [MonthDay(month: 5, day: 27)],
      "hijri-new-year": [MonthDay(month: 6, day: 16)],
      "mawlid": [MonthDay(month: 8, day: 26)],
      "western-easter": [MonthDay(month: 4, day: 5)],
      "eastern-easter": [MonthDay(month: 4, day: 12)]
    ],
    "2027": [
      "eid-fitr": [MonthDay(month: 3, day: 10)],
      "eid-adha": [MonthDay(month: 5, day: 16)],
      "hijri-new-year": [MonthDay(month: 6, day: 6)],
      "mawlid": [MonthDay(month: 8, day: 15)],
      "western-easter": [MonthDay(month: 3, day: 28)],
      "eastern-easter": [MonthDay(month: 5, day: 2)]
    ]
  ]

  /// An instant on the Damascus clock (UTC+3).
  static func damascus(_ year: Int, _ month: Int, _ day: Int, _ hour: Int = 12, _ minute: Int = 0) -> Date {
    SyriaCalendar.date(year: year, month: month, day: day, hour: hour, minute: minute) ?? .distantPast
  }

  @Test
  func computesWesternEaster() {
    #expect(VariableHolidays.westernEaster(2026) == MonthDay(month: 4, day: 5))
    #expect(VariableHolidays.westernEaster(2027) == MonthDay(month: 3, day: 28))
    #expect(VariableHolidays.westernEaster(2028) == MonthDay(month: 4, day: 16))
  }

  @Test
  func computesEasternEasterOnTheGregorianCalendar() {
    #expect(VariableHolidays.easternEaster(2026) == MonthDay(month: 4, day: 12))
    #expect(VariableHolidays.easternEaster(2027) == MonthDay(month: 5, day: 2))
    #expect(VariableHolidays.easternEaster(2028) == MonthDay(month: 4, day: 16))
  }

  /// The calendar is astronomical. The announced dates follow the moon
  /// sighting, so they can differ by a day (2026's Mawlid: 25 or 26 August).
  @Test(arguments: [2026, 2027])
  func lunarDatesLandWithinADayOfTheReviewedOnes(year: Int) throws {
    let computed = VariableHolidays.lunarDates(year)
    for id in ["eid-fitr", "eid-adha", "hijri-new-year", "mawlid"] {
      let got = try #require(computed[id]?.first)
      let want = try #require(Self.reviewed[String(year)]?[id]?.first)
      let gap = SyriaCalendar.days(from: Self.damascus(year, want.month, want.day), to: Self.damascus(year, got.month, got.day))
      #expect(abs(gap) <= 1, "\(id) \(year)")
    }
  }

  @Test
  func findsAHijriDateThatFallsTwiceInOneGregorianYear() {
    #expect(VariableHolidays.lunarDates(2008)["hijri-new-year"] == [MonthDay(month: 1, day: 10), MonthDay(month: 12, day: 29)])
  }

  @Test
  func prefersTheReviewedTableAndComputesPastIt() {
    #expect(VariableHolidays.dates(2026, reviewed: Self.reviewed["2026"])["eid-fitr"] == [MonthDay(month: 3, day: 20)])
    let computed = VariableHolidays.dates(2030, reviewed: Self.reviewed["2030"])
    #expect(computed["western-easter"] == [MonthDay(month: 4, day: 21)])
    #expect(computed["eastern-easter"] == [MonthDay(month: 4, day: 28)])
  }

  /// What the website's `lunarHolidayDates` and computus answer in Bun.
  @Test
  func matchesTheWebsitesComputedYears() {
    let web: [Int: [String: [MonthDay]]] = [
      2030: [
        "eid-fitr": [MonthDay(month: 2, day: 4)],
        "eid-adha": [MonthDay(month: 4, day: 13)],
        "hijri-new-year": [MonthDay(month: 5, day: 4)],
        "mawlid": [MonthDay(month: 7, day: 13)],
        "western-easter": [MonthDay(month: 4, day: 21)],
        "eastern-easter": [MonthDay(month: 4, day: 28)]
      ],
      2045: [
        "mawlid": [MonthDay(month: 1, day: 31)],
        "eid-fitr": [MonthDay(month: 8, day: 14)],
        "eid-adha": [MonthDay(month: 10, day: 21)],
        "hijri-new-year": [MonthDay(month: 11, day: 11)],
        "western-easter": [MonthDay(month: 4, day: 9)],
        "eastern-easter": [MonthDay(month: 4, day: 9)]
      ],
      2061: [
        "eid-fitr": [MonthDay(month: 2, day: 22)],
        "eid-adha": [MonthDay(month: 4, day: 30)],
        "hijri-new-year": [MonthDay(month: 5, day: 21)],
        "mawlid": [MonthDay(month: 7, day: 29)],
        "western-easter": [MonthDay(month: 4, day: 10)],
        "eastern-easter": [MonthDay(month: 4, day: 10)]
      ]
    ]
    for (year, dates) in web {
      #expect(VariableHolidays.dates(year, reviewed: nil) == dates, "\(year)")
    }
  }

  @Test
  func listsTheYearsHolidaysByDate() {
    let holidays = Holidays.forYear(2026, reviewed: Self.reviewed)
    #expect(holidays.count == 13)
    #expect(holidays.first?.name == "رأس السنة الميلادية")
    #expect(holidays.map(\.date) == holidays.map(\.date).sorted())
    #expect(holidays.first { $0.name == "عيد الفطر السعيد" }?.date == Self.damascus(2026, 3, 20, 0))
  }

  @Test
  func theNextHolidayLooksIntoNextYear() {
    let liberation = Holidays.next(onOrAfter: Self.damascus(2026, 12, 4), reviewed: Self.reviewed)
    #expect(liberation?.name == "عيد التحرير الوطني")
    #expect(liberation?.isNew == true)
    // A holiday today is still the next one.
    #expect(Holidays.next(onOrAfter: Self.damascus(2026, 12, 25, 23, 59), reviewed: Self.reviewed)?.name == "عيد الميلاد المجيد")
    let newYear = Holidays.next(onOrAfter: Self.damascus(2026, 12, 26), reviewed: Self.reviewed)
    #expect(newYear?.date == Self.damascus(2027, 1, 1, 0))
  }

  @Test
  func ramadanCountsDownThenRunsThenEnds() {
    let tables = [RoznamaData.Ramadan(hijriYear: 1448, start: "2027-02-08", end: "2027-03-08")]
    let start = Self.damascus(2027, 2, 8, 0)
    // The website's `daysBetweenIso('2026-12-04', '2027-02-08')`.
    #expect(RamadanStatus.on(Self.damascus(2026, 12, 4), ramadan: tables) == RamadanStatus(hijriYear: 1448, start: start, phase: .upcoming(daysLeft: 66)))
    #expect(RamadanStatus.on(Self.damascus(2027, 2, 8), ramadan: tables)?.phase == .during)
    #expect(RamadanStatus.on(Self.damascus(2027, 3, 8, 23, 59), ramadan: tables)?.phase == .during)
    #expect(RamadanStatus.on(Self.damascus(2027, 3, 9), ramadan: tables)?.phase == .after)
    #expect(RamadanStatus.on(Self.damascus(2027, 3, 9), ramadan: []) == nil)
  }

  /// The Roznama's time to the next prayer, as the web's `formatDuration`
  /// writes it: two digits each for the hours, minutes and seconds.
  @Test
  func theCountdownIsZeroPaddedAsOnTheWebsite() {
    let now = Self.damascus(2026, 12, 4)
    #expect(PrayerSchedule.countdown(from: now, to: now.addingTimeInterval(4 * 3600 + 35 * 60 + 10)) == "04:35:10")
    #expect(PrayerSchedule.countdown(from: now, to: now.addingTimeInterval(35 * 60 + 10)) == "00:35:10")
    #expect(PrayerSchedule.countdown(from: now, to: now.addingTimeInterval(5)) == "00:00:05")
  }

  /// The web's `weatherDescriptionAr` and its test: a description the
  /// table lacks shows in the server's English. It does not disappear.
  @Test
  func describesTheWeatherInArabicElseInTheServersWords() {
    let labels = RoznamaData.WeatherLabels(codes: [:], descriptions: ["clear sky": "سماء صافية"])
    #expect(labels.text(for: " Clear sky ") == "سماء صافية")
    #expect(labels.text(for: "light snow") == "light snow")
    #expect(labels.text(for: " ") == nil)
  }

  @Test
  func countsDaysInArabic() {
    #expect(RoznamaText.days(1) == "يوم واحد")
    #expect(RoznamaText.days(2) == "يومان")
    #expect(RoznamaText.days(10) == "10 أيام")
    #expect(RoznamaText.days(66) == "66 يوماً")
    // The noun follows the last two digits, so a Ramadan 103 days away
    // is أيام, and 100 is يوم.
    #expect(RoznamaText.days(100) == "100 يوم")
    #expect(RoznamaText.days(103) == "103 أيام")
    #expect(RoznamaText.days(110) == "110 أيام")
    #expect(RoznamaText.days(111) == "111 يوماً")
    #expect(RoznamaText.dayUnit(0) == "اليوم!")
    #expect(RoznamaText.dayUnit(1) == "يوم واحد")
    #expect(RoznamaText.dayUnit(2) == "يومان")
    #expect(RoznamaText.dayUnit(5) == "أيام")
    #expect(RoznamaText.dayUnit(105) == "أيام")
    #expect(RoznamaText.dayUnit(150) == "يوماً")
  }

  /// 21:05:09 UTC is five past midnight in Damascus, on the next day.
  @Test
  func theClockAndTheDayAreDamascusOnes() throws {
    let instant = try #require(ISO8601DateFormatter().date(from: "2026-12-03T21:05:09Z"))
    #expect(RoznamaText.clock(instant) == "00:05:09")
    #expect(SyriaCalendar.isoDay(instant) == "2026-12-04")
    #expect(SyriaCalendar.label(instant, weekday: true) == "الجمعة، 4 كانون الأول 2026")
  }

  @Test
  func theHijriDateMatchesTheWebsites() throws {
    let instant = try #require(ISO8601DateFormatter().date(from: "2026-12-03T21:30:00Z"))
    #expect(SyriaCalendar.hijriLabel(instant) == "24 جمادى الآخرة 1448 هـ")
    #expect(SyriaCalendar.hijriLabel(Self.damascus(2027, 2, 8)) == "1 رمضان 1448 هـ")
  }
}
