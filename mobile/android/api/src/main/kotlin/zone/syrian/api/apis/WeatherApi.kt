package zone.syrian.api.apis

import zone.syrian.api.infrastructure.CollectionFormats.*
import retrofit2.http.*
import retrofit2.Response
import okhttp3.RequestBody
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

import zone.syrian.api.models.V1BootstrapShow429Response
import zone.syrian.api.models.V1WeatherShow200Response
import zone.syrian.api.models.V1WeatherShow422Response
import zone.syrian.api.models.V1WeatherShow502Response

interface WeatherApi {
    /**
     * GET v1/weather
     * 
     * 
     * Responses:
     *  - 200: 
     *  - 502: 
     *  - 422: 
     *  - 429: Too many requests
     *
     * @param governorate  (optional)
     * @param lat  (optional)
     * @param lon  (optional)
     * @return [V1WeatherShow200Response]
     */
    @GET("v1/weather")
    suspend fun v1WeatherShow(@Query("governorate") governorate: kotlin.String? = null, @Query("lat") lat: kotlin.String? = null, @Query("lon") lon: kotlin.String? = null): Response<V1WeatherShow200Response>

}
