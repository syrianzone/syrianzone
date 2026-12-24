package zone.syrian.android.feature.roznama

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import zone.syrian.android.core.util.SyriaTime
import java.io.File
import java.time.LocalDate
import java.time.LocalTime

class RoznamaLogicTest {
    private val data: RoznamaData =
        Json.decodeFromString(RoznamaData.serializer(), File("src/main/assets/roznama.json").readText())

    @Test
    fun nextHolidayLooksIntoNextYear() {
        val next = Holidays.next(LocalDate.of(2026, 12, 26), data)
        assertEquals(LocalDate.of(2027, 1, 1), next?.date)
    }

    @Test
    fun holidaysThatShareADayAreNamedTogether() {
        val next = Holidays.next(LocalDate.of(2027, 3, 19), data)
        assertEquals("عيد النوروز وعيد الأم", next?.name)
        assertEquals(LocalDate.of(2027, 3, 21), next?.date)
    }

    @Test
    fun variableHolidaysComeFromTheBundle() {
        val names = Holidays.forYear(2027, data).map { it.name }
        assertTrue("عيد الفطر السعيد" in names)
        assertTrue("عيد الأضحى المبارك" in names)
    }

    @Test
    fun afterIshaTheNextPrayerIsTomorrowsFajr() {
        val day = LocalDate.of(2026, 12, 1)
        val moments = PrayerSchedule.moments(mapOf("Fajr" to "05:53", "Dhuhr" to "12:24", "Isha" to "18:50"), day)
        val next = PrayerSchedule.next(moments, SyriaTime.instant(day, LocalTime.of(21, 0)))
        assertEquals("Fajr", next?.key)
        assertEquals(SyriaTime.instant(day.plusDays(1), LocalTime.of(5, 53)), next?.instant)
    }

    @Test
    fun countdownIsReadableArabic() {
        assertEquals("بعد ساعتين و5 دقائق", SyriaTime.countdown(java.time.Duration.ofMinutes(125)))
        assertEquals("بعد دقيقة", SyriaTime.countdown(java.time.Duration.ofSeconds(30)))
    }
}
