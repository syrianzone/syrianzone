package zone.syrian.android.navigation

import androidx.navigation3.runtime.NavKey
import kotlinx.serialization.Serializable

// Every screen the app can show. Top-level destinations sit in the navigation
// bar (or rail); the rest are pushed onto the current tab's back stack. The
// hierarchy is sealed so back stacks can be saved and restored as JSON.

@Serializable
sealed interface Destination : NavKey

@Serializable
sealed interface TopLevel : Destination

/** A detail pane: opening another one of the same kind replaces it instead of stacking. */
@Serializable
sealed interface Detail : Destination

@Serializable
data object Home : TopLevel

@Serializable
data object Roznama : Destination

@Serializable
data object Sections : TopLevel

@Serializable
data object Search : Destination

@Serializable
data object Settings : Destination

@Serializable
data object Phonebook : Destination

@Serializable
data object Crossings : Destination

@Serializable
data class CrossingDetail(
    val slug: String,
) : Detail

@Serializable
data class Places(
    val category: String? = null,
) : Destination

@Serializable
data class PlaceDetail(
    val id: Int,
    val name: String = "",
) : Detail
