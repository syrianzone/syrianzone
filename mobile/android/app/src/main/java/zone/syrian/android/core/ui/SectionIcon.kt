package zone.syrian.android.core.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import zone.syrian.android.core.designsystem.LocalDarkTheme
import zone.syrian.android.core.model.AppSection

private const val ICON_DIR = "section-icons"

/**
 * A section's own icon, as the website draws it (its light or dark variant,
 * following the app's theme), on a soft circle. Sections the site has no
 * icon for get their Material symbol instead.
 */
@Composable
fun SectionIcon(
    section: AppSection,
    modifier: Modifier = Modifier,
    size: Dp = 48.dp,
) {
    val context = LocalContext.current
    val bundled =
        remember(context) {
            context.assets
                .list(ICON_DIR)
                .orEmpty()
                .toSet()
        }
    val key = section.iconKey ?: section.id
    val dark = LocalDarkTheme.current
    val file = listOf("$key-dark.svg".takeIf { dark }, "$key.svg").firstOrNull { it != null && it in bundled }
    if (file == null) {
        IconBadge(section.icon, modifier, size)
        return
    }
    Surface(modifier.size(size), shape = CircleShape, color = MaterialTheme.colorScheme.surfaceContainerHighest) {
        Box(contentAlignment = Alignment.Center) {
            AsyncImage(
                model = "file:///android_asset/$ICON_DIR/$file",
                contentDescription = null,
                modifier = Modifier.padding(size * 0.2f).size(size * 0.6f),
            )
        }
    }
}
