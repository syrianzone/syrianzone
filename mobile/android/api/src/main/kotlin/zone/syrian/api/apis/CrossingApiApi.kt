package zone.syrian.api.apis

import zone.syrian.api.infrastructure.CollectionFormats.*
import retrofit2.http.*
import retrofit2.Response
import okhttp3.RequestBody
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

import zone.syrian.api.models.InlineObject
import zone.syrian.api.models.V1BootstrapShow429Response
import zone.syrian.api.models.V1CrossingsIndex200Response

interface CrossingApiApi {
    /**
     * GET v1/crossings
     * Active border crossings and ports, filtered by the query
     * 
     * Responses:
     *  - 200: 
     *  - 429: Too many requests
     *  - 422: Validation error
     *
     * @param type  (optional)
     * @param country  (optional)
     * @param governorate  (optional)
     * @param status  (optional)
     * @param direction  (optional)
     * @param q  (optional)
     * @return [V1CrossingsIndex200Response]
     */
    @GET("v1/crossings")
    suspend fun v1CrossingsIndex(@Query("type") type: kotlin.String? = null, @Query("country") country: kotlin.String? = null, @Query("governorate") governorate: kotlin.String? = null, @Query("status") status: kotlin.String? = null, @Query("direction") direction: kotlin.String? = null, @Query("q") q: kotlin.String? = null): Response<V1CrossingsIndex200Response>

}
