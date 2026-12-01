package zone.syrian.android.navigation

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.TouchApp
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import zone.syrian.android.R
import zone.syrian.android.core.ui.MessagePane

/** The empty detail pane beside a list on a wide screen. */
@Composable
fun DetailPlaceholder(modifier: Modifier = Modifier) {
    MessagePane(Icons.Outlined.TouchApp, stringResource(R.string.detail_placeholder), modifier)
}
