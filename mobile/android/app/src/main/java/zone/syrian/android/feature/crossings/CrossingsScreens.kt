package zone.syrian.android.feature.crossings

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Map
import androidx.compose.material.icons.outlined.SearchOff
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import zone.syrian.android.R
import zone.syrian.android.core.designsystem.StatusColors
import zone.syrian.android.core.network.Crossing
import zone.syrian.android.core.ui.BackTopAppBar
import zone.syrian.android.core.ui.FilterField
import zone.syrian.android.core.ui.LoadableContent
import zone.syrian.android.core.ui.MessagePane
import zone.syrian.android.core.ui.StatusPill
import zone.syrian.android.core.ui.rememberExternalActions
import zone.syrian.android.core.ui.rememberMinuteClock
import zone.syrian.android.navigation.CrossingDetail
import zone.syrian.android.navigation.Destination
import java.time.Instant

/** المنافذ الحدودية — land crossings, airports and seaports, and whether each is open right now. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CrossingsScreen(
    onNavigate: (Destination) -> Unit,
    onBack: (() -> Unit)?,
    modifier: Modifier = Modifier,
    viewModel: CrossingsViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val refreshing by viewModel.isRefreshing.collectAsStateWithLifecycle()
    val now by rememberMinuteClock()
    val scrollBehavior = TopAppBarDefaults.pinnedScrollBehavior()
    Scaffold(
        modifier = modifier.nestedScroll(scrollBehavior.nestedScrollConnection),
        topBar = { BackTopAppBar(stringResource(R.string.crossings_title), onBack, scrollBehavior = scrollBehavior) },
    ) { padding ->
        LoadableContent(state.crossings, onRetry = viewModel::retry, modifier = Modifier.padding(padding)) {
            PullToRefreshBox(
                isRefreshing = refreshing,
                onRefresh = viewModel::refresh,
                modifier = Modifier.padding(top = padding.calculateTopPadding()),
            ) {
                Column {
                    FilterField(
                        viewModel.query,
                        viewModel::onQueryChange,
                        stringResource(R.string.crossings_search),
                        Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                    )
                    LazyRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(state.types) { type ->
                            FilterChip(
                                selected = state.type == type,
                                onClick = { viewModel.selectType(type) },
                                label = {
                                    Text(
                                        state.crossings.valueOrNull
                                            ?.first { it.type == type }
                                            ?.typeLabel ?: type,
                                    )
                                },
                            )
                        }
                    }
                    if (state.filtered.isEmpty()) {
                        MessagePane(Icons.Outlined.SearchOff, stringResource(R.string.no_results))
                    }
                    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = padding.calculateBottomPadding() + 16.dp)) {
                        items(state.filtered, key = { it.slug }) { crossing ->
                            ListItem(
                                modifier = Modifier.clickable { onNavigate(CrossingDetail(crossing.slug)) },
                                headlineContent = { Text(crossing.nameAr) },
                                supportingContent = {
                                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Text(listOfNotNull(crossing.typeLabel, crossing.country, crossing.governorate).joinToString(" · "))
                                        CrossingStatusPill(crossing, now)
                                    }
                                },
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun CrossingStatusPill(
    crossing: Crossing,
    now: Instant,
    modifier: Modifier = Modifier,
) {
    when (crossing.liveStatus(now)) {
        LiveStatus.Open -> StatusPill(stringResource(R.string.crossing_open), StatusColors.open(), modifier)
        LiveStatus.Closed -> StatusPill(stringResource(R.string.crossing_closed), StatusColors.closed(), modifier)
        LiveStatus.Opening -> StatusPill(stringResource(R.string.crossing_opening), StatusColors.pending(), modifier)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CrossingDetailScreen(
    slug: String,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: CrossingDetailViewModel =
        hiltViewModel<CrossingDetailViewModel, CrossingDetailViewModel.Factory>(key = slug) { it.create(slug) },
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val now by rememberMinuteClock()
    val external = rememberExternalActions()
    Scaffold(
        modifier = modifier,
        topBar = { BackTopAppBar(state.valueOrNull?.nameAr.orEmpty(), onBack) },
    ) { padding ->
        LoadableContent(state, onRetry = viewModel::retry, modifier = Modifier.padding(padding)) { crossing ->
            LazyColumn(contentPadding = padding) {
                item {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        CrossingStatusPill(crossing, now)
                        Text(crossing.nameAr, style = MaterialTheme.typography.headlineSmall)
                        crossing.override?.message?.takeIf { it.isNotBlank() }?.let {
                            Card(
                                colors =
                                    CardDefaults.cardColors(
                                        containerColor = MaterialTheme.colorScheme.tertiaryContainer,
                                        contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                                    ),
                            ) { Text(it, Modifier.padding(16.dp)) }
                        }
                    }
                }
                val rows =
                    listOf(
                        R.string.crossing_type to crossing.typeLabel,
                        R.string.crossing_country to crossing.country,
                        R.string.crossing_governorate to crossing.governorate,
                        R.string.crossing_hours to crossing.hoursAr,
                        R.string.crossing_operation to crossing.operationType,
                    ).filter { !it.second.isNullOrBlank() }
                items(rows) { (label, value) ->
                    ListItem(
                        modifier = Modifier.semantics(mergeDescendants = true) {},
                        overlineContent = { Text(stringResource(label)) },
                        headlineContent = { Text(value.orEmpty()) },
                    )
                }
                crossing.notesAr?.takeIf { it.isNotBlank() && it != crossing.operationType }?.let { notes ->
                    item {
                        ListItem(overlineContent = { Text(stringResource(R.string.crossing_notes)) }, headlineContent = { Text(notes) })
                    }
                }
                item {
                    Row(Modifier.padding(16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        crossing.phone?.takeIf { it.isNotBlank() }?.let { phone ->
                            FilledTonalButton(onClick = { external.dial("+$phone") }) {
                                Icon(Icons.Default.Call, null)
                                Text(stringResource(R.string.call), Modifier.padding(start = 8.dp))
                            }
                        }
                        crossing.mapsUrl?.let { url ->
                            Button(onClick = {
                                val lat = crossing.lat
                                val lng = crossing.lng
                                if (lat != null && lng != null) external.openMap(lat, lng, crossing.nameAr) else external.openWeb(url)
                            }) {
                                Icon(Icons.Default.Map, null)
                                Text(stringResource(R.string.open_in_maps), Modifier.padding(start = 8.dp))
                            }
                        }
                    }
                }
            }
        }
    }
}
