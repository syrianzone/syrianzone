@testable import SyrianZone
import Testing

/// The website's own cases (`resources/js/Domain/promises/format.test.ts`):
/// the app must say a count the way the page does.
struct PromiseTextTests {
  @Test(arguments: [
    (1, "يوم"),
    (2, "يومان"),
    (3, "أيام"),
    (10, "أيام"),
    (11, "يوماً"),
    (47, "يوماً"),
    (99, "يوماً"),
    (100, "يوم"),
    (101, "يوم"),
    (102, "يوم"),
    (103, "أيام"),
    (110, "أيام"),
    (111, "يوماً"),
    (404, "أيام"),
    (700, "يوم"),
    (1124, "يوماً"),
    (-12, "يوماً")
  ])
  func dayWordFollowsTheLastTwoDigits(count: Int, word: String) {
    #expect(PromiseText.dayWord(count) == word)
  }

  @Test
  func phrasesSayOneAndTwoWithoutTheNumeral() {
    #expect(PromiseText.days(1) == "يوم واحد")
    #expect(PromiseText.days(2) == "يومان")
    #expect(PromiseText.days(5) == "5 أيام")
    #expect(PromiseText.days(30) == "30 يوماً")
    #expect(PromiseText.votes(1) == "صوت واحد")
    #expect(PromiseText.votes(7) == "7 أصوات")
    #expect(PromiseText.votes(131) == "131 صوتاً")
  }

  @Test
  func datesUseSyrianMonthsAndAreReadAsWritten() {
    #expect(PromiseText.date("2026-08-31") == "31 آب 2026")
    #expect(PromiseText.date("2025-01-01") == "1 كانون الثاني 2025")
    #expect(PromiseText.date("2025-12-31T23:30:00+03:00") == "31 كانون الأول 2025")
    #expect(PromiseText.date(nil).isEmpty)
  }

  @Test
  func numbersAreGroupedWithUpToTwoDecimals() {
    #expect(PromiseText.number(1250) == "1,250")
    #expect(PromiseText.number(12.5) == "12.5")
    #expect(PromiseText.number(0.333) == "0.33")
  }

  @Test(arguments: ["2024-02-29", "2025-01-01", "2025-12-31", "2026-03-01", "2028-02-29", "2100-03-01"])
  func aDaySurvivesTheRoundTripThroughItsNumber(iso: String) throws {
    let day = try #require(PromiseDay(iso))
    #expect(PromiseDay(number: day.number) == day)
    #expect(PromiseDay(number: day.number + 1).number == day.number + 1)
  }

  @Test
  func dayNumbersCountFromTheEpoch() {
    #expect(PromiseDay("1970-01-01")?.number == 0)
    #expect(PromiseDay("2025-01-01")?.number == 20089)
  }

  @Test(arguments: ["", "invalid", "2025-02-29", "2025-13-01", "2025-00-10"])
  func whatIsNotADateIsNotADay(iso: String) {
    #expect(PromiseDay(iso) == nil)
  }

  @Test
  func captionsAndSentencesNameTheCount() {
    let left = PromiseCounter(mode: "left", value: 47, state: "pending")
    #expect(left.numeral == "47")
    #expect(left.caption == "يوماً حتى الموعد")
    #expect(left.sentence == "بقي 47 يوماً حتى الموعد")

    let overdue = PromiseCounter(mode: "overdue", value: 2, state: "overdue")
    #expect(overdue.numeral == "+2")
    #expect(overdue.caption == "يومان من التأخير")
    #expect(overdue.sentence == "تجاوز الموعد بـيومان")

    #expect(PromiseCounter(mode: "late", value: 12, state: "fulfilled").sentence == "تحقق بعد الموعد بـ12 يوماً")
    #expect(PromiseCounter(mode: "took", value: 1, state: "broken").sentence == "حُكم بأنه لم يتحقق بعد يوم واحد من إطلاقه")
    #expect(PromiseCounter(mode: "ontime", value: 0, state: "partially_fulfilled").sentence == "تحقق جزئياً في يوم الموعد")

    let closed = PromiseCounter(mode: "closed", value: nil, state: "postponed")
    #expect(closed.numeral == nil)
    #expect(closed.caption == "أُجّل")
    // A mode this version does not know reads as closed, not as a wrong count.
    #expect(PromiseCounter(mode: "new_mode", value: 3, state: "retracted").caption == "سُحب")
  }

