package zone.syrian.android.feature.places

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalance
import androidx.compose.material.icons.filled.Domain
import androidx.compose.material.icons.filled.Forest
import androidx.compose.material.icons.filled.Landscape
import androidx.compose.material.icons.filled.Mosque
import androidx.compose.material.icons.filled.Place
import androidx.compose.material.icons.filled.Restaurant
import androidx.compose.material.icons.filled.Storefront
import androidx.compose.material.icons.filled.TheaterComedy
import androidx.compose.ui.graphics.vector.ImageVector
import zone.syrian.api.apis.PlaceApi

/** The place categories with the web's labels (resources/data/places.json). */
enum class PlaceCategory(
    val api: PlaceApi.CategoryV1PlacesIndex,
    val labelAr: String,
    val icon: ImageVector,
) {
    Historical(PlaceApi.CategoryV1PlacesIndex.historical, "تاريخي", Icons.Default.AccountBalance),
    Natural(PlaceApi.CategoryV1PlacesIndex.natural, "طبيعي", Icons.Default.Forest),
    Cultural(PlaceApi.CategoryV1PlacesIndex.cultural, "ثقافي", Icons.Default.TheaterComedy),
    Religious(PlaceApi.CategoryV1PlacesIndex.religious, "ديني", Icons.Default.Mosque),
    Abandoned(PlaceApi.CategoryV1PlacesIndex.abandoned, "مهجور", Icons.Default.Domain),
    Viewpoint(PlaceApi.CategoryV1PlacesIndex.viewpoint, "إطلالة", Icons.Default.Landscape),
    Market(PlaceApi.CategoryV1PlacesIndex.market, "سوق", Icons.Default.Storefront),
    Food(PlaceApi.CategoryV1PlacesIndex.food, "مأكولات", Icons.Default.Restaurant),
    Other(PlaceApi.CategoryV1PlacesIndex.other, "آخر", Icons.Default.Place),
    ;

    companion object {
        fun of(value: String?): PlaceCategory? = entries.firstOrNull { it.api.value == value }
    }
}

enum class PlaceSort(
    val api: PlaceApi.SortV1PlacesIndex,
    val labelAr: String,
) {
    Newest(PlaceApi.SortV1PlacesIndex.newest, "الأحدث"),
    Popular(PlaceApi.SortV1PlacesIndex.popular, "الأكثر حفظاً"),
}
