package zone.syrian.android.feature.search

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Apps
import androidx.compose.material.icons.filled.Badge
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.DirectionsBus
import androidx.compose.material.icons.filled.Place
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.SearchOff
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ListItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import zone.syrian.android.R
import zone.syrian.android.core.network.SearchResults
import zone.syrian.android.core.network.siteUrl
import zone.syrian.android.core.ui.ErrorPane
import zone.syrian.android.core.ui.ExternalActions
import zone.syrian.android.core.ui.FilterField
import zone.syrian.android.core.ui.IconBadge
import zone.syrian.android.core.ui.ListHeader
import zone.syrian.android.core.ui.Loadable
import zone.syrian.android.core.ui.MessagePane
import zone.syrian.android.core.ui.SectionIcon
import zone.syrian.android.core.ui.rememberExternalActions
import zone.syrian.android.core.ui.rememberSectionOpener
import zone.syrian.android.navigation.Destination
import zone.syrian.android.navigation.PlaceDetail
import java.net.URLEncoder

/** البحث — sections on the device as you type, then the site-wide matches from the server. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SearchScreen(
    onNavigate: (Destination) -> Unit,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: SearchViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { focus.requestFocus() }
    val openSection = rememberSectionOpener(onNavigate, viewModel::recordOpened)
    val external = rememberExternalActions()

    Scaffold(
        modifier = modifier,
        topBar = {
            TopAppBar(
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Default.ArrowBack, contentDescription = stringResource(R.string.back))
                    }
                },
                title = {
                    FilterField(
                        viewModel.query,
                        viewModel::onQueryChange,
                        stringResource(R.string.search_placeholder),
                        Modifier.padding(end = 12.dp),
                        focusRequester = focus,
                    )
                },
            )
        },
    ) { padding ->
        val results = state.results
        LazyColumn(Modifier.fillMaxSize(), contentPadding = padding) {
            if (results == Loadable.Loading) item { LinearProgressIndicator(Modifier.fillMaxWidth()) }
            if (state.query.isBlank()) {
                item { MessagePane(Icons.Outlined.Search, stringResource(R.string.search_hint)) }
            }
            if (state.sections.isNotEmpty()) {
                item { ListHeader(stringResource(R.string.tab_sections)) }
                items(state.sections, key = { "s-" + it.id }) { section ->
                    ListItem(
                        modifier = Modifier.clickable { openSection(section) },
                        leadingContent = { SectionIcon(section, size = 40.dp) },
                        headlineContent = { Text(section.title) },
                        supportingContent = section.subtitle?.let { { Text(it) } },
                    )
                }
            }
            when (results) {
                is Loadable.Loaded -> remoteResults(results.value, onNavigate, external)
                is Loadable.Failed -> item { ErrorPane(results.error, onRetry = viewModel::retry) }
                else -> Unit
            }
            val empty = results is Loadable.Loaded && results.value.isEmpty() && state.sections.isEmpty()
            if (empty) item { MessagePane(Icons.Outlined.SearchOff, stringResource(R.string.no_results)) }
        }
    }
}

private fun SearchResults.isEmpty() =
    routes.isEmpty() && places.isEmpty() && phonebook.isEmpty() && officials.isEmpty() && govapps.isEmpty() && govtcvs.isEmpty()

private fun LazyListScope.remoteResults(
    results: SearchResults,
    onNavigate: (Destination) -> Unit,
    external: ExternalActions,
) {
    fun web(path: String) = siteUrl(path)?.let(external::openWeb)

    // The router reads `+` as a space, so spaces are encoded as %20.
    fun encode(value: String) = URLEncoder.encode(value, "UTF-8").replace("+", "%20")

    group(R.string.search_phonebook, results.phonebook, { "p-" + it.id }) {
        ResultRow(Icons.Default.Call, it.nameAr, it.number) { external.dial(it.number) }
    }
    group(R.string.places_title, results.places, { "m-" + it.id }) {
        ResultRow(Icons.Default.Place, it.name, null) { onNavigate(PlaceDetail(it.id, it.name)) }
    }
    group(R.string.search_govapps, results.govapps, { "g-" + it.id }) {
        ResultRow(Icons.Default.Apps, it.nameAr, null) { web("/govapps/${it.id}") }
    }
    group(R.string.search_govtcvs, results.govtcvs, { "c-" + it.id }) {
        ResultRow(Icons.Default.Badge, listOfNotNull(it.honorificAr, it.nameAr).joinToString(" "), it.roleTitleAr) {
            web("/govtcvs/${it.slug}")
        }
    }
    group(R.string.search_officials, results.officials, { "o-" + it.id }) {
        ResultRow(Icons.Default.Verified, it.nameAr, null) {
            web("/syofficial?q=" + encode(it.nameAr))
        }
    }
    group(R.string.search_transit, results.routes, { "r-" + it.id }) {
        ResultRow(Icons.Default.DirectionsBus, it.nameAr, null) { web("/transit/city/${encode(it.cityId)}?route=${encode(it.id)}") }
    }
}

private fun <T> LazyListScope.group(
    title: Int,
    rows: List<T>,
    key: (T) -> String,
    row: @Composable (T) -> Unit,
) {
    if (rows.isEmpty()) return
    item(key = "h-$title") { ListHeader(stringResource(title)) }
    items(rows, key = key) { row(it) }
}

@Composable
private fun ResultRow(
    icon: ImageVector,
    title: String,
    subtitle: String?,
    onClick: () -> Unit,
) {
    ListItem(
        modifier = Modifier.clickable(onClick = onClick),
        leadingContent = { IconBadge(icon) },
        headlineContent = { Text(title) },
        supportingContent = subtitle?.let { { Text(it) } },
    )
}
