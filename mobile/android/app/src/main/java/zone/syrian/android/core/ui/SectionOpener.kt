package zone.syrian.android.core.ui

import androidx.compose.runtime.Composable
import zone.syrian.android.core.model.AppSection
import zone.syrian.android.navigation.Destination

/** Opens a section: its native screen when the app has one, otherwise its web page in a Custom Tab. */
@Composable
fun rememberSectionOpener(
    onNavigate: (Destination) -> Unit,
    onOpen: (String) -> Unit,
): (AppSection) -> Unit {
    val external = rememberExternalActions()
    return { section ->
        onOpen(section.id)
        val destination = section.destination
        if (destination != null) {
            onNavigate(destination)
        } else {
            section.webUrl?.let(external::openWeb)
        }
    }
}
