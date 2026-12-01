package zone.syrian.android.feature.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.outlined.Wallpaper
import androidx.compose.material.icons.outlined.WebAssetOff
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import zone.syrian.android.BuildConfig
import zone.syrian.android.R
import zone.syrian.android.core.data.UserPreferences
import zone.syrian.android.core.designsystem.parseHex
import zone.syrian.android.core.designsystem.supportsWallpaperColors
import zone.syrian.android.core.network.SiteTheme
import zone.syrian.android.core.ui.BackTopAppBar
import zone.syrian.android.core.ui.IconBadge
import zone.syrian.android.core.ui.ListHeader
import zone.syrian.android.core.ui.SectionIcon

/** الإعدادات — colours (the website's themes or the wallpaper's), dark mode, and the section with its own tab. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: SettingsViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val scrollBehavior = TopAppBarDefaults.pinnedScrollBehavior()
    Scaffold(
        modifier = modifier.nestedScroll(scrollBehavior.nestedScrollConnection),
        topBar = { BackTopAppBar(stringResource(R.string.settings_title), onBack, scrollBehavior = scrollBehavior) },
    ) { padding ->
        LazyColumn(contentPadding = padding) {
            item(key = "colors-title") { ListHeader(stringResource(R.string.settings_colors)) }
            item(key = "colors") { ThemeSwatches(state, viewModel::selectTheme) }
            if (state.followsDevice) {
                item(key = "dark") { DarkModePicker(state.darkMode, viewModel::selectDarkMode) }
            }
            item(key = "tab-title") {
                Column {
                    ListHeader(stringResource(R.string.settings_tab))
                    Text(
                        stringResource(R.string.settings_tab_hint),
                        Modifier.padding(horizontal = 16.dp),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            item(key = "tab-none") {
                TabOption(
                    selected = state.tabSectionId.isEmpty(),
                    title = stringResource(R.string.settings_tab_none),
                    icon = { IconBadge(Icons.Outlined.WebAssetOff, size = 40.dp) },
                    onSelect = { viewModel.selectTabSection("") },
                )
            }
            items(state.tabCandidates, key = { "tab-" + it.id }) { section ->
                TabOption(
                    selected = state.tabSectionId == section.id,
                    title = section.title,
                    icon = { SectionIcon(section, size = 40.dp) },
                    onSelect = { viewModel.selectTabSection(section.id) },
                )
            }
            item(key = "version") {
                Text(
                    stringResource(R.string.settings_version, BuildConfig.VERSION_NAME),
                    Modifier.fillMaxWidth().padding(24.dp),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ThemeSwatches(
    state: SettingsUiState,
    onSelect: (String) -> Unit,
) {
    FlowRow(
        Modifier.fillMaxWidth().padding(horizontal = 12.dp).selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (supportsWallpaperColors) {
            Swatch(
                name = stringResource(R.string.settings_wallpaper_colors),
                selected = state.themeId == UserPreferences.DYNAMIC_THEME,
                onClick = { onSelect(UserPreferences.DYNAMIC_THEME) },
            ) {
                Box(Modifier.fillMaxWidth().fillMaxHeight().background(MaterialTheme.colorScheme.primaryContainer), Alignment.Center) {
                    Icon(Icons.Outlined.Wallpaper, null, tint = MaterialTheme.colorScheme.onPrimaryContainer)
                }
            }
        }
        state.themes.forEach { theme ->
            Swatch(name = theme.nameAr, selected = state.themeId == theme.id, onClick = { onSelect(theme.id) }) {
                ThemePreview(theme, state.themes)
            }
        }
    }
}

/** The theme's background with its primary colour as a dot; the automatic theme shows its light and dark halves. */
@Composable
private fun ThemePreview(
    theme: SiteTheme,
    all: List<SiteTheme>,
) {
    if (theme.id == UserPreferences.SYSTEM_THEME) {
        Row {
            listOf("nili", "nili-night").forEach { id ->
                val half = all.firstOrNull { it.id == id } ?: theme
                Box(Modifier.weight(1f).fillMaxHeight().background(parseHex(half.bg) ?: Color.Gray), Alignment.Center) {
                    Box(Modifier.size(14.dp).clip(CircleShape).background(parseHex(half.primary) ?: Color.Gray))
                }
            }
        }
    } else {
        Box(Modifier.fillMaxWidth().fillMaxHeight().background(parseHex(theme.bg) ?: Color.Gray), Alignment.Center) {
            Box(Modifier.size(22.dp).clip(CircleShape).background(parseHex(theme.primary) ?: Color.Gray))
        }
    }
}

@Composable
private fun Swatch(
    name: String,
    selected: Boolean,
    onClick: () -> Unit,
    preview: @Composable () -> Unit,
) {
    Column(
        Modifier
            .width(84.dp)
            .clip(MaterialTheme.shapes.medium)
            .selectable(selected = selected, role = Role.RadioButton, onClick = onClick)
            .padding(6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(
            Modifier
                .size(64.dp)
                .clip(CircleShape)
                .border(
                    width = if (selected) 3.dp else 1.dp,
                    color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant,
                    shape = CircleShape,
                ),
            contentAlignment = Alignment.Center,
        ) {
            Box(Modifier.size(56.dp).clip(CircleShape)) { preview() }
            if (selected) {
                Box(
                    Modifier.size(24.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary),
                    Alignment.Center,
                ) { Icon(Icons.Default.Check, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onPrimary) }
            }
        }
        Text(name, style = MaterialTheme.typography.labelMedium, textAlign = TextAlign.Center, maxLines = 2)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DarkModePicker(
    mode: String,
    onSelect: (String) -> Unit,
) {
    val options =
        listOf(
            "system" to R.string.settings_dark_system,
            "light" to R.string.settings_dark_light,
            "dark" to R.string.settings_dark_dark,
        )
    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(stringResource(R.string.settings_dark), style = MaterialTheme.typography.titleSmall)
        SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
            options.forEachIndexed { index, (value, label) ->
                SegmentedButton(
                    selected = mode == value,
                    onClick = { onSelect(value) },
                    shape = SegmentedButtonDefaults.itemShape(index, options.size),
                ) { Text(stringResource(label)) }
            }
        }
    }
}

@Composable
private fun TabOption(
    selected: Boolean,
    title: String,
    icon: @Composable () -> Unit,
    onSelect: () -> Unit,
) {
    ListItem(
        modifier = Modifier.selectable(selected = selected, role = Role.RadioButton, onClick = onSelect),
        leadingContent = icon,
        headlineContent = { Text(title) },
        trailingContent = { RadioButton(selected = selected, onClick = null) },
    )
}
