package zone.syrian.android.feature.roznama

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Cloud
import androidx.compose.material.icons.filled.Event
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.NightsStay
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material.icons.filled.WbSunny
import androidx.compose.material.icons.outlined.EventBusy
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LargeTopAppBar
import androidx.compose.material3.ListItem
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import zone.syrian.android.R
import zone.syrian.android.core.model.Governorate
import zone.syrian.android.core.network.PrayerTimes
import zone.syrian.android.core.network.TodayEvent
import zone.syrian.android.core.network.Weather
import zone.syrian.android.core.ui.ErrorPane
import zone.syrian.android.core.ui.ListHeader
import zone.syrian.android.core.ui.Loadable
import zone.syrian.android.core.ui.MessagePane
import zone.syrian.android.core.ui.rememberExternalActions
import zone.syrian.android.core.ui.rememberMinuteClock
import zone.syrian.android.core.util.SyriaTime
import java.time.Duration
import java.time.Instant
import java.time.LocalDate

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RoznamaScreen(
    /** Null when the Roznama is a tab's root. */
    onBack: (() -> Unit)?,
    modifier: Modifier = Modifier,
    viewModel: RoznamaViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val refreshing by viewModel.isRefreshing.collectAsStateWithLifecycle()
    val now by rememberMinuteClock()
    val today = now.atZone(SyriaTime.zone).toLocalDate()
    LaunchedEffect(today) { viewModel.checkDay(today) }
    LifecycleResumeEffect(Unit) {
        viewModel.checkDay(SyriaTime.today())
        onPauseOrDispose { }
    }
    var sheet by remember { mutableStateOf<Sheet?>(null) }
    val scrollBehavior = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()

    Scaffold(
        modifier = modifier.nestedScroll(scrollBehavior.nestedScrollConnection),
        topBar = {
            LargeTopAppBar(
                title = { Text(stringResource(R.string.tab_roznama)) },
                navigationIcon = {
                    if (onBack != null) {
                        IconButton(onClick = onBack) {
                            Icon(Icons.AutoMirrored.Default.ArrowBack, contentDescription = stringResource(R.string.back))
                        }
                    }
                },
                actions = {
                    AssistChip(
                        onClick = { sheet = Sheet.Governorate },
                        label = { Text(state.governorate.nameAr) },
                        leadingIcon = { Icon(Icons.Default.LocationOn, null, Modifier.size(18.dp)) },
                        modifier = Modifier.padding(end = 12.dp),
                    )
                },
                scrollBehavior = scrollBehavior,
            )
        },
    ) { padding ->
        PullToRefreshBox(
            isRefreshing = refreshing,
            onRefresh = viewModel::refresh,
            modifier = Modifier.padding(top = padding.calculateTopPadding()),
        ) {
            LazyColumn(
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = padding.calculateBottomPadding() + 24.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                item(key = "today") { TodayCard(today, state.remote.prayer.valueOrNull) }
                item(key = "prayer") {
                    PrayerCard(
                        state = state.remote.prayer,
                        methodName = viewModel.data.methodName(state.method),
                        now = now,
                        today = today,
                        onRetry = viewModel::reload,
                        onMethod = { sheet = Sheet.Method },
                    )
                }
                state.remote.weather?.let { weather ->
                    item(key = "weather") { WeatherCard(weather, viewModel.weatherLabel(weather.description), viewModel::forecastLabel) }
                }
                RamadanStatus.on(today, viewModel.data)?.let { item(key = "ramadan") { RamadanCard(it) } }
                holidays(today, viewModel.data, state.hidePassedHolidays, viewModel::setHidePassedHolidays)
                events(state.remote, state.governorate, viewModel::toggleAllGovernorateEvents, viewModel::reload)
            }
        }
    }

    when (sheet) {
        Sheet.Governorate -> {
            ChoiceSheet(
                title = stringResource(R.string.roznama_governorate),
                options = Governorate.entries.map { it to it.nameAr },
                selected = state.governorate,
                onSelect = viewModel::selectGovernorate,
                onDismiss = { sheet = null },
            )
        }

        Sheet.Method -> {
            ChoiceSheet(
                title = stringResource(R.string.roznama_method),
                options =
                    viewModel.data.prayer.methods
                        .map { it.id to it.name },
                selected = state.method,
                onSelect = viewModel::selectMethod,
                onDismiss = { sheet = null },
            )
        }

        null -> {
            Unit
        }
    }
}

private enum class Sheet { Governorate, Method }

@Composable
private fun RoznamaCard(
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    Card(
        modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow),
    ) { Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { content() } }
}

