package zone.syrian.api.apis

import zone.syrian.api.infrastructure.CollectionFormats.*
import retrofit2.http.*
import retrofit2.Response
import okhttp3.RequestBody
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

import zone.syrian.api.models.InlineObject
import zone.syrian.api.models.V1BootstrapShow429Response
import zone.syrian.api.models.V1PhonebookIndex200Response

interface PhonebookApiApi {
    /**
     * GET v1/phonebook
     * 
     * 
     * Responses:
     *  - 200: 
     *  - 429: Too many requests
     *  - 422: Validation error
     *
     * @param q  (optional)
     * @param categoryId  (optional)
     * @return [V1PhonebookIndex200Response]
     */
    @GET("v1/phonebook")
    suspend fun v1PhonebookIndex(@Query("q") q: kotlin.String? = null, @Query("category_id") categoryId: kotlin.String? = null): Response<V1PhonebookIndex200Response>

}
