package zone.syrian.android.feature.crossings

import zone.syrian.android.core.network.Crossing
import zone.syrian.android.core.network.CrossingWindow
import zone.syrian.android.core.util.SyriaTime
import java.time.Instant

enum class LiveStatus { Open, Closed, Opening }

/**
 * The web's `statusOf`: the stored `status` is not "open now" (ordinary
 * crossings are stored open whatever their hours), so the state comes from
 * `opening_soon`, then an override, then the working windows in Damascus time.
 */
fun Crossing.liveStatus(now: Instant): LiveStatus {
    if (openingSoon) return LiveStatus.Opening
    when (override?.status) {
        "open" -> return LiveStatus.Open
        "closed" -> return LiveStatus.Closed
    }
    val time = now.atZone(SyriaTime.zone)
    val minute = time.hour * 60 + time.minute
    return if (windows.any { it.isOpen(minute) }) LiveStatus.Open else LiveStatus.Closed
}

private fun CrossingWindow.isOpen(minute: Int): Boolean {
    if (h24 == true) return true
    val start = minutes(start) ?: return false
    val end = minutes(end) ?: return false
    return when {
        start == end -> true

        start < end -> minute in start until end

        // A window past midnight, e.g. 09:00 – 05:00.
        else -> minute >= start || minute < end
    }
}

private fun minutes(time: String?): Int? {
    val parts = time.orEmpty().split(":").mapNotNull { it.toIntOrNull() }
    return if (parts.size >= 2) parts[0] * 60 + parts[1] else null
}

val Crossing.typeLabel: String
    get() =
        when (type) {
            "crossing" -> "منفذ بري"
            "airport" -> "مطار"
            "seaport", "port" -> "مرفأ"
            else -> type
        }
