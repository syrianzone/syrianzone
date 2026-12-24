package zone.syrian.android.feature.roznama

import android.content.Context
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import zone.syrian.android.core.util.SyriaTime
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.util.Locale
import javax.inject.Inject
import javax.inject.Singleton

/**
 * What the web bundles for the Roznama, exported by scripts/generate.sh to
 * `assets/roznama.json`: the variable holiday dates, the expected Ramadan
 * dates, the prayer methods and the Arabic weather labels.
 */
@Serializable
data class RoznamaData(
    /** Year → holiday id → the dates it falls on that year. */
    val holidays: Map<String, Map<String, List<MonthDay>>>,
    val ramadan: List<Ramadan>,
    val prayer: Prayer,
    val weather: WeatherLabels,
) {
    @Serializable
    data class MonthDay(
        val month: Int,
        val day: Int,
    )

    @Serializable
    data class Ramadan(
        val hijriYear: Int,
        val start: String,
        val end: String,
    )

    @Serializable
    data class PrayerMethod(
        val id: Int,
        val name: String,
    )

    @Serializable
    data class Prayer(
        val defaultMethod: Int,
        val methods: List<PrayerMethod>,
    )

    @Serializable
    data class WeatherLabels(
        /** WMO code → short Arabic label. */
        val codes: Map<String, String>,
        /** Lowercased English description → Arabic. */
        val descriptions: Map<String, String>,
    )

    fun methodName(id: Int): String? = prayer.methods.firstOrNull { it.id == id }?.name
}

@Singleton
class RoznamaDataSource
    @Inject
    constructor(
        @ApplicationContext context: Context,
        json: Json,
    ) {
        val data: RoznamaData by lazy {
            context.assets.open("roznama.json").use {
                json.decodeFromString(RoznamaData.serializer(), it.readBytes().decodeToString())
            }
        }
    }

// MARK: Holidays

data class Holiday(
    val name: String,
    val date: LocalDate,
    val detail: String,
    val isNew: Boolean = false,
)

object Holidays {
    /** The variable holidays, in the web's order and wording. */
    private val variable =
        listOf(
            Triple("eid-fitr", "عيد الفطر السعيد", "عطلة عيد الفطر السعيد (3 أيام)."),
            Triple("eid-adha", "عيد الأضحى المبارك", "عطلة عيد الأضحى المبارك (4 أيام)."),
            Triple("hijri-new-year", "رأس السنة الهجرية", "رأس السنة الهجرية الجديدة."),
            Triple("mawlid", "المولد النبوي الشريف", "ذكرى المولد النبوي الشريف."),
            Triple("western-easter", "عيد الفصح المجيد (غربي)", "عيد الفصح المجيد (التقويم الغربي)."),
            Triple("eastern-easter", "عيد الفصح المجيد (شرقي)", "عيد الفصح المجيد (التقويم الشرقي)."),
        )

    /** The official holidays of [year] by date: the fixed national ones (from the web's page) and the bundled variable ones. */
    fun forYear(
        year: Int,
        data: RoznamaData,
    ): List<Holiday> {
        fun on(
            month: Int,
            day: Int,
        ) = LocalDate.of(year, month, day)
        val list =
            mutableListOf(
                Holiday("رأس السنة الميلادية", on(1, 1), "بداية العام الميلادي الجديد"),
                Holiday(
                    "عيد الثورة السورية",
                    on(3, 18),
                    "ذكرى انطلاق الثورة السورية عام 2011، اعتمد كعيد وطني رسمي بموجب المرسوم 188 لعام 2025.",
                    isNew = true,
                ),
                Holiday(
                    "عيد النوروز",
                    on(3, 21),
                    "عيد وطني للربيع والتآخي، اعتمد كعطلة رسمية بموجب المرسوم 13 لعام 2026.",
                    isNew = true,
                ),
                Holiday("عيد الأم", on(3, 21), "تكريم للأم ودورها في المجتمع."),
                Holiday("عيد الجلاء", on(4, 17), "ذكرى جلاء آخر جندي فرنسي عن الأراضي السورية عام 1946."),
                Holiday("عيد العمال العالمي", on(5, 1), "تكريم للعمال وجهودهم."),
                Holiday(
                    "عيد التحرير الوطني",
                    on(12, 8),
                    "العيد الوطني الجديد المعتمد بموجب المرسوم 188 لعام 2025 احتفاءً بسقوط الاستبداد عام 2024.",
                    isNew = true,
                ),
                Holiday("عيد الميلاد المجيد", on(12, 25), "ذكرى ميلاد السيد المسيح عليه السلام."),
            )
        val dates = data.holidays[year.toString()].orEmpty()
        for ((id, name, detail) in variable) {
            dates[id].orEmpty().forEach { list += Holiday(name, on(it.month, it.day), detail) }
        }
        return list.sortedBy { it.date }
    }

