package zone.syrian.android.feature.places

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Sort
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Directions
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.outlined.LocationOff
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import zone.syrian.android.R
import zone.syrian.android.core.network.PlaceDetail
import zone.syrian.android.core.network.PlaceSummary
import zone.syrian.android.core.ui.BackTopAppBar
import zone.syrian.android.core.ui.ErrorPane
import zone.syrian.android.core.ui.FilterField
import zone.syrian.android.core.ui.IconBadge
import zone.syrian.android.core.ui.ListHeader
import zone.syrian.android.core.ui.Loadable
import zone.syrian.android.core.ui.LoadableContent
import zone.syrian.android.core.ui.LoadingPane
import zone.syrian.android.core.ui.MessagePane
import zone.syrian.android.core.ui.rememberExternalActions
import zone.syrian.android.core.util.SyriaTime
import zone.syrian.android.navigation.Destination
import zone.syrian.android.navigation.PlaceDetail as PlaceDetailKey

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PlacesScreen(
    category: String?,
    onNavigate: (Destination) -> Unit,
    onBack: (() -> Unit)?,
    modifier: Modifier = Modifier,
    viewModel: PlacesViewModel = hiltViewModel<PlacesViewModel, PlacesViewModel.Factory>(key = category) { it.create(category) },
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val scrollBehavior = TopAppBarDefaults.pinnedScrollBehavior()
    Scaffold(
        modifier = modifier.nestedScroll(scrollBehavior.nestedScrollConnection),
        topBar = {
            BackTopAppBar(stringResource(R.string.places_title), onBack, scrollBehavior = scrollBehavior) {
                SortMenu(state.sort, viewModel::selectSort)
            }
        },
    ) { padding ->
        Column(Modifier.padding(top = padding.calculateTopPadding())) {
            FilterField(
                viewModel.searchText,
                viewModel::onQueryChange,
                stringResource(R.string.places_search),
                Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
            )
            LazyRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(PlaceCategory.entries) { category ->
                    FilterChip(
                        selected = state.category == category,
                        onClick = { viewModel.selectCategory(category) },
                        label = { Text(category.labelAr) },
                        leadingIcon = { Icon(category.icon, null, Modifier.size(18.dp)) },
                    )
                }
            }
            when (val first = state.firstPage) {
                Loadable.Loading -> {
                    LoadingPane()
                }

                is Loadable.Failed -> {
                    ErrorPane(first.error, viewModel::retry)
                }

                is Loadable.Loaded -> {
                    if (state.places.isEmpty()) {
                        MessagePane(Icons.Outlined.LocationOff, stringResource(R.string.places_empty))
                    } else {
                        PlaceList(state, padding.calculateBottomPadding(), viewModel::loadMore) {
                            onNavigate(PlaceDetailKey(it.id, it.name))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SortMenu(
    sort: PlaceSort,
    onSelect: (PlaceSort) -> Unit,
) {
    var open by remember { mutableStateOf(false) }
    Box {
        IconButton(onClick = { open = true }) {
            Icon(Icons.AutoMirrored.Default.Sort, contentDescription = stringResource(R.string.places_sort, sort.labelAr))
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            PlaceSort.entries.forEach { option ->
                DropdownMenuItem(
                    text = { Text(option.labelAr) },
                    leadingIcon = { RadioButton(selected = option == sort, onClick = null) },
                    onClick = {
                        open = false
                        onSelect(option)
                    },
                )
            }
        }
    }
}

@Composable
private fun PlaceList(
    state: PlacesUiState,
    bottomPadding: androidx.compose.ui.unit.Dp,
    onReachEnd: () -> Unit,
    onOpen: (PlaceSummary) -> Unit,
) {
    val listState = rememberLazyListState()
    val nearEnd by remember {
        derivedStateOf {
            val last =
                listState.layoutInfo.visibleItemsInfo
                    .lastOrNull()
                    ?.index ?: 0
            last >= listState.layoutInfo.totalItemsCount - PREFETCH_DISTANCE
        }
    }
    val reachEnd by rememberUpdatedState(onReachEnd)
    LaunchedEffect(nearEnd, state.places.size) { if (nearEnd && !state.moreFailed) reachEnd() }
    LazyColumn(state = listState, contentPadding = PaddingValues(bottom = bottomPadding + 16.dp)) {
        if (state.searching) item(key = "searching") { LinearProgressIndicator(Modifier.fillMaxWidth()) }
        item(key = "count") { ListHeader(stringResource(R.string.places_count, state.total)) }
        items(state.places, key = { it.id }) { place -> PlaceRow(place, onClick = { onOpen(place) }) }
        if (state.hasMore) {
            item(key = "more") {
                Box(Modifier.fillMaxWidth().padding(16.dp), contentAlignment = Alignment.Center) {
                    if (state.moreFailed) {
                        TextButton(onClick = onReachEnd) { Text(stringResource(R.string.places_load_more_retry)) }
                    } else {
                        CircularProgressIndicator()
                    }
                }
            }
        }
    }
}

private const val PREFETCH_DISTANCE = 5

@Composable
private fun PlaceRow(
    place: PlaceSummary,
    onClick: () -> Unit,
) {
    val category = PlaceCategory.of(place.category)
    ListItem(
        modifier = Modifier.clickable(onClick = onClick),
        leadingContent = {
            if (place.thumbUrl != null) {
                AsyncImage(
                    model = place.thumbUrl,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.size(64.dp).clip(RoundedCornerShape(12.dp)).background(MaterialTheme.colorScheme.surfaceVariant),
                )
            } else {
                IconBadge(category?.icon ?: Icons.Default.Person, size = 64.dp)
            }
        },
        headlineContent = { Text(place.name, maxLines = 1, overflow = TextOverflow.Ellipsis) },
        supportingContent = {
            Column {
                Text(
                    listOfNotNull(
                        category?.labelAr,
                        place.savesCount.takeIf { it > 0 }?.let { stringResource(R.string.places_saves, it) },
                    ).joinToString(" · "),
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.primary,
                )
                if (place.description.isNotBlank()) Text(place.description, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        },
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PlaceDetailScreen(
    id: Int,
    name: String,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: PlaceDetailViewModel =
        hiltViewModel<PlaceDetailViewModel, PlaceDetailViewModel.Factory>(key = id.toString()) { it.create(id) },
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    Scaffold(
        modifier = modifier,
        topBar = { BackTopAppBar(state.valueOrNull?.name ?: name, onBack) },
    ) { padding ->
        LoadableContent(state, viewModel::retry, Modifier.padding(padding)) { place -> PlaceContent(place, padding) }
    }
}

@Composable
private fun PlaceContent(
    place: PlaceDetail,
    padding: PaddingValues,
) {
    val external = rememberExternalActions()
    val category = PlaceCategory.of(place.category)
    val photos =
        place.photos
            .sortedBy { it.sort }
            .map { it.displayUrl }
            .ifEmpty { listOfNotNull(place.thumbUrl) }
    LazyColumn(contentPadding = padding) {
        if (photos.isNotEmpty()) item { Photos(photos) }
        item {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(place.name, style = MaterialTheme.typography.headlineSmall)
                category?.let {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Icon(it.icon, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.primary)
                        Text(it.labelAr, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                    }
                }
                if (place.description.isNotBlank()) Text(place.description, style = MaterialTheme.typography.bodyLarge)
                Button(onClick = { external.openMap(place.lat, place.lng, place.name) }, Modifier.padding(top = 8.dp)) {
                    Icon(Icons.Default.Directions, null)
                    Text(stringResource(R.string.open_in_maps), Modifier.padding(start = 8.dp))
                }
            }
        }
        item { ListHeader(stringResource(R.string.places_added_by)) }
        item {
            ListItem(
                modifier = Modifier.semantics(mergeDescendants = true) {},
                leadingContent = {
                    if (place.user.avatarUrl != null) {
                        AsyncImage(place.user.avatarUrl, null, Modifier.size(40.dp).clip(CircleShape), contentScale = ContentScale.Crop)
                    } else {
                        IconBadge(Icons.Default.Person)
                    }
                },
                headlineContent = { Text(place.user.name) },
                supportingContent = { Text(stringResource(R.string.places_user_level, place.user.level, place.user.points)) },
            )
        }
        if (place.savesCount > 0) {
            item {
                ListItem(
                    leadingContent = { Icon(Icons.Default.Bookmark, null) },
                    headlineContent = { Text(stringResource(R.string.places_saved_by, place.savesCount)) },
                )
            }
        }
        place.createdAt?.let { created ->
            item {
                Text(
                    stringResource(R.string.places_added_on, SyriaTime.label(created.atZoneSameInstant(SyriaTime.zone).toLocalDate())),
                    Modifier.padding(16.dp),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        item {
            TextButton(onClick = {
                zone.syrian.android.core.network
                    .siteUrl(place.url)
                    ?.let(external::openWeb)
            }, Modifier.padding(8.dp)) {
                Text(stringResource(R.string.open_on_site))
            }
        }
    }
}

/** The place's photos as a swipeable strip. */
@Composable
private fun Photos(urls: List<String>) {
    val pager = rememberPagerState { urls.size }
    val description = stringResource(R.string.places_photos, urls.size)
    Box(Modifier.semantics { contentDescription = description }) {
        HorizontalPager(pager, Modifier.fillMaxWidth().height(260.dp)) { page ->
            AsyncImage(
                model = urls[page],
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize().background(MaterialTheme.colorScheme.surfaceVariant),
            )
        }
        if (urls.size > 1) {
            Surface(
                Modifier.align(Alignment.BottomCenter).padding(12.dp),
                shape = CircleShape,
                // Over a photo: white on translucent black reads in both themes.
                color = Color.Black.copy(alpha = 0.55f),
                contentColor = Color.White,
            ) {
                Text(
                    stringResource(R.string.places_photo_position, pager.currentPage + 1, urls.size),
                    Modifier.padding(horizontal = 10.dp, vertical = 2.dp),
                )
            }
        }
    }
}
