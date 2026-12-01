package zone.syrian.android.feature.home

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyGridScope
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.Celebration
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.outlined.Mosque
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import zone.syrian.android.R
import zone.syrian.android.core.model.AppSection
import zone.syrian.android.core.ui.LoadingPane
import zone.syrian.android.core.ui.SectionIcon
import zone.syrian.android.core.ui.rememberMinuteClock
import zone.syrian.android.core.ui.rememberSectionOpener
import zone.syrian.android.core.util.SyriaTime
import zone.syrian.android.feature.roznama.Holidays
import zone.syrian.android.feature.roznama.PrayerSchedule
import zone.syrian.android.feature.roznama.RoznamaData
import zone.syrian.android.navigation.Destination
import zone.syrian.android.navigation.Roznama
import zone.syrian.android.navigation.Search
import zone.syrian.android.navigation.Settings
import java.time.LocalDate

/** الرئيسية — a search entry, today at a glance, and the person's pinned and recent sections. */
@Composable
fun HomeScreen(
    onNavigate: (Destination) -> Unit,
    modifier: Modifier = Modifier,
    viewModel: HomeViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val open = rememberSectionOpener(onNavigate, viewModel::recordOpened)
    val shortcuts = state.shortcuts ?: return LoadingPane(modifier)

    LazyVerticalGrid(
        columns = GridCells.Adaptive(minSize = 168.dp),
        modifier = modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)),
        contentPadding = PaddingValues(16.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        fullWidth("search") { SearchEntry(onClick = { onNavigate(Search) }, onSettings = { onNavigate(Settings) }) }
        fullWidth("today") { TodayCard(state, viewModel.roznamaData, onClick = { onNavigate(Roznama) }) }

        fullWidth("pinned-title") { Heading(stringResource(R.string.home_pinned)) }
        if (shortcuts.pinned.isEmpty()) {
            fullWidth("pinned-empty") {
                Text(
                    stringResource(R.string.home_pinned_empty),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        items(shortcuts.pinned, key = { "pin-" + it.id }) { section ->
            val index = shortcuts.pinned.indexOf(section)
            PinnedTile(
                section = section,
                canMoveEarlier = index > 0,
                canMoveLater = index < shortcuts.pinned.lastIndex,
                onOpen = { open(section) },
                onUnpin = { viewModel.togglePin(section.id) },
                onMove = { viewModel.move(section.id, it) },
                modifier = Modifier.animateItem(),
            )
        }

        val recents = shortcuts.recents.filterNot(shortcuts::isPinnedSection)
        if (recents.isNotEmpty()) {
            fullWidth("recent-title") { Heading(stringResource(R.string.home_recent)) }
            fullWidth("recent") {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(recents, key = { it.id }) { section ->
                        AssistChip(
                            onClick = { open(section) },
                            label = { Text(section.title) },
                            leadingIcon = { Icon(section.icon, null, Modifier.size(18.dp)) },
                        )
                    }
                }
            }
        }
    }
}

private fun zone.syrian.android.core.data.SectionShortcuts.isPinnedSection(section: AppSection) = isPinned(section.id)

private fun LazyGridScope.fullWidth(
    key: String,
    content: @Composable () -> Unit,
) = item(key = key, span = { GridItemSpan(maxLineSpan) }) { content() }

@Composable
private fun Heading(text: String) {
    Text(
        text,
        modifier = Modifier.padding(top = 8.dp).semantics { heading() },
        style = MaterialTheme.typography.titleMedium,
    )
}

/** A Material search bar at rest; tapping it opens the search screen. */
@Composable
private fun SearchEntry(
    onClick: () -> Unit,
    onSettings: () -> Unit,
) {
    Surface(
        onClick = onClick,
        shape = CircleShape,
        color = MaterialTheme.colorScheme.surfaceContainerHigh,
        modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
    ) {
        Row(Modifier.padding(start = 20.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Default.Search, contentDescription = null)
            Spacer(Modifier.width(16.dp))
            Text(
                stringResource(R.string.search_placeholder),
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.weight(1f),
            )
            IconButton(onClick = onSettings) {
                Icon(Icons.Outlined.Settings, contentDescription = stringResource(R.string.settings_title))
            }
        }
    }
}

/** Today in Damascus: the date in both calendars, the next prayer and the next official holiday. */
@Composable
private fun TodayCard(
    state: HomeUiState,
    data: RoznamaData,
    onClick: () -> Unit,
) {
    val now by rememberMinuteClock()
    val today = now.atZone(SyriaTime.zone).toLocalDate()
    val prayer = state.prayer
    val next =
        remember(prayer, now) {
            prayer?.let { PrayerSchedule.next(PrayerSchedule.moments(it.timings, today), now) }
        }
    val holiday = remember(today) { Holidays.next(today, data) }

    Card(
        onClick = onClick,
        colors =
            CardDefaults.cardColors(
                containerColor = MaterialTheme.colorScheme.primaryContainer,
                contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
            ),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(SyriaTime.weekdayName(today), style = MaterialTheme.typography.titleMedium)
            Text(SyriaTime.label(today), style = MaterialTheme.typography.headlineMedium)
            Text(
                prayer?.hijri?.let { "${it.day} ${it.month} ${it.year} هـ" } ?: SyriaTime.hijriLabel(today),
                style = MaterialTheme.typography.bodyMedium,
            )
            HorizontalDivider(Modifier.padding(vertical = 12.dp), color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.2f))
            if (next != null) {
                GlanceRow(
                    Icons.Outlined.Mosque,
                    stringResource(R.string.home_next_prayer, next.name, next.time),
                    SyriaTime.countdown(java.time.Duration.between(now, next.instant)) + " · " + state.governorate.nameAr,
                )
            }
            if (holiday != null) {
                GlanceRow(
                    Icons.Default.Celebration,
                    holiday.name,
                    SyriaTime.daysLabel(SyriaTime.daysBetween(today, holiday.date)),
                )
            }
        }
    }
}