    /**
     * The next holiday on or after [today], looking into next year once this year's are over.
     * Holidays that share its day are named together, as on the web.
     */
    fun next(
        today: LocalDate,
        data: RoznamaData,
    ): Holiday? {
        val upcoming = (forYear(today.year, data) + forYear(today.year + 1, data)).filter { it.date >= today }
        val first = upcoming.firstOrNull() ?: return null
        val same = upcoming.filter { it.date == first.date }
        return first.copy(name = same.joinToString(" و") { it.name }, detail = same.joinToString(" ") { it.detail })
    }
}

// MARK: Ramadan

sealed interface RamadanStatus {
    val hijriYear: Int

    data class Upcoming(
        override val hijriYear: Int,
        val start: LocalDate,
        val daysLeft: Long,
    ) : RamadanStatus

    data class During(
        override val hijriYear: Int,
        val day: Long,
        val daysLeft: Long,
    ) : RamadanStatus

    companion object {
        /** Where [today] sits against the next Ramadan the imsakiya tables cover; null once the last is over. */
        fun on(
            today: LocalDate,
            data: RoznamaData,
        ): RamadanStatus? {
            for (ramadan in data.ramadan) {
                val start = runCatching { LocalDate.parse(ramadan.start.take(10)) }.getOrNull() ?: continue
                val end = runCatching { LocalDate.parse(ramadan.end.take(10)) }.getOrNull() ?: continue
                val toStart = SyriaTime.daysBetween(today, start)
                if (toStart > 0) return Upcoming(ramadan.hijriYear, start, toStart)
                val toEnd = SyriaTime.daysBetween(today, end)
                if (toEnd >= 0) return During(ramadan.hijriYear, 1 - toStart, toEnd)
            }
            return null
        }
    }
}

// MARK: Prayer times

data class PrayerMoment(
    val key: String,
    val name: String,
    /** `05:53`, Damascus time, as the API sent it. */
    val time: String,
    val instant: Instant,
) {
    /** Sunrise is on the timeline but isn't a prayer. */
    val isPrayer: Boolean get() = key != "Sunrise"
}

object PrayerSchedule {
    private val names =
        linkedMapOf(
            "Fajr" to "الفجر",
            "Sunrise" to "الشروق",
            "Dhuhr" to "الظهر",
            "Asr" to "العصر",
            "Maghrib" to "المغرب",
            "Isha" to "العشاء",
        )

    /** The day's timings (`HH:mm`, Damascus time) as instants on [day]. */
    fun moments(
        timings: Map<String, String>,
        day: LocalDate,
    ): List<PrayerMoment> =
        names.mapNotNull { (key, name) ->
            val parts =
                timings[key]
                    .orEmpty()
                    .take(5)
                    .split(":")
                    .mapNotNull { it.toIntOrNull() }
            if (parts.size != 2) return@mapNotNull null
            val time = LocalTime.of(parts[0], parts[1])
            PrayerMoment(key, name, String.format(Locale.ROOT, "%02d:%02d", parts[0], parts[1]), SyriaTime.instant(day, time))
        }

    /** The next moment after [now]; after Isha, tomorrow's Fajr (today's time plus a day, as the web does). */
    fun next(
        moments: List<PrayerMoment>,
        now: Instant,
    ): PrayerMoment? =
        moments.firstOrNull { it.instant > now }
            ?: moments.firstOrNull()?.let { it.copy(instant = it.instant.plusSeconds(SECONDS_PER_DAY)) }

    private const val SECONDS_PER_DAY = 86_400L
}
