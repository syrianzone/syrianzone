package zone.syrian.android.core.network

import retrofit2.HttpException
import retrofit2.Response
import zone.syrian.api.models.V1BootstrapShow200ResponseDataNavigation
import zone.syrian.api.models.V1BootstrapShow200ResponseDataNavigationItemsInner
import zone.syrian.api.models.V1CrossingsIndex200ResponseDataInner
import zone.syrian.api.models.V1CrossingsIndex200ResponseDataInnerWindowsInner
import zone.syrian.api.models.V1EventsToday200ResponseData
import zone.syrian.api.models.V1EventsToday200ResponseDataEventsInner
import zone.syrian.api.models.V1PhonebookIndex200ResponseData
import zone.syrian.api.models.V1PhonebookIndex200ResponseDataCategoriesInner
import zone.syrian.api.models.V1PhonebookIndex200ResponseDataEntriesInner
import zone.syrian.api.models.V1PlacesIndex200Response
import zone.syrian.api.models.V1PlacesIndex200ResponseDataInner
import zone.syrian.api.models.V1PlacesShow200ResponseData
import zone.syrian.api.models.V1PrayerTimesShow200ResponseData
import zone.syrian.api.models.V1SearchGlobal200ResponseData
import zone.syrian.api.models.V1WeatherShow200ResponseData

// Short names for the generated payloads (api/src/main/kotlin). The shapes
// belong to the spec; presentation helpers live next to the features.

typealias SiteNavigation = V1BootstrapShow200ResponseDataNavigation
typealias SiteNavigationItem = V1BootstrapShow200ResponseDataNavigationItemsInner
typealias SearchResults = V1SearchGlobal200ResponseData
typealias Phonebook = V1PhonebookIndex200ResponseData
typealias PhonebookCategory = V1PhonebookIndex200ResponseDataCategoriesInner
typealias PhonebookEntry = V1PhonebookIndex200ResponseDataEntriesInner
typealias Crossing = V1CrossingsIndex200ResponseDataInner
typealias CrossingWindow = V1CrossingsIndex200ResponseDataInnerWindowsInner
typealias PlacesPage = V1PlacesIndex200Response
typealias PlaceSummary = V1PlacesIndex200ResponseDataInner
typealias PlaceDetail = V1PlacesShow200ResponseData
typealias PrayerTimes = V1PrayerTimesShow200ResponseData
typealias Weather = V1WeatherShow200ResponseData
typealias TodayEvents = V1EventsToday200ResponseData
typealias TodayEvent = V1EventsToday200ResponseDataEventsInner

/** The body of a successful response, or an [HttpException] for anything else. */
fun <T : Any> Response<T>.bodyOrThrow(): T {
    val body = body()
    if (!isSuccessful || body == null) throw HttpException(this)
    return body
}

/** Absolute URL for a site path (`/mishwar/12`) or an absolute link. */
fun siteUrl(pathOrUrl: String?): String? =
    when {
        pathOrUrl.isNullOrBlank() -> null
        pathOrUrl.startsWith("/") -> "https://syrian.zone$pathOrUrl"
        else -> pathOrUrl
    }

typealias SiteThemes = zone.syrian.api.models.V1BootstrapShow200ResponseDataThemes
typealias SiteTheme = zone.syrian.api.models.V1BootstrapShow200ResponseDataThemesItemsInner