@Composable
private fun GlanceRow(
    icon: ImageVector,
    title: String,
    detail: String,
) {
    Row(Modifier.padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, contentDescription = null, Modifier.size(20.dp))
        Spacer(Modifier.width(12.dp))
        Text(title, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
        Text(detail, style = MaterialTheme.typography.labelLarge)
    }
}

/** A pinned section. Long-press (or TalkBack's actions) to unpin or reorder it. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun PinnedTile(
    section: AppSection,
    canMoveEarlier: Boolean,
    canMoveLater: Boolean,
    onOpen: () -> Unit,
    onUnpin: () -> Unit,
    onMove: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    var menu by remember { mutableStateOf(false) }
    val unpinLabel = stringResource(R.string.unpin)
    val earlierLabel = stringResource(R.string.move_earlier)
    val laterLabel = stringResource(R.string.move_later)
    Box(modifier) {
        Card(
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow),
            modifier =
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = 132.dp)
                    .combinedClickable(
                        role = Role.Button,
                        onClick = onOpen,
                        onLongClick = { menu = true },
                        onLongClickLabel = stringResource(R.string.pinned_options),
                    ).semantics {
                        customActions =
                            buildList {
                                add(CustomAccessibilityAction(unpinLabel) { onUnpin().let { true } })
                                if (canMoveEarlier) add(CustomAccessibilityAction(earlierLabel) { onMove(-1).let { true } })
                                if (canMoveLater) add(CustomAccessibilityAction(laterLabel) { onMove(1).let { true } })
                            }
                    },
        ) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SectionIcon(section)
                Text(section.title, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                section.subtitle?.let {
                    Text(
                        it,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
        DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
            DropdownMenuItem(
                text = { Text(unpinLabel) },
                leadingIcon = { Icon(Icons.Outlined.PushPin, null) },
                onClick = {
                    menu = false
                    onUnpin()
                },
            )
            if (canMoveEarlier) {
                DropdownMenuItem(
                    text = { Text(earlierLabel) },
                    leadingIcon = { Icon(Icons.AutoMirrored.Default.ArrowBack, null) },
                    onClick = {
                        menu = false
                        onMove(-1)
                    },
                )
            }
            if (canMoveLater) {
                DropdownMenuItem(
                    text = { Text(laterLabel) },
                    leadingIcon = { Icon(Icons.AutoMirrored.Default.ArrowForward, null) },
                    onClick = {
                        menu = false
                        onMove(1)
                    },
                )
            }
        }
    }
}
