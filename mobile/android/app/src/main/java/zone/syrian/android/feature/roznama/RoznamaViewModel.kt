package zone.syrian.android.feature.roznama

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import zone.syrian.android.core.data.UserPreferences
import zone.syrian.android.core.model.Governorate
import zone.syrian.android.core.network.PrayerTimes
import zone.syrian.android.core.network.TodayEvents
import zone.syrian.android.core.network.Weather
import zone.syrian.android.core.ui.Loadable
import zone.syrian.android.core.ui.loadable
import zone.syrian.android.core.util.SyriaTime
import java.time.LocalDate
import javax.inject.Inject

data class RemoteRoznama(
    /** The governorate this data is for; a label for another one must not sit over it. */
    val governorate: Governorate? = null,
    val prayer: Loadable<PrayerTimes> = Loadable.Loading,
    /** Weather is a nicety: when it fails the card just doesn't show. */
    val weather: Weather? = null,
    val events: Loadable<TodayEvents> = Loadable.Loading,
    val allGovernorateEvents: Boolean = false,
    /** The Damascus day the prayer times and events are for. */
    val day: LocalDate? = null,
)

data class RoznamaUiState(
    val governorate: Governorate = Governorate.Damascus,
    val method: Int = 0,
    val hidePassedHolidays: Boolean = false,
    val remote: RemoteRoznama = RemoteRoznama(),
)

/**
 * الروزنامة — the Syrian day at a glance. Holidays and Ramadan are bundled, so
 * they show offline; the rest is three small requests per governorate.
 */
@HiltViewModel
class RoznamaViewModel
    @Inject
    constructor(
        private val repository: RoznamaRepository,
        private val preferences: UserPreferences,
    ) : ViewModel() {
        val data: RoznamaData get() = repository.data

        private val remote = MutableStateFlow(RemoteRoznama())
        private val refreshing = MutableStateFlow(false)
        private var prayerJob: Job? = null
        private var weatherJob: Job? = null
        private var eventsJob: Job? = null

        /** A pull to refresh is in progress. */
        val isRefreshing: StateFlow<Boolean> = refreshing

        val state: StateFlow<RoznamaUiState> =
            combine(
                preferences.governorate,
                preferences.prayerMethod,
                preferences.hidePassedHolidays,
                remote,
            ) { gov, method, hide, remote ->
                val current = if (remote.governorate == gov) remote else RemoteRoznama(allGovernorateEvents = remote.allGovernorateEvents)
                RoznamaUiState(gov, method ?: data.prayer.defaultMethod, hide, current)
            }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), RoznamaUiState(method = data.prayer.defaultMethod))

        init {
            // The governorate and method are shared: they may change in another
            // Roznama screen (one tab and one pushed copy) as well as this one,
            // so the data follows the stored setting rather than this screen's taps.
            viewModelScope.launch {
                preferences.governorate.collect { governorate ->
                    remote.update { RemoteRoznama(governorate = governorate, allGovernorateEvents = it.allGovernorateEvents) }
                    reload()
                }
            }
            viewModelScope.launch {
                preferences.prayerMethod.drop(1).collect {
                    // The old method's timings must not stay on screen under the new method's name.
                    remote.update { it.copy(prayer = Loadable.Loading) }
                    loadPrayer()
                }
            }
        }

        fun selectGovernorate(governorate: Governorate) = viewModelScope.launch { preferences.setGovernorate(governorate) }

        fun selectMethod(method: Int) = viewModelScope.launch { preferences.setPrayerMethod(method) }

        fun setHidePassedHolidays(hide: Boolean) = viewModelScope.launch { preferences.setHidePassedHolidays(hide) }

        fun toggleAllGovernorateEvents() {
            remote.update { it.copy(allGovernorateEvents = !it.allGovernorateEvents, events = Loadable.Loading) }
            loadEvents()
        }

        /** The screen came back or the minute ticked: yesterday's timings must not sit on today. */
        fun checkDay(today: LocalDate) {
            val day = remote.value.day ?: return
            if (day != today) {
                remote.update { RemoteRoznama(governorate = it.governorate, allGovernorateEvents = it.allGovernorateEvents) }
                reload()
            }
        }

        /** Pull to refresh: ask the server again rather than reuse today's answers. */
        fun refresh() {
            repository.clearMemory()
            refreshing.value = true
            reload()
        }

        fun reload() {
            loadPrayer()
            loadWeather()
            loadEvents()
        }

        private fun loadPrayer() {
            prayerJob?.cancel()
            prayerJob =
                viewModelScope.launch {
                    val governorate = preferences.governorate.first()
                    val method = preferences.prayerMethod.first() ?: data.prayer.defaultMethod
                    val result = loadable { repository.prayerTimes(governorate, method) }
                    remote.update {
                        it.copy(
                            prayer = if (result is Loadable.Failed && it.prayer is Loadable.Loaded) it.prayer else result,
                            day = SyriaTime.today(),
                        )
                    }
                    refreshing.value = false
                }
        }

        private fun loadWeather() {
            weatherJob?.cancel()
            weatherJob =
                viewModelScope.launch {
                    val weather = runCatching { repository.weather(preferences.governorate.first()) }.getOrNull()
                    if (weather != null) remote.update { it.copy(weather = weather) }
                }
        }

        private fun loadEvents() {
            eventsJob?.cancel()
            eventsJob =
                viewModelScope.launch {
                    val scope = if (remote.value.allGovernorateEvents) null else preferences.governorate.first()
                    val result = loadable { repository.events(scope) }
                    remote.update { it.copy(events = if (result is Loadable.Failed && it.events is Loadable.Loaded) it.events else result) }
                }
        }

        fun weatherLabel(description: String) = repository.weatherLabel(description)

        fun forecastLabel(code: Int) = repository.forecastLabel(code)
    }
