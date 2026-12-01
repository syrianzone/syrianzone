package zone.syrian.android.feature.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import zone.syrian.android.core.data.SiteRepository
import zone.syrian.android.core.data.UserPreferences
import zone.syrian.android.core.model.AppSection
import zone.syrian.android.core.network.SiteTheme
import javax.inject.Inject

data class SettingsUiState(
    val themes: List<SiteTheme> = emptyList(),
    val themeId: String = UserPreferences.SYSTEM_THEME,
    val darkMode: String = "system",
    /** Sections with a native screen: the ones that can have their own tab. */
    val tabCandidates: List<AppSection> = emptyList(),
    val tabSectionId: String = UserPreferences.DEFAULT_TAB_SECTION,
) {
    /** The automatic theme and the wallpaper's colours follow the device's dark setting; the others are fixed. */
    val followsDevice: Boolean get() = themeId == UserPreferences.SYSTEM_THEME || themeId == UserPreferences.DYNAMIC_THEME
}

@HiltViewModel
class SettingsViewModel
    @Inject
    constructor(
        private val preferences: UserPreferences,
        site: SiteRepository,
    ) : ViewModel() {
        val state: StateFlow<SettingsUiState> =
            combine(
                site.snapshot,
                site.catalog,
                preferences.themeId,
                preferences.darkMode,
                preferences.tabSectionId,
            ) { snapshot, catalog, themeId, darkMode, tabId ->
                SettingsUiState(
                    themes = snapshot?.themes?.items.orEmpty(),
                    themeId = themeId,
                    darkMode = darkMode,
                    tabCandidates = catalog.sections.filter { it.isNative },
                    tabSectionId = tabId,
                )
            }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), SettingsUiState())

        fun selectTheme(id: String) = viewModelScope.launch { preferences.setThemeId(id) }

        fun selectDarkMode(mode: String) = viewModelScope.launch { preferences.setDarkMode(mode) }

        fun selectTabSection(id: String) = viewModelScope.launch { preferences.setTabSectionId(id) }
    }
