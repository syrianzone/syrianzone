package zone.syrian.android.feature.places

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
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import zone.syrian.android.core.network.PlaceDetail
import zone.syrian.android.core.network.PlaceSummary
import zone.syrian.android.core.network.bodyOrThrow
import zone.syrian.android.core.ui.Loadable
import zone.syrian.android.core.ui.loadable
import zone.syrian.api.apis.PlaceApi
import javax.inject.Inject

data class PlacesUiState(
    val category: PlaceCategory? = null,
    val sort: PlaceSort = PlaceSort.Newest,
    val query: String = "",
    /** The first page's state; later pages append to [places]. */
    val firstPage: Loadable<Unit> = Loadable.Loading,
    val places: List<PlaceSummary> = emptyList(),
    val page: Int = 1,
    val lastPage: Int = 1,
    val total: Int = 0,
    val loadingMore: Boolean = false,
    /** The next page failed to load; the list offers a retry instead of spinning. */
    val moreFailed: Boolean = false,
    /** A new search is on its way while the current results stay on screen. */
    val searching: Boolean = false,
) {
    val hasMore: Boolean get() = page < lastPage
}

/**
 * مشوار — places people found worth the trip: a list the server filters by
 * category and search and sorts by newest or most saved, twenty a page.
 */
@HiltViewModel(assistedFactory = PlacesViewModel.Factory::class)
class PlacesViewModel
    @AssistedInject
    constructor(
        @Assisted category: String?,
        private val api: PlaceApi,
    ) : ViewModel() {
        private val mutable = MutableStateFlow(PlacesUiState(category = PlaceCategory.of(category)))
        val state: StateFlow<PlacesUiState> = mutable.asStateFlow()
        private var job: Job? = null

        /** The search field's text; snapshot state so typing never lags behind the field. */
        var searchText by mutableStateOf("")
            private set

        init {
            reload(debounce = false)
        }

        fun selectCategory(category: PlaceCategory?) {
            mutable.update { it.copy(category = if (it.category == category) null else category) }
            reload(debounce = false)
        }

        fun selectSort(sort: PlaceSort) {
            if (sort == mutable.value.sort) return
            mutable.update { it.copy(sort = sort) }
            reload(debounce = false)
        }

        fun onQueryChange(query: String) {
            searchText = query
            val changed = query.trim() != mutable.value.query.trim()
            mutable.update { it.copy(query = query) }
            if (changed) reload(debounce = true)
        }

        fun retry() = reload(debounce = false)

        fun loadMore() {
            val current = mutable.value
            if (!current.hasMore || current.loadingMore || job?.isActive == true) return
            mutable.update { it.copy(loadingMore = true, moreFailed = false) }
            job = viewModelScope.launch { fetch(current.page + 1) }
        }

        /** One request at a time: a new filter cancels the page in flight. Typing waits for a pause. */
        private fun reload(debounce: Boolean) {
            job?.cancel()
            mutable.update {
                // Typing keeps the results on screen (with a thin progress bar) instead of blanking them.
                if (debounce && it.firstPage is Loadable.Loaded) {
                    it.copy(searching = true, loadingMore = false, moreFailed = false)
                } else {
                    it.copy(firstPage = Loadable.Loading, loadingMore = false, moreFailed = false)
                }
            }
            job =
                viewModelScope.launch {
                    if (debounce) delay(SEARCH_DEBOUNCE_MS)
                    fetch(1)
                }
        }

        private suspend fun fetch(page: Int) {
            val query = mutable.value
            val result =
                loadable {
                    api
                        .v1PlacesIndex(
                            category = query.category?.api,
                            q = query.query.trim().ifEmpty { null },
                            sort = query.sort.api,
                            page = page,
                        ).bodyOrThrow()
                }
            mutable.update { state ->
                when (result) {
                    is Loadable.Loaded -> {
                        val pagination = result.value.meta.pagination
                        val known = if (page == 1) emptySet() else state.places.map { it.id }.toSet()
                        state.copy(
                            firstPage = Loadable.Loaded(Unit),
                            places = (if (page == 1) emptyList() else state.places) + result.value.data.filter { it.id !in known },
                            page = pagination.currentPage,
                            lastPage = pagination.lastPage,
                            total = pagination.total,
                            loadingMore = false,
                            searching = false,
                        )
                    }

                    is Loadable.Failed -> {
                        if (page == 1) {
                            state.copy(firstPage = result, searching = false)
                        } else {
                            state.copy(loadingMore = false, moreFailed = true)
                        }
                    }

                    Loadable.Loading -> {
                        state
                    }
                }
            }
        }

        @AssistedFactory
        interface Factory {
            fun create(category: String?): PlacesViewModel
        }

        private companion object {
            const val SEARCH_DEBOUNCE_MS = 400L
        }
    }

@HiltViewModel(assistedFactory = PlaceDetailViewModel.Factory::class)
class PlaceDetailViewModel
    @AssistedInject
    constructor(
        @Assisted private val id: Int,
        private val api: PlaceApi,
    ) : ViewModel() {
        private val mutable = MutableStateFlow<Loadable<PlaceDetail>>(Loadable.Loading)
        val state: StateFlow<Loadable<PlaceDetail>> = mutable.asStateFlow()

        init {
            retry()
        }

        fun retry() {
            mutable.value = Loadable.Loading
            viewModelScope.launch { mutable.value = loadable { api.v1PlacesShow(id).bodyOrThrow().data } }
        }

        @AssistedFactory
        interface Factory {
            fun create(id: Int): PlaceDetailViewModel
        }
    }
