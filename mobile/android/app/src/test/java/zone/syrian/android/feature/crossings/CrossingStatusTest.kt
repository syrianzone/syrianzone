package zone.syrian.android.feature.crossings

import org.junit.Assert.assertEquals
import org.junit.Test
import zone.syrian.android.core.network.Crossing
import zone.syrian.android.core.network.CrossingWindow
import zone.syrian.android.core.util.SyriaTime
import zone.syrian.api.models.V1CrossingsIndex200ResponseDataInnerOverride
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZonedDateTime

class CrossingStatusTest {
    private fun crossing(
        windows: List<CrossingWindow>,
        openingSoon: Boolean = false,
        override: String? = null,
    ) = Crossing(
        id = 1,
        slug = "x",
        nameAr = "منفذ",
        nameEn = null,
        country = null,
        governorate = null,
        type = "crossing",
        // Stored "open" whatever the hours: the live state must not use it.
        status = "open",
        hoursAr = null,
        notesAr = null,
        phone = null,
        lat = null,
        lng = null,
        sortOrder = 1,
        direction = null,
        operationType = null,
        windows = windows,
        mapsUrl = null,
        openingSoon = openingSoon,
        `override` = override?.let { V1CrossingsIndex200ResponseDataInnerOverride(status = it) },
    )

    /** [hour]:[minute] in Damascus, whatever the machine's zone. */
    private fun at(
        hour: Int,
        minute: Int = 0,
    ) = ZonedDateTime.of(LocalDate.of(2026, 12, 1), LocalTime.of(hour, minute), SyriaTime.zone).toInstant()

    private val dayShift = listOf(CrossingWindow(start = "08:00", end = "16:00"))

    @Test
    fun followsTheWorkingWindowInDamascusTime() {
        assertEquals(LiveStatus.Open, crossing(dayShift).liveStatus(at(9)))
        assertEquals(LiveStatus.Closed, crossing(dayShift).liveStatus(at(16)))
        assertEquals(LiveStatus.Closed, crossing(dayShift).liveStatus(at(7, 59)))
    }

    @Test
    fun windowsPastMidnightWrap() {
        val night = listOf(CrossingWindow(start = "20:00", end = "04:00"))
        assertEquals(LiveStatus.Open, crossing(night).liveStatus(at(23)))
        assertEquals(LiveStatus.Open, crossing(night).liveStatus(at(3)))
        assertEquals(LiveStatus.Closed, crossing(night).liveStatus(at(12)))
    }

    @Test
    fun roundTheClockAndOverridesWin() {
        assertEquals(LiveStatus.Open, crossing(listOf(CrossingWindow(h24 = true))).liveStatus(at(3)))
        assertEquals(LiveStatus.Closed, crossing(dayShift, override = "closed").liveStatus(at(9)))
        assertEquals(LiveStatus.Opening, crossing(dayShift, openingSoon = true).liveStatus(at(9)))
    }
}
