package zone.syrian.android.navigation

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.adaptive.ExperimentalMaterial3AdaptiveApi
import androidx.compose.material3.adaptive.navigation3.ListDetailSceneStrategy
import androidx.compose.material3.adaptive.navigation3.rememberListDetailSceneStrategy
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteScaffold
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.viewmodel.navigation3.rememberViewModelStoreNavEntryDecorator
import androidx.navigation3.runtime.entryProvider
import androidx.navigation3.runtime.rememberDecoratedNavEntries
import androidx.navigation3.runtime.rememberSaveableStateHolderNavEntryDecorator
import androidx.navigation3.ui.NavDisplay
import zone.syrian.android.R
import zone.syrian.android.core.model.AppSection
import zone.syrian.android.feature.crossings.CrossingDetailScreen
import zone.syrian.android.feature.crossings.CrossingsScreen
import zone.syrian.android.feature.home.HomeScreen
import zone.syrian.android.feature.phonebook.PhonebookScreen
import zone.syrian.android.feature.places.PlaceDetailScreen
import zone.syrian.android.feature.places.PlacesScreen
import zone.syrian.android.feature.roznama.RoznamaScreen
import zone.syrian.android.feature.search.SearchScreen
import zone.syrian.android.feature.sections.SectionsScreen
import zone.syrian.android.feature.settings.SettingsScreen

/**
 * The app's frame: a navigation bar on phones, a rail on tablets and unfolded
 * foldables (NavigationSuiteScaffold picks from the window size), and screens
 * that become list + detail side by side when there's room.
 */
@OptIn(ExperimentalMaterial3AdaptiveApi::class, ExperimentalMaterial3Api::class)
@Composable
fun SyrianZoneApp(
    tabSection: AppSection?,
    modifier: Modifier = Modifier,
    navigator: AppNavigator = rememberAppNavigator(),
) {
    LaunchedEffect(tabSection?.destination) { navigator.showSectionTab(tabSection?.destination) }
    val navigate: (Destination) -> Unit = navigator::navigate
    val up = navigator::upFor
    val homeLabel = stringResource(R.string.tab_home)
    val sectionsLabel = stringResource(R.string.tab_sections)
    NavigationSuiteScaffold(
        modifier = modifier,
        navigationSuiteItems = {
            tabItem(navigator, AppNavigator.Tab.Home, homeLabel, Icons.Outlined.Home, Icons.Filled.Home)
            if (tabSection != null && navigator.sectionRoot != null) {
                tabItem(navigator, AppNavigator.Tab.Section, tabSection.title, tabSection.icon, tabSection.icon)
            }
            tabItem(navigator, AppNavigator.Tab.Sections, sectionsLabel, Icons.Outlined.GridView, Icons.Filled.GridView)
        },
    ) {
        val provider =
            entryProvider<Destination> {
                entry<Home> { HomeScreen(onNavigate = navigate) }
                entry<Sections> { SectionsScreen(onNavigate = navigate) }
                entry<Settings> { SettingsScreen(onBack = navigator::back) }
                entry<Search> { SearchScreen(onNavigate = navigate, onBack = navigator::back) }
                entry<Roznama> { key -> RoznamaScreen(onBack = up(key)) }
                entry<Phonebook> { key -> PhonebookScreen(onBack = up(key)) }
                entry<Crossings>(metadata = ListDetailSceneStrategy.listPane(detailPlaceholder = { DetailPlaceholder() })) { key ->
                    CrossingsScreen(onNavigate = navigate, onBack = up(key))
                }
                entry<CrossingDetail>(metadata = ListDetailSceneStrategy.detailPane()) { key ->
                    CrossingDetailScreen(key.slug, onBack = navigator::back)
                }
                entry<Places>(metadata = ListDetailSceneStrategy.listPane(detailPlaceholder = { DetailPlaceholder() })) { key ->
                    PlacesScreen(category = key.category, onNavigate = navigate, onBack = up(key))
                }
                entry<PlaceDetail>(metadata = ListDetailSceneStrategy.detailPane()) { key ->
                    PlaceDetailScreen(key.id, key.name, onBack = navigator::back)
                }
            }
        // Each tab keeps its own decorated entries, so a tab you leave keeps
        // its screens' state and ViewModels (and doesn't fetch again on return).
        val entries =
            AppNavigator.Tab.entries.associateWith { tab ->
                rememberDecoratedNavEntries(
                    backStack = navigator.stack(tab),
                    entryDecorators =
                        listOf(
                            rememberSaveableStateHolderNavEntryDecorator(),
                            rememberViewModelStoreNavEntryDecorator(),
                        ),
                    entryProvider = provider,
                )
            }
        val current = navigator.currentTab
        NavDisplay(
            entries =
                if (current == AppNavigator.Tab.Home) {
                    entries.getValue(current)
                } else {
                    entries.getValue(AppNavigator.Tab.Home) + entries.getValue(current)
                },
            onBack = { navigator.back() },
            sceneStrategies = listOf(rememberListDetailSceneStrategy()),
        )
    }
}

private fun NavigationSuiteScope.tabItem(
    navigator: AppNavigator,
    tab: AppNavigator.Tab,
    label: String,
    icon: ImageVector,
    selectedIcon: ImageVector,
) {
    val selected = navigator.currentTab == tab
    item(
        selected = selected,
        onClick = { navigator.select(tab) },
        icon = { Icon(if (selected) selectedIcon else icon, contentDescription = null) },
        label = { Text(label, maxLines = 1) },
    )
}