@Composable
private fun TodayCard(
    today: LocalDate,
    prayer: PrayerTimes?,
) {
    Card(
        Modifier.fillMaxWidth().semantics(mergeDescendants = true) {},
        colors =
            CardDefaults.cardColors(
                containerColor = MaterialTheme.colorScheme.primaryContainer,
                contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
            ),
    ) {
        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(SyriaTime.weekdayName(today), style = MaterialTheme.typography.titleMedium)
            Text(SyriaTime.label(today), style = MaterialTheme.typography.displaySmall)
            Text(
                prayer?.hijri?.let { "${it.day} ${it.month} ${it.year} هـ" } ?: SyriaTime.hijriLabel(today),
                style = MaterialTheme.typography.titleMedium,
            )
        }
    }
}

@Composable
private fun PrayerCard(
    state: Loadable<PrayerTimes>,
    methodName: String?,
    now: Instant,
    today: LocalDate,
    onRetry: () -> Unit,
    onMethod: () -> Unit,
) {
    RoznamaCard {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(stringResource(R.string.roznama_prayer), style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
            TextButton(onClick = onMethod) {
                Icon(Icons.Default.Tune, null, Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text(methodName ?: stringResource(R.string.roznama_method), maxLines = 1)
            }
        }
        when (state) {
            Loadable.Loading -> {
                CircularProgressIndicator(Modifier.align(Alignment.CenterHorizontally))
            }

            is Loadable.Failed -> {
                ErrorPane(state.error, onRetry)
            }

            is Loadable.Loaded -> {
                val moments = remember(state.value, today) { PrayerSchedule.moments(state.value.timings, today) }
                val next = PrayerSchedule.next(moments, now)
                if (next != null) {
                    Text(
                        stringResource(R.string.roznama_next_prayer, next.name, SyriaTime.countdown(Duration.between(now, next.instant))),
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.primary,
                    )
                }
                moments.forEach { moment ->
                    val isNext = next?.key == moment.key
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = if (isNext) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surfaceContainerLow,
                    ) {
                        Row(
                            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp).semantics(mergeDescendants = true) {},
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                moment.name,
                                style = MaterialTheme.typography.bodyLarge,
                                fontWeight = if (isNext) FontWeight.Bold else null,
                                color = if (moment.isPrayer) LocalContentColor.current else MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.weight(1f),
                            )
                            Text(
                                moment.time,
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = if (isNext) FontWeight.Bold else null,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun WeatherCard(
    weather: Weather,
    description: String,
    forecastLabel: (Int) -> String?,
) {
    RoznamaCard {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(
                if (weather.icon.endsWith("n")) {
                    Icons.Default.NightsStay
                } else if (weather.icon.startsWith("01")) {
                    Icons.Default.WbSunny
                } else {
                    Icons.Default.Cloud
                },
                null,
                Modifier.size(40.dp),
                tint = MaterialTheme.colorScheme.tertiary,
            )
            Spacer(Modifier.width(16.dp))
            Column(Modifier.weight(1f)) {
                Text(stringResource(R.string.roznama_weather), style = MaterialTheme.typography.titleLarge)
                Text(description, style = MaterialTheme.typography.bodyMedium)
            }
            Text("${weather.temp}°", style = MaterialTheme.typography.displaySmall)
        }
        HorizontalDivider()
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            weather.forecast.take(FORECAST_DAYS).forEach { day ->
                val date = runCatching { LocalDate.parse(day.date) }.getOrNull()
                Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.semantics(mergeDescendants = true) {}) {
                    Text(date?.let(SyriaTime::weekdayName) ?: day.date, style = MaterialTheme.typography.labelMedium)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("${day.max}°", style = MaterialTheme.typography.titleSmall)
                        Text("${day.min}°", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    forecastLabel(day.code)?.let {
                        Text(it, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }
    }
}

private const val FORECAST_DAYS = 4

@Composable
private fun RamadanCard(status: RamadanStatus) {
    RoznamaCard {
        Text(stringResource(R.string.roznama_ramadan, status.hijriYear), style = MaterialTheme.typography.titleLarge)
        Text(
            when (status) {
                is RamadanStatus.Upcoming -> {
                    stringResource(R.string.roznama_ramadan_upcoming, SyriaTime.label(status.start), SyriaTime.daysLabel(status.daysLeft))
                }

                is RamadanStatus.During -> {
                    stringResource(R.string.roznama_ramadan_during, status.day, status.daysLeft)
                }
            },
            style = MaterialTheme.typography.bodyLarge,
        )
    }
}

private fun LazyListScope.holidays(
    today: LocalDate,
    data: RoznamaData,
    hidePassed: Boolean,
    onHidePassed: (Boolean) -> Unit,
) {
    val all = Holidays.forYear(today.year, data)
    val shown = if (hidePassed) all.filter { it.date >= today } else all
    item(key = "holidays-title") {
        Row(verticalAlignment = Alignment.CenterVertically) {
            ListHeader(stringResource(R.string.roznama_holidays, today.year), Modifier.weight(1f))
            Text(stringResource(R.string.roznama_hide_passed), style = MaterialTheme.typography.labelLarge)
            Spacer(Modifier.width(8.dp))
            Switch(checked = hidePassed, onCheckedChange = onHidePassed)
        }
    }
    items(shown, key = { "${it.name}-${it.date}" }) { holiday ->
        val days = SyriaTime.daysBetween(today, holiday.date)
        ListItem(
            modifier = Modifier.semantics(mergeDescendants = true) {}.alpha(if (days < 0) PASSED_ALPHA else 1f),
            headlineContent = { Text(holiday.name) },
            supportingContent = { Text(holiday.detail) },
            overlineContent = { Text(SyriaTime.label(holiday.date, weekday = true)) },
            trailingContent = {
                if (days >= 0) {
                    Text(SyriaTime.daysLabel(days), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                }
            },
            colors =
                androidx.compose.material3.ListItemDefaults.colors(
                    containerColor = MaterialTheme.colorScheme.surface,
                    headlineColor = if (days < 0) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
                ),
        )
    }
}

private const val PASSED_ALPHA = 0.55f

private fun LazyListScope.events(
    remote: RemoteRoznama,
    governorate: Governorate,
    onToggleAll: () -> Unit,
    onRetry: () -> Unit,
) {
    item(key = "events-title") {
        Column {
            ListHeader(stringResource(R.string.roznama_events))
            Row(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(selected = !remote.allGovernorateEvents, onClick = {
                    if (remote.allGovernorateEvents) onToggleAll()
                }, label = { Text(governorate.nameAr) })
                FilterChip(
                    selected = remote.allGovernorateEvents,
                    onClick = { if (!remote.allGovernorateEvents) onToggleAll() },
                    label = { Text(stringResource(R.string.roznama_all_governorates)) },
                )
            }
        }
    }
    when (val events = remote.events) {
        Loadable.Loading -> {
            item(key = "events-loading") { CircularProgressIndicator(Modifier.padding(24.dp)) }
        }

        is Loadable.Failed -> {
            item(key = "events-error") { ErrorPane(events.error, onRetry) }
        }

        is Loadable.Loaded -> {
            if (events.value.events.isEmpty()) {
                item(key = "events-empty") { MessagePane(Icons.Outlined.EventBusy, stringResource(R.string.roznama_no_events)) }
            } else {
                if (events.value.isFallback) {
                    item(key = "events-fallback") {
                        Text(
                            stringResource(R.string.roznama_events_upcoming),
                            Modifier.padding(horizontal = 16.dp),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                items(events.value.events, key = { "e-" + it.id }) { EventRow(it) }
            }
        }
    }
}

@Composable
private fun EventRow(event: TodayEvent) {
    val external = rememberExternalActions()
    val date = runCatching { LocalDate.parse(event.eventDate) }.getOrNull()
    val time = event.eventTime?.take(5)
    ListItem(
        modifier = Modifier.clickable { external.openWeb(event.url) },
        leadingContent = { Icon(Icons.Default.Event, null, tint = MaterialTheme.colorScheme.primary) },
        overlineContent = {
            Text(listOfNotNull(date?.let { SyriaTime.label(it, weekday = true, year = false) }, time, event.category).joinToString(" · "))
        },
        headlineContent = { Text(event.name) },
        supportingContent = {
            Text(
                listOfNotNull(
                    event.address.takeIf { it.isNotBlank() },
                    Governorate.nameForEventProvince(event.province),
                    if (event.isFree) stringResource(R.string.roznama_free) else null,
                ).joinToString(" · "),
            )
        },
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun <T> ChoiceSheet(
    title: String,
    options: List<Pair<T, String>>,
    selected: T,
    onSelect: (T) -> Unit,
    onDismiss: () -> Unit,
) {
    ModalBottomSheet(onDismissRequest = onDismiss) {
        Text(title, Modifier.padding(horizontal = 24.dp, vertical = 8.dp), style = MaterialTheme.typography.titleLarge)
        LazyColumn(contentPadding = PaddingValues(bottom = 24.dp)) {
            items(options) { (value, label) ->
                ListItem(
                    modifier =
                        Modifier.selectable(selected = value == selected, role = Role.RadioButton) {
                            onSelect(value)
                            onDismiss()
                        },
                    leadingContent = { RadioButton(selected = value == selected, onClick = null) },
                    headlineContent = { Text(label) },
                )
            }
        }
    }
}
