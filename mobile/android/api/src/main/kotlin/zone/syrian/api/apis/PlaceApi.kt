package zone.syrian.api.apis

import zone.syrian.api.infrastructure.CollectionFormats.*
import retrofit2.http.*
import retrofit2.Response
import okhttp3.RequestBody
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

import zone.syrian.api.models.InlineObject
import zone.syrian.api.models.InlineObject1
import zone.syrian.api.models.V1BootstrapShow429Response
import zone.syrian.api.models.V1PlacesIndex200Response
import zone.syrian.api.models.V1PlacesShow200Response

interface PlaceApi {

    /**
    * enum for parameter category
    */
    @Serializable
    enum class CategoryV1PlacesIndex(val value: kotlin.String) {
            @SerialName(value = "historical") historical("historical"),
            @SerialName(value = "natural") natural("natural"),
            @SerialName(value = "cultural") cultural("cultural"),
            @SerialName(value = "religious") religious("religious"),
            @SerialName(value = "abandoned") abandoned("abandoned"),
            @SerialName(value = "viewpoint") viewpoint("viewpoint"),
            @SerialName(value = "market") market("market"),
            @SerialName(value = "food") food("food"),
            @SerialName(value = "other") other("other"),
    }


    /**
    * enum for parameter sort
    */
    @Serializable
    enum class SortV1PlacesIndex(val value: kotlin.String) {
            @SerialName(value = "newest") newest("newest"),
            @SerialName(value = "popular") popular("popular"),
    }

    /**
     * GET v1/places
     * 
     * 
     * Responses:
     *  - 200: 
     *  - 429: Too many requests
     *  - 422: Validation error
     *
     * @param category  (optional)
     * @param q  (optional)
     * @param sort  (optional)
     * @param userId  (optional)
     * @param page  (optional)
     * @return [V1PlacesIndex200Response]
     */
    @GET("v1/places")
    suspend fun v1PlacesIndex(@Query("category") category: CategoryV1PlacesIndex? = null, @Query("q") q: kotlin.String? = null, @Query("sort") sort: SortV1PlacesIndex? = null, @Query("user_id") userId: kotlin.Int? = null, @Query("page") page: kotlin.Int? = null): Response<V1PlacesIndex200Response>

    /**
     * GET v1/places/{id}
     * 
     * 
     * Responses:
     *  - 200: 
     *  - 404: Not found
     *  - 429: Too many requests
     *
     * @param id 
     * @return [V1PlacesShow200Response]
     */
    @GET("v1/places/{id}")
    suspend fun v1PlacesShow(@Path("id") id: kotlin.Int): Response<V1PlacesShow200Response>

}
