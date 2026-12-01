package zone.syrian.api.apis

import zone.syrian.api.infrastructure.CollectionFormats.*
import retrofit2.http.*
import retrofit2.Response
import okhttp3.RequestBody
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

import zone.syrian.api.models.InlineObject
import zone.syrian.api.models.V1BootstrapShow429Response
import zone.syrian.api.models.V1PrayerTimesShow200Response
import zone.syrian.api.models.V1PrayerTimesShow502Response

interface PrayerApi {

    /**
    * enum for parameter governorate
    */
    @Serializable
    enum class GovernorateV1PrayerTimesShow(val value: kotlin.String) {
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
    }


    /**
    * enum for parameter method
    */
    @Serializable
    enum class MethodV1PrayerTimesShow(val value: kotlin.Int) {
            @SerialName(value = "3") _3(3),
            @SerialName(value = "5") _5(5),
            @SerialName(value = "4") _4(4),
            @SerialName(value = "1") _1(1),
            @SerialName(value = "2") _2(2),
            @SerialName(value = "8") _8(8),
            @SerialName(value = "9") _9(9),
            @SerialName(value = "10") _10(10),
            @SerialName(value = "11") _11(11),
            @SerialName(value = "12") _12(12),
            @SerialName(value = "13") _13(13),
            @SerialName(value = "0") _0(0),
            @SerialName(value = "7") _7(7),
            @SerialName(value = "14") _14(14),
            @SerialName(value = "15") _15(15),
            @SerialName(value = "16") _16(16),
    }

    /**
     * GET v1/prayer-times
     * 
     * 
     * Responses:
     *  - 200: 
     *  - 502: 
     *  - 422: Validation error
     *  - 429: Too many requests
     *
     * @param governorate  (optional)
     * @param latitude  (optional)
     * @param longitude  (optional)
     * @param method  (optional)
     * @return [V1PrayerTimesShow200Response]
     */
    @GET("v1/prayer-times")
    suspend fun v1PrayerTimesShow(@Query("governorate") governorate: GovernorateV1PrayerTimesShow? = null, @Query("latitude") latitude: kotlin.Double? = null, @Query("longitude") longitude: kotlin.Double? = null, @Query("method") method: MethodV1PrayerTimesShow? = null): Response<V1PrayerTimesShow200Response>

}
