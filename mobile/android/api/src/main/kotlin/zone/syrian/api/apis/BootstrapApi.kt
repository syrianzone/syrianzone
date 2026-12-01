package zone.syrian.api.apis

import zone.syrian.api.infrastructure.CollectionFormats.*
import retrofit2.http.*
import retrofit2.Response
import okhttp3.RequestBody
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

import zone.syrian.api.models.V1BootstrapShow200Response
import zone.syrian.api.models.V1BootstrapShow429Response

interface BootstrapApi {
    /**
     * GET v1/bootstrap
     * 
     * 
     * Responses:
     *  - 200: 
     *  - 304: 
     *  - 429: Too many requests
     *
     * @return [V1BootstrapShow200Response]
     */
    @GET("v1/bootstrap")
    suspend fun v1BootstrapShow(): Response<V1BootstrapShow200Response>

}
