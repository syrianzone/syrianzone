package zone.syrian.android.core.network

import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.Json
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import zone.syrian.android.core.data.SiteSnapshot
import zone.syrian.android.core.model.SectionCatalog
import zone.syrian.api.apis.PrayerApi
import zone.syrian.api.models.V1BootstrapShow200Response
import zone.syrian.api.models.V1CrossingsIndex200Response
import zone.syrian.api.models.V1EventsToday200Response
import zone.syrian.api.models.V1PhonebookIndex200Response
import zone.syrian.api.models.V1PlacesIndex200Response
import zone.syrian.api.models.V1PlacesShow200Response
import zone.syrian.api.models.V1PrayerTimesShow200Response
import zone.syrian.api.models.V1SearchGlobal200Response
import zone.syrian.api.models.V1WeatherShow200Response
import java.io.File

/**
 * Live responses (scripts/capture-fixtures.sh) decode with the models
 * generated from the spec, under the app's own JSON settings.
 */
class ApiContractTest {
    private val json = NetworkModule.json()

    private fun <T> decode(
        name: String,
        serializer: KSerializer<T>,
    ): T = json.decodeFromString(serializer, File("src/test/resources/fixtures/$name.json").readText())

    @Test
    fun everyFixtureDecodes() {
        val navigation = decode("bootstrap", V1BootstrapShow200Response.serializer()).data.navigation
        assertTrue(SectionCatalog.from(navigation).sections.any { it.isNative })
        decode("search", V1SearchGlobal200Response.serializer())
        assertTrue(decode("phonebook", V1PhonebookIndex200Response.serializer()).data.propertyEntries.isNotEmpty())
        assertTrue(decode("crossings", V1CrossingsIndex200Response.serializer()).data.isNotEmpty())
        assertTrue(decode("places", V1PlacesIndex200Response.serializer()).meta.pagination.total > 0)
        decode("place", V1PlacesShow200Response.serializer())
        assertEquals(6, decode("prayer", V1PrayerTimesShow200Response.serializer()).data.timings.size)
        decode("weather", V1WeatherShow200Response.serializer())
        decode("events", V1EventsToday200Response.serializer())
    }

    @Test
    fun bundledSiteSnapshotMatchesTheSpec() {
        val site = json.decodeFromString(SiteSnapshot.serializer(), File("src/main/assets/site.json").readText())
        assertTrue(site.navigation.items.isNotEmpty())
        assertTrue(site.themes.items.any { it.id == site.themes.defaults.light })
        assertTrue(site.themes.items.any { it.id == site.themes.defaults.dark })
    }

    /** Generated query enums must reach the server as their wire values, not Kotlin names. */
    @Test
    fun enumQueriesUseWireValues() {
        MockWebServer().use { server ->
            server.enqueue(MockResponse.Builder().code(500).build())
            server.start()
            val api =
                Retrofit
                    .Builder()
                    .baseUrl(server.url("/api/"))
                    .client(OkHttpClient())
                    .addConverterFactory(EnumQueryConverterFactory)
                    .addConverterFactory(Json.asConverterFactory("application/json".toMediaType()))
                    .build()
                    .create(PrayerApi::class.java)
            kotlinx.coroutines.runBlocking {
                api.v1PrayerTimesShow(
                    governorate = PrayerApi.GovernorateV1PrayerTimesShow.deirMinusEzMinusZor,
                    method = PrayerApi.MethodV1PrayerTimesShow._3,
                )
            }
            val url = server.takeRequest().url
            assertEquals("deir-ez-zor", url.queryParameter("governorate"))
            assertEquals("3", url.queryParameter("method"))
        }
    }
}
