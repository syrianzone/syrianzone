package zone.syrian.api.apis

import zone.syrian.api.infrastructure.CollectionFormats.*
import retrofit2.http.*
import retrofit2.Response
import okhttp3.RequestBody
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

import zone.syrian.api.models.InlineObject
import zone.syrian.api.models.V1BootstrapShow429Response
import zone.syrian.api.models.V1SearchGlobal200Response

interface GlobalSearchApi {
    /**
     * GET v1/search/global
     * The site-wide search box: a few matches per module, keyed by module. A query under two characters answers every module empty
     * 
     * Responses:
     *  - 200: 
     *  - 429: Too many requests
     *  - 422: Validation error
     *
     * @param q  (optional)
     * @return [V1SearchGlobal200Response]
     */
    @GET("v1/search/global")
    suspend fun v1SearchGlobal(@Query("q") q: kotlin.String? = null): Response<V1SearchGlobal200Response>

}
