package zone.syrian.api.apis

import zone.syrian.api.infrastructure.CollectionFormats.*
import retrofit2.http.*
import retrofit2.Response
import okhttp3.RequestBody
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

import zone.syrian.api.models.InlineObject
import zone.syrian.api.models.V1BootstrapShow429Response
import zone.syrian.api.models.V1EventsToday200Response
import zone.syrian.api.models.V1EventsToday502Response

interface EventsApi {

    /**
    * enum for parameter governorate
    */
    @Serializable
    enum class GovernorateV1EventsToday(val value: kotlin.String) {
            @SerialName(value = "damascus") damascus("damascus"),
            @SerialName(value = "aleppo") aleppo("aleppo"),
            @SerialName(value = "homs") homs("homs"),
            @SerialName(value = "hama") hama("hama"),
            @SerialName(value = "latakia") latakia("latakia"),
            @SerialName(value = "tartus") tartus("tartus"),
            @SerialName(value = "deir-ez-zor") deirMinusEzMinusZor("deir-ez-zor"),
            @SerialName(value = "idlib") idlib("idlib"),
            @SerialName(value = "daraa") daraa("daraa"),
            @SerialName(value = "quneitra") quneitra("quneitra"),
            @SerialName(value = "sweida") sweida("sweida"),
            @SerialName(value = "rural-damascus") ruralMinusDamascus("rural-damascus"),
            @SerialName(value = "hasakah") hasakah("hasakah"),
            @SerialName(value = "raqqa") raqqa("raqqa"),
            @SerialName(value = "all") all("all"),
    }


    /**
    * enum for parameter scope
    */
    @Serializable
    enum class ScopeV1EventsToday(val value: kotlin.String) {
            @SerialName(value = "today") today("today"),
            @SerialName(value = "upcoming") upcoming("upcoming"),
    }

    /**
     * GET v1/events/today
     * 
     * 
     * Responses:
     *  - 200: 
     *  - 502: 
     *  - 429: Too many requests
     *  - 422: Validation error
     *
     * @param governorate 
     * @param scope  (optional)
     * @return [V1EventsToday200Response]
     */
    @GET("v1/events/today")
    suspend fun v1EventsToday(@Query("governorate") governorate: GovernorateV1EventsToday, @Query("scope") scope: ScopeV1EventsToday? = null): Response<V1EventsToday200Response>

}
