package zone.syrian.android.core.util

import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.ZonedDateTime
import java.time.chrono.HijrahDate
import java.time.temporal.ChronoField

/**
 * Dates as Syria lives them: the Damascus day boundary and the Levantine
 * month names (كانون الثاني، شباط…), whatever the device's own zone is.
 */
object SyriaTime {
    private val SYRIA_OFFSET: ZoneOffset = ZoneOffset.ofHours(3)

    /**
     * Asia/Damascus. Syria has kept UTC+3 all year since late 2022, but old
     * phones whose time-zone data predates that still switch to +2 in winter;
     * when the device's rules disagree, the fixed +3 offset is used instead.
     */
    val zone: ZoneId =
        ZoneId.of("Asia/Damascus").takeIf { damascus ->
            val now = Instant.now()
            // Check today and half a year away, so both seasons are covered.
            listOf(now, now.plus(Duration.ofDays(182))).all { damascus.rules.getOffset(it) == SYRIA_OFFSET }
        } ?: SYRIA_OFFSET

    val months =
        listOf(
            "كانون الثاني",
            "شباط",
            "آذار",
            "نيسان",
            "أيار",
            "حزيران",
            "تموز",
            "آب",
            "أيلول",
            "تشرين الأول",
            "تشرين الثاني",
            "كانون الأول",
        )

    /** Indexed by ISO day of week − 1 (Monday first). */
    private val weekdays = listOf("الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت", "الأحد")

    private val hijriMonths =
        listOf(
            "محرّم",
            "صفر",
            "ربيع الأول",
            "ربيع الآخر",
            "جمادى الأولى",
            "جمادى الآخرة",
            "رجب",
            "شعبان",
            "رمضان",
            "شوّال",
            "ذو القعدة",
            "ذو الحجة",
        )

    fun now(): ZonedDateTime = ZonedDateTime.now(zone)

    fun today(): LocalDate = LocalDate.now(zone)

    /** `الثلاثاء، 1 كانون الأول 2026`. */
    fun label(
        date: LocalDate,
        weekday: Boolean = false,
        year: Boolean = true,
    ): String {
        var text = "${date.dayOfMonth} ${months[date.monthValue - 1]}"
        if (year) text += " ${date.year}"
        if (weekday) text = "${weekdayName(date)}، $text"
        return text
    }

    fun weekdayName(date: LocalDate): String = weekdays[date.dayOfWeek.value - 1]

    /**
     * The Umm al-Qura date, shown until the prayer times (which carry the
     * announced Hijri date) load.
     */
    fun hijriLabel(date: LocalDate): String {
        val hijri = HijrahDate.from(date)
        return "${hijri.get(ChronoField.DAY_OF_MONTH)} ${hijriMonths[hijri.get(ChronoField.MONTH_OF_YEAR) - 1]} " +
            "${hijri.get(ChronoField.YEAR)} هـ"
    }

    /** `05:53` on [date] in Damascus, as an instant. */
    fun instant(
        date: LocalDate,
        time: LocalTime,
    ): Instant = ZonedDateTime.of(date, time, zone).toInstant()

    /** `بعد ساعتين و5 دقائق`-style countdown, in whole minutes, rounding up. */
    fun countdown(until: Duration): String {
        val minutes = ((until.seconds + 59) / 60).coerceAtLeast(0)
        val hours = minutes / 60
        val rest = minutes % 60
        return when {
            minutes < 1 -> "الآن"
            hours == 0L -> "بعد ${minutesLabel(rest)}"
            rest == 0L -> "بعد ${hoursLabel(hours)}"
            else -> "بعد ${hoursLabel(hours)} و${minutesLabel(rest)}"
        }
    }

    /** Whole days from [from] to [to] (negative when [to] has passed). */
    fun daysBetween(
        from: LocalDate,
        to: LocalDate,
    ): Long = to.toEpochDay() - from.toEpochDay()

    fun daysLabel(days: Long): String =
        when (days) {
            0L -> "اليوم"
            1L -> "غداً"
            2L -> "بعد يومين"
            in 3L..10L -> "بعد $days أيام"
            else -> "بعد $days يوماً"
        }

    private fun hoursLabel(hours: Long) =
        when (hours) {
            1L -> "ساعة"
            2L -> "ساعتين"
            in 3L..10L -> "$hours ساعات"
            else -> "$hours ساعة"
        }

    private fun minutesLabel(minutes: Long) =
        when (minutes) {
            1L -> "دقيقة"
            2L -> "دقيقتين"
            in 3L..10L -> "$minutes دقائق"
            else -> "$minutes دقيقة"
        }
}