  @Test(arguments: [
    ("2025-01-31", 27, nil),
    ("2025-01-31", 28, "شهر من التأخير"),
    ("2024-01-31", 28, nil),
    ("2024-01-31", 29, "شهر من التأخير"),
    ("2025-01-01", 30, nil),
    ("2025-01-01", 31, "شهر من التأخير"),
    ("2025-04-01", 30, "شهر من التأخير"),
    ("2025-01-31", 58, "أكثر من شهر من التأخير"),
    ("2025-01-31", 59, "شهران من التأخير"),
    ("2024-02-29", 365, "سنة من التأخير"),
    ("2024-02-29", 366, "أكثر من سنة من التأخير"),
    ("2023-03-01", 365, "أكثر من 11 شهراً من التأخير"),
    ("2025-01-01", 304, "10 أشهر من التأخير"),
    ("2025-01-01", 305, "أكثر من 10 أشهر من التأخير"),
    ("2025-01-01", 365, "سنة من التأخير"),
    ("2025-01-01", 425, "أكثر من سنة وشهرين من التأخير"),
    ("2025-01-01", 730, "سنتان من التأخير"),
    ("2025-01-01", 789, "سنتان وشهران من التأخير"),
    ("2025-01-01", 790, "أكثر من سنتين وشهرين من التأخير"),
    ("2025-01-01", 1095, "3 سنوات من التأخير")
  ] as [(String, Int, String?)])
  func calendarCaptionCountsAnniversaries(deadline: String, days: Int, expected: String?) {
    let counter = PromiseCounter(mode: "overdue", value: days, state: "overdue")
    #expect(counter.calendarCaption(deadlineDate: deadline, statementDate: nil) == expected)
  }

  @Test(arguments: [
    ("left", 59, "بقي شهران على الموعد"),
    ("left", 60, "بقي أكثر من شهرين على الموعد"),
    ("early", 59, "قبل الموعد بشهرين"),
    ("early", 60, "قبل الموعد بأكثر من شهرين"),
    ("late", 61, "شهران بعد الموعد"),
    ("late", 62, "أكثر من شهرين بعد الموعد"),
    ("since", 61, "شهران منذ إطلاق الوعد"),
    ("since", 62, "أكثر من شهرين منذ إطلاق الوعد"),
    ("took", 61, "بعد شهرين من إطلاقه"),
    ("took", 62, "بعد أكثر من شهرين من إطلاقه")
  ])
  func calendarCaptionKeepsTheContextAndTheArabicCase(mode: String, days: Int, expected: String) {
    let counter = PromiseCounter(mode: mode, value: days, state: "fulfilled")
    #expect(counter.calendarCaption(deadlineDate: "2025-03-01", statementDate: "2025-03-01") == expected)
  }

  @Test
  func calendarCaptionMeasuresFromTheStatementWithoutADeadline() {
    let counter = PromiseCounter(mode: "since", value: 90, state: "pending")
    #expect(counter.calendarCaption(deadlineDate: nil, statementDate: "2025-01-01") == "3 أشهر منذ إطلاق الوعد")
  }

  @Test
  func calendarCaptionLeavesTheOtherCaptionsAlone() {
    for mode in ["today", "ontime", "closed"] {
      #expect(PromiseCounter(mode: mode, value: 365, state: "fulfilled").calendarCaption(deadlineDate: "2025-01-01", statementDate: nil) == nil)
    }
    for deadline in [nil, "", "invalid", "2025-02-29", "2025-13-01"] {
      #expect(PromiseCounter(mode: "overdue", value: 365, state: "overdue").calendarCaption(deadlineDate: deadline, statementDate: nil) == nil)
    }
    for days in [nil, 0, -1] {
      #expect(PromiseCounter(mode: "overdue", value: days, state: "overdue").calendarCaption(deadlineDate: "2025-01-01", statementDate: nil) == nil)
    }
  }

  @Test
  func aRefusalIsSaidInArabic() {
    let closed = "أُغلق التصويت على هذا الوعد بعد حسمه"
    let tooMany = "محاولات كثيرة. حاول لاحقاً."
    #expect(PromiseText.arabic(closed, or: tooMany) == closed)
    #expect(PromiseText.arabic("Too Many Attempts.", or: tooMany) == tooMany)
    #expect(PromiseText.arabic("", or: tooMany) == tooMany)
  }
}
