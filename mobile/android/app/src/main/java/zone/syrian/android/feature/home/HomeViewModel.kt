package zone.syrian.android.feature.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import zone.syrian.android.core.data.PinnedSections
import zone.syrian.android.core.data.SectionShortcuts
import zone.syrian.android.core.data.UserPreferences
import zone.syrian.android.core.model.Governorate
import zone.syrian.android.core.network.PrayerTimes
import zone.syrian.android.core.util.SyriaTime
import zone.syrian.android.feature.roznama.RoznamaData
import zone.syrian.android.feature.roznama.RoznamaRepository
import javax.inject.Inject

data class HomeUiState(
    val shortcuts: SectionShortcuts? = null,
    val governorate: Governorate = Governorate.Damascus,
    /** Today's prayer times for the Roznama governorate; null until loaded or when offline with nothing cached. */
    val prayer: PrayerTimes? = null,
)

@OptIn(ExperimentalCoroutinesApi::class)
@HiltViewModel
class HomeViewModel
    @Inject
    constructor(
        private val pinnedSections: PinnedSections,
        preferences: UserPreferences,
        private val roznama: RoznamaRepository,
    ) : ViewModel() {
        val roznamaData: RoznamaData get() = roznama.data

        /** The Damascus day, so today's prayer times are fetched again after midnight. */
        private val damascusDay =
            flow {
                while (true) {
                    emit(SyriaTime.today())
                    delay(DAY_CHECK_MS)
                }
            }.distinctUntilChanged()

        private val prayer =
            combine(preferences.governorate, preferences.prayerMethod, damascusDay) { governorate, method, _ ->
                governorate to (method ?: roznama.data.prayer.defaultMethod)
            }.flatMapLatest { (governorate, method) ->
                flow {
                    // Already fetched today (by Home or the Roznama): no request, no flicker.
                    val cached = roznama.cachedPrayerTimes(governorate, method)
                    emit(cached)
                    if (cached == null) emit(runCatching { roznama.prayerTimes(governorate, method) }.getOrNull())
                }
            }

        val state: StateFlow<HomeUiState> =
            combine(pinnedSections.shortcuts, preferences.governorate, prayer) { shortcuts, governorate, prayer ->
                HomeUiState(shortcuts, governorate, prayer)
            }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), HomeUiState())

        fun togglePin(id: String) = viewModelScope.launch { pinnedSections.togglePin(id) }

        fun move(
            id: String,
            offset: Int,
        ) = viewModelScope.launch { pinnedSections.move(id, offset) }

        fun recordOpened(id: String) = viewModelScope.launch { pinnedSections.recordOpened(id) }

        private companion object {
            const val DAY_CHECK_MS = 60_000L
        }
    }
