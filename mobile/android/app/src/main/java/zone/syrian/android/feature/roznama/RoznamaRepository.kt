package zone.syrian.android.feature.roznama

import zone.syrian.android.core.model.Governorate
import zone.syrian.android.core.network.PrayerTimes
import zone.syrian.android.core.network.TodayEvents
import zone.syrian.android.core.network.Weather
import zone.syrian.android.core.network.bodyOrThrow
import zone.syrian.android.core.util.SyriaTime
import zone.syrian.api.apis.EventsApi
import zone.syrian.api.apis.PrayerApi
import zone.syrian.api.apis.WeatherApi
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import javax.inject.Inject
import javax.inject.Singleton

/**
 * The Roznama's three small requests, each asked for by governorate. Answers
 * are kept in memory for the Damascus day (weather for half an hour), so Home
 * and the Roznama share one request, and coming back to a screen costs none:
 * the prayer-times endpoint sends no `Cache-Control`, so HTTP can't cache it.
 */
@Singleton
class RoznamaRepository
    @Inject
    constructor(
        private val prayerApi: PrayerApi,
        private val weatherApi: WeatherApi,
        private val eventsApi: EventsApi,
        dataSource: RoznamaDataSource,
    ) {
        val data: RoznamaData by lazy { dataSource.data }

        private val prayers = ConcurrentHashMap<String, PrayerTimes>()
        private val weathers = ConcurrentHashMap<String, Pair<Long, Weather>>()
        private val eventLists = ConcurrentHashMap<String, TodayEvents>()

        private fun prayerKey(
            governorate: Governorate,
            method: Int,
        ) = "${governorate.slug}|$method|${SyriaTime.today()}"

        /** Today's prayer times if they were already fetched, without a request. */
        fun cachedPrayerTimes(
            governorate: Governorate,
            method: Int,
        ): PrayerTimes? = prayers[prayerKey(governorate, method)]

        suspend fun prayerTimes(
            governorate: Governorate,
            method: Int,
        ): PrayerTimes {
            val key = prayerKey(governorate, method)
            prayers[key]?.let { return it }
            val response =
                prayerApi.v1PrayerTimesShow(
                    governorate = PrayerApi.GovernorateV1PrayerTimesShow.entries.first { it.value == governorate.slug },
                    method = PrayerApi.MethodV1PrayerTimesShow.entries.firstOrNull { it.value == method },
                )
            val times = response.bodyOrThrow().data
            // Offline, OkHttp may answer from a copy days old; another day's
            // timings and Hijri date must not show as today's.
            val served =
                response
                    .headers()
                    .getDate("Date")
                    ?.toInstant()
                    ?.atZone(SyriaTime.zone)
                    ?.toLocalDate()
            if (served != null && served != SyriaTime.today()) throw IOException("prayer times from $served")
            prayers[key] = times
            return times
        }

        suspend fun weather(governorate: Governorate): Weather {
            val now = System.currentTimeMillis()
            weathers[governorate.slug]?.let { (at, weather) -> if (now - at < WEATHER_TTL) return weather }
            val weather = weatherApi.v1WeatherShow(governorate = governorate.slug).bodyOrThrow().data
            weathers[governorate.slug] = now to weather
            return weather
        }

        /** Today's and upcoming events in [governorate], or in every governorate for null. */
        suspend fun events(governorate: Governorate?): TodayEvents {
            val scope = governorate?.slug ?: "all"
            val key = "$scope|${SyriaTime.today()}"
            eventLists[key]?.let { return it }
            val events =
                eventsApi
                    .v1EventsToday(governorate = EventsApi.GovernorateV1EventsToday.entries.first { it.value == scope })
                    .bodyOrThrow()
                    .data
            eventLists[key] = events
            return events
        }

        /** Pull to refresh: forget what is kept in memory (HTTP caching still applies). */
        fun clearMemory() {
            prayers.clear()
            weathers.clear()
            eventLists.clear()
        }

        /** Arabic for the weather's English description or WMO code. */
        fun weatherLabel(description: String): String = data.weather.descriptions[description.lowercase()] ?: description

        fun forecastLabel(code: Int): String? = data.weather.codes[code.toString()]

        private companion object {
            const val WEATHER_TTL = 30 * 60 * 1000L
        }
    }
