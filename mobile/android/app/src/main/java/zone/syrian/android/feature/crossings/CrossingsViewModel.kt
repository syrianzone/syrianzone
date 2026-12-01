package zone.syrian.android.feature.crossings

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.assisted.Assisted
import dagger.assisted.AssistedFactory
import dagger.assisted.AssistedInject
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import zone.syrian.android.core.network.Crossing
import zone.syrian.android.core.ui.Loadable
import zone.syrian.android.core.ui.NotFoundException
import zone.syrian.android.core.ui.loadable
import zone.syrian.android.core.util.matchesQuery
import javax.inject.Inject

data class CrossingsUiState(
    val crossings: Loadable<List<Crossing>> = Loadable.Loading,
    val query: String = "",
    val type: String? = null,
) {
    val types: List<String> =
        crossings.valueOrNull
            ?.map { it.type }
            ?.distinct()
            .orEmpty()

    val filtered: List<Crossing> =
        crossings.valueOrNull
            ?.filter { type == null || it.type == type }
            ?.filter { it.nameAr.matchesQuery(query) || it.country.matchesQuery(query) || it.governorate.matchesQuery(query) }
            .orEmpty()
}

@HiltViewModel
class CrossingsViewModel
    @Inject
    constructor(
        private val repository: CrossingsRepository,
    ) : ViewModel() {
        private val crossings = MutableStateFlow<Loadable<List<Crossing>>>(Loadable.Loading)
        private val refreshing = MutableStateFlow(false)

        /** A pull to refresh is in progress. */
        val isRefreshing: StateFlow<Boolean> = refreshing.asStateFlow()
        var query by mutableStateOf("")
            private set
        private val type = MutableStateFlow<String?>(null)

        val state: StateFlow<CrossingsUiState> =
            combine(crossings, snapshotFlow { query }, type, ::CrossingsUiState)
                .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), CrossingsUiState())

        init {
            load(refresh = false)
        }

        fun onQueryChange(value: String) {
            query = value
        }

        fun selectType(value: String?) {
            type.value = if (type.value == value) null else value
        }

        /** Pull to refresh: fetch the list again, keeping it on screen if that fails. */
        fun refresh() {
            refreshing.value = true
            viewModelScope.launch {
                val result = loadable { repository.crossings(refresh = true) }
                if (result is Loadable.Loaded || crossings.value !is Loadable.Loaded) crossings.value = result
                refreshing.value = false
            }
        }

        fun retry() {
            crossings.value = Loadable.Loading
            load(refresh = true)
        }

        private fun load(refresh: Boolean) = viewModelScope.launch { crossings.value = loadable { repository.crossings(refresh) } }
    }

@HiltViewModel(assistedFactory = CrossingDetailViewModel.Factory::class)
class CrossingDetailViewModel
    @AssistedInject
    constructor(
        @Assisted private val slug: String,
        private val repository: CrossingsRepository,
    ) : ViewModel() {
        private val crossing = MutableStateFlow<Loadable<Crossing>>(Loadable.Loading)
        val state: StateFlow<Loadable<Crossing>> = crossing.asStateFlow()

        init {
            load()
        }

        fun retry() {
            crossing.value = Loadable.Loading
            load()
        }

        private fun load() =
            viewModelScope.launch {
                crossing.value =
                    loadable {
                        repository.crossings().firstOrNull { it.slug == slug }
                            ?: throw NotFoundException()
                    }
            }

        @AssistedFactory
        interface Factory {
            fun create(slug: String): CrossingDetailViewModel
        }
    }
