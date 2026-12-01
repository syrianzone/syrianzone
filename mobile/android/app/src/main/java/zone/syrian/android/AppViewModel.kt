package zone.syrian.android

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import zone.syrian.android.core.data.SiteRepository
import zone.syrian.android.core.data.UserPreferences
import zone.syrian.android.core.designsystem.ThemeSettings
import zone.syrian.android.core.model.AppSection
import zone.syrian.android.core.model.SectionCatalog
import zone.syrian.android.core.network.SiteThemes
import javax.inject.Inject

data class AppUiState(
    val theme: ThemeSettings = ThemeSettings(),
    val themes: SiteThemes? = null,
    /** The native section kept as a tab in the navigation bar, if any. */
    val tabSection: AppSection? = null,
    /** False until the stored settings are read, so the first frame isn't drawn in the wrong colours. */
    val ready: Boolean = false,
)

/** App-wide state the frame needs: colours and which section has its own tab. */
@HiltViewModel
class AppViewModel
    @Inject
    constructor(
        preferences: UserPreferences,
        site: SiteRepository,
    ) : ViewModel() {
        val state: StateFlow<AppUiState> =
            combine(
                preferences.themeId,
                preferences.darkMode,
                preferences.tabSectionId,
                site.snapshot,
            ) { themeId, darkMode, tabId, snapshot ->
                val catalog = snapshot?.let { SectionCatalog.from(it.navigation) }
                AppUiState(
                    theme = ThemeSettings(themeId, darkMode),
                    themes = snapshot?.themes,
                    tabSection = catalog?.section(tabId)?.takeIf { it.isNative },
                    ready = snapshot != null,
                )
            }.stateIn(viewModelScope, SharingStarted.Eagerly, AppUiState())
    }
