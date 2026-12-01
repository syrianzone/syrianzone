package zone.syrian.android.feature.phonebook

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.outlined.SearchOff
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import zone.syrian.android.R
import zone.syrian.android.core.network.PhonebookEntry
import zone.syrian.android.core.ui.BackTopAppBar
import zone.syrian.android.core.ui.FilterField
import zone.syrian.android.core.ui.ListHeader
import zone.syrian.android.core.ui.LoadableContent
import zone.syrian.android.core.ui.MessagePane
import zone.syrian.android.core.ui.rememberExternalActions

/** دليل الهاتف — emergency, enquiry and public-service numbers, filterable by category and searchable offline. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PhonebookScreen(
    onBack: (() -> Unit)?,
    modifier: Modifier = Modifier,
    viewModel: PhonebookViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val scrollBehavior = TopAppBarDefaults.pinnedScrollBehavior()
    Scaffold(
        modifier = modifier.nestedScroll(scrollBehavior.nestedScrollConnection),
        topBar = { BackTopAppBar(stringResource(R.string.phonebook_title), onBack, scrollBehavior = scrollBehavior) },
    ) { padding ->
        LoadableContent(state.phonebook, onRetry = viewModel::retry, modifier = Modifier.padding(padding)) {
            PullToRefreshBox(
                isRefreshing = state.refreshing,
                onRefresh = viewModel::refresh,
                modifier = Modifier.padding(top = padding.calculateTopPadding()),
            ) {
                Column(Modifier.fillMaxSize()) {
                    FilterField(
                        value = viewModel.query,
                        onValueChange = viewModel::onQueryChange,
                        placeholder = stringResource(R.string.phonebook_search),
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                    )
                    LazyRow(
                        contentPadding = PaddingValues(horizontal = 16.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        items(state.categories, key = { it.id }) { category ->
                            FilterChip(
                                selected = state.categoryId == category.id,
                                onClick = { viewModel.selectCategory(category.id) },
                                label = { Text(category.labelAr) },
                            )
                        }
                    }
                    if (state.sections.isEmpty()) {
                        MessagePane(Icons.Outlined.SearchOff, stringResource(R.string.no_results))
                    } else {
                        Entries(state.sections, bottomPadding = padding.calculateBottomPadding())
                    }
                }
            }
        }
    }
}

@Composable
private fun Entries(
    sections: List<PhonebookSection>,
    bottomPadding: androidx.compose.ui.unit.Dp,
) {
    val external = rememberExternalActions()
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = bottomPadding + 16.dp)) {
        sections.forEach { section ->
            stickyHeader(key = "h-" + section.category.id, contentType = "header") {
                Surface(color = MaterialTheme.colorScheme.surface, modifier = Modifier.fillMaxWidth()) {
                    ListHeader(section.category.labelAr)
                }
            }
            items(section.entries, key = { it.id }, contentType = { "entry" }) { entry ->
                EntryRow(
                    entry,
                    onAction = { if (entry.isWhatsapp) external.whatsApp(entry.number) else external.dial(entry.number) },
                )
            }
        }
    }
}

@Composable
private fun EntryRow(
    entry: PhonebookEntry,
    onAction: () -> Unit,
) {
    val actionLabel =
        stringResource(if (entry.isWhatsapp) R.string.phonebook_whatsapp else R.string.phonebook_call, entry.nameAr)
    ListItem(
        modifier = Modifier.semantics(mergeDescendants = true) {},
        headlineContent = { Text(entry.nameAr) },
        supportingContent = {
            // Numbers read left to right even in the Arabic layout.
            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                Row { Text(entry.number, style = MaterialTheme.typography.bodyMedium) }
            }
        },
        trailingContent = {
            FilledTonalIconButton(onClick = onAction) {
                Icon(
                    if (entry.isWhatsapp) Icons.AutoMirrored.Default.Chat else Icons.Default.Call,
                    contentDescription = actionLabel,
                )
            }
        },
    )
}
