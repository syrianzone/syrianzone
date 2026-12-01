package zone.syrian.android.feature.sections

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.filled.PushPin
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconToggleButton
import androidx.compose.material3.LargeTopAppBar
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import zone.syrian.android.R
import zone.syrian.android.core.model.AppSection
import zone.syrian.android.core.ui.ListHeader
import zone.syrian.android.core.ui.LoadingPane
import zone.syrian.android.core.ui.SectionIcon
import zone.syrian.android.core.ui.rememberSectionOpener
import zone.syrian.android.navigation.Destination
import zone.syrian.android.navigation.Settings

/** الأقسام — every section of the site, grouped as the website groups them, each pinnable to Home. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SectionsScreen(
    onNavigate: (Destination) -> Unit,
    modifier: Modifier = Modifier,
    viewModel: SectionsViewModel = hiltViewModel(),
) {
    val shortcuts by viewModel.shortcuts.collectAsStateWithLifecycle()
    val open = rememberSectionOpener(onNavigate, viewModel::recordOpened)
    val scrollBehavior = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()

    Scaffold(
        modifier = modifier.nestedScroll(scrollBehavior.nestedScrollConnection),
        topBar = {
            LargeTopAppBar(
                title = { Text(stringResource(R.string.tab_sections)) },
                actions = {
                    IconButton(onClick = { onNavigate(Settings) }) {
                        Icon(Icons.Outlined.Settings, contentDescription = stringResource(R.string.settings_title))
                    }
                },
                scrollBehavior = scrollBehavior,
            )
        },
    ) { padding ->
        val current = shortcuts ?: return@Scaffold LoadingPane(Modifier)
        LazyColumn(Modifier.fillMaxSize(), contentPadding = padding) {
            current.catalog.groups.forEach { group ->
                item(key = "group-" + group.id, contentType = "header") { ListHeader(group.title) }
                items(group.sections, key = { it.id }, contentType = { "section" }) { section ->
                    SectionRow(
                        section = section,
                        pinned = current.isPinned(section.id),
                        onOpen = { open(section) },
                        onTogglePin = { viewModel.togglePin(section.id) },
                    )
                }
            }
        }
    }
}

@Composable
private fun SectionRow(
    section: AppSection,
    pinned: Boolean,
    onOpen: () -> Unit,
    onTogglePin: () -> Unit,
) {
    val webHint = stringResource(R.string.opens_in_browser)
    ListItem(
        modifier =
            Modifier.clickable(onClick = onOpen).semantics(mergeDescendants = true) {
                if (!section.isNative) contentDescription = "${section.title}، $webHint"
            },
        leadingContent = { SectionIcon(section, size = 44.dp) },
        headlineContent = { Text(section.title) },
        supportingContent =
            section.subtitle?.let {
                { Text(it, maxLines = 2, overflow = TextOverflow.Ellipsis) }
            },
        trailingContent = {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (!section.isNative) {
                    Icon(
                        Icons.AutoMirrored.Outlined.OpenInNew,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                IconToggleButton(checked = pinned, onCheckedChange = { onTogglePin() }) {
                    Icon(
                        if (pinned) Icons.Filled.PushPin else Icons.Outlined.PushPin,
                        contentDescription = stringResource(if (pinned) R.string.unpin_section else R.string.pin_section, section.title),
                    )
                }
            }
        },
    )
}
